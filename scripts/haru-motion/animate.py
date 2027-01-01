"""Animate one approved character drawing on this computer, with no upload.

    python3 -B scripts/haru-motion/animate.py DRAWING.png "what it does" OUT_DIR
"""

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time

from home import MODEL, model_home

HERE = Path(__file__).resolve().parent
FPS = 24
# One second. In every two-second try the model swapped the backdrop after a few frames.
FRAMES = FPS + 1
# macOS refuses every connection the generation tries, so nothing can leave the computer.
NO_NETWORK = '(version 1)(allow default)(deny network*)'
STAY = ' The camera does not move. Flat 2D hand-drawn cartoon, thick dark outline, flat colours, plain background.'


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('drawing', type=Path, help='the original drawing, a PNG with a transparent background')
    parser.add_argument('motion', help='what the character does, in one or two plain sentences')
    parser.add_argument('out', type=Path, help='a new folder outside the repository')
    parser.add_argument('--seed', type=int, default=1)
    parser.add_argument('--size', type=int, default=512, help='longest side of the model frame')
    parser.add_argument('--over', type=Path, help='game screen to lay the character on')
    parser.add_argument('--at', help='X,Y,HEIGHT of the drawing on that screen, in its pixels')
    parser.add_argument('--recut', action='store_true', help='reuse OUT_DIR/raw and only redo the layers')
    args = parser.parse_args(argv)
    if bool(args.over) != bool(args.at):
        parser.error('--over and --at go together')
    return args


def generation_command(python, model, out, size, args):
    return ['/usr/bin/sandbox-exec', '-p', NO_NETWORK, str(python), '-B', str(HERE / 'generate.py'),
            '--model', str(model), '--image', str(out / 'start.png'), '--prompt', args.motion.strip() + STAY,
            '--frames-dir', str(out / 'raw'), '--width', str(size[0]), '--height', str(size[1]),
            '--frames', str(FRAMES), '--seed', str(args.seed)]


def write_video(path, frames):
    height, width = frames[0].shape[:2]
    command = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{width}x{height}',
               '-r', str(FPS), '-i', '-', '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264',
               '-crf', '16', '-pix_fmt', 'yuv420p', str(path)]
    subprocess.run(command, input=b''.join(frame.tobytes() for frame in frames), check=True)


def main(argv=None):
    args = arguments(argv)
    home = model_home()
    python, model = home / 'venv/bin/python', home / MODEL
    if not (model / 'READY').exists():
        print(f'No model at {model}. Run scripts/haru-motion/setup.sh first.', file=sys.stderr)
        return 2
    # The picture libraries live with the model.
    if Path(sys.prefix).resolve() != (home / 'venv').resolve():
        os.execv(python, [str(python), '-B', str(Path(__file__).resolve()), *(argv or sys.argv[1:])])

    import numpy as np
    from PIL import Image
    import art

    out = args.out
    drawing = art.trim(np.asarray(Image.open(args.drawing).convert('RGBA')))
    key = art.pick_key(drawing)
    size = art.canvas_size(drawing.shape[1], drawing.shape[0], args.size)
    first, placed, box = art.start_frame(drawing, size, key)

    if not args.recut:
        if out.exists() and any(out.iterdir()):
            print(f'{out} is not empty; give a new folder, or --recut to redo its layers.', file=sys.stderr)
            return 2
        (out / 'raw').mkdir(parents=True)
        Image.fromarray(first).save(out / 'start.png')
        started = time.time()
        command = generation_command(python, model, out, size, args)
        environment = {**os.environ, 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'}
        if subprocess.run(command, env=environment).returncode:
            return 2  # generate.py has already printed why.
        (out / 'run.json').write_text(json.dumps({
            'drawing': args.drawing.name, 'motion': args.motion, 'seed': args.seed,
            'size': size, 'frames': FRAMES, 'backdrop': key, 'minutes': round((time.time() - started) / 60, 1),
        }, indent=2))

    raw = sorted((out / 'raw').glob('*.png'))
    if not raw:
        print(f'{out}/raw has no frames to work on.', file=sys.stderr)
        return 2
    layers = [art.cut_out(np.asarray(Image.open(path).convert('RGB')), key) for path in raw]
    if layers[0].shape[:2] != (size[1], size[0]):
        print('raw/ does not match this drawing and --size.', file=sys.stderr)
        return 2
    fits = art.colour_fit(layers[0], placed)
    layers = [art.apply_fit(layer, fits) for layer in layers]

    shutil.rmtree(out / 'layers', ignore_errors=True)
    (out / 'layers').mkdir()
    for index, layer in enumerate(layers):
        Image.fromarray(layer).save(out / 'layers' / f'{index:04d}.png')
    report = art.measure(layers, placed)
    report['box'] = box
    (out / 'fidelity.json').write_text(json.dumps(report, indent=1))

    if args.over:
        screen = np.asarray(Image.open(args.over).convert('RGB'))
        at = [float(value) for value in args.at.split(',')]
    else:
        screen = np.full((size[1], size[0], 3), 128, np.uint8)
        at = [box[0], box[1], box[3]]
    composed = [art.over(screen, layer, box, at) for layer in layers]
    write_video(out / 'preview.mp4', composed)

    # The drawing first, then eight frames across the clip, for a look by eye.
    picks = [placed] + [layers[round(i * (len(layers) - 1) / 7)] for i in range(8)]
    tiles = [art.over(np.full((size[1], size[0], 3), 255, np.uint8), layer, box, [box[0], box[1], box[3]])
             for layer in picks]
    sheet = np.vstack([np.hstack(tiles[:5]), np.hstack(tiles[5:] + [np.full_like(tiles[0], 255)])])
    Image.fromarray(sheet).save(out / 'contact.png')

    for flag in report['flags']:
        print(f"Look at: {flag['fault']} (frames {flag['frames'][0]} to {flag['frames'][-1]}, "
              f"{len(flag['frames'])} in all)")
    if not report['flags']:
        print('No automatic flags. Watch the clip: faces and paws are not checked.')
    print(out / 'preview.mp4')
    return 1 if report['flags'] else 0


if __name__ == '__main__':
    sys.exit(main())
