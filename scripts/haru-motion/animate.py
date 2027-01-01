"""Animate one approved character drawing on this computer, with no upload.

    python3 -B scripts/haru-motion/animate.py DRAWING.png "what it does" OUT_DIR

Exit status 0: a clip with no flags. 1: a clip with frames to look at. 2: no clip.
"""

import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import traceback

from home import MODEL, model_home
import memory

HERE = Path(__file__).resolve().parent
FPS = 24
# One second. In every two-second try the model swapped the backdrop after a few frames.
FRAMES = FPS + 1
NAMES = [f'{index:04d}.png' for index in range(FRAMES)]
# macOS refuses every connection this process and its children try.
NO_NETWORK = '(version 1)(allow default)(deny network*)'
SEALED = 'HARU_MOTION_SEALED'
STAY = ' The camera does not move. Flat 2D hand-drawn cartoon, thick dark outline, flat colours, plain background.'


def placement(text):
    x, y, height = (float(value) for value in text.split(','))
    if not (math.isfinite(x) and math.isfinite(y) and 1 <= height < math.inf):
        raise ValueError
    return round(x), round(y), round(height)


def frame_side(text):
    side = int(text)
    if side < 384 or side % 32:
        raise ValueError
    return side


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    parser.add_argument('drawing', type=Path, help='the original drawing, a PNG with a transparent background')
    parser.add_argument('motion', help='what the character does, in one or two plain sentences')
    parser.add_argument('out', type=Path, help='a new folder outside the repository')
    parser.add_argument('--seed', type=int, default=1)
    parser.add_argument('--size', type=frame_side, default=512,
                        help='longest side of the model frame: 384 or more, in steps of 32')
    parser.add_argument('--over', type=Path, help='game screen to lay the character on')
    parser.add_argument('--at', type=placement,
                        help='X,Y,HEIGHT of the drawing on that screen, in its pixels')
    parser.add_argument('--recut', action='store_true', help='reuse OUT_DIR/raw and only redo the clip')
    args = parser.parse_args(argv)
    if bool(args.over) != bool(args.at):
        parser.error('--over and --at go together')
    return args


def sealed():
    """Whether macOS refuses this process a connection, asked of a port nothing serves."""
    with socket.socket() as probe:
        try:
            probe.connect(('127.0.0.1', 9))
        except PermissionError:
            return True
        except OSError:
            pass
    return False


def seal(python, argv):
    """Start this command again where nothing can be sent, before it opens a picture."""
    sandbox = ['/usr/bin/sandbox-exec', '-p', NO_NETWORK, str(python), '-B']
    # Tried first: once this process is replaced, a launch that fails can end with any status.
    if subprocess.run([*sandbox, '-c', '']).returncode:
        raise ValueError("the model's Python could not be started with the network blocked")
    # The process id survives the relaunch, so an inherited variable cannot pass for the mark.
    os.execve(sandbox[0], [*sandbox, str(Path(__file__).resolve()), *argv],
              {**os.environ, SEALED: str(os.getpid()), 'HF_HUB_OFFLINE': '1', 'TRANSFORMERS_OFFLINE': '1'})


def generation_command(python, model, out, size, args):
    return [str(python), '-B', str(HERE / 'generate.py'),
            '--model', str(model), '--image', str(out / 'start.png'), '--prompt', args.motion.strip() + STAY,
            '--frames-dir', str(out / 'raw'), '--width', str(size[0]), '--height', str(size[1]),
            '--frames', str(FRAMES), '--seed', str(args.seed)]


def saved_frames(out, identity):
    """The frames of the run in out, once they are all there and were made from this drawing."""
    from PIL import Image

    try:
        run = json.loads((out / 'run.json').read_text())
    except FileNotFoundError:
        raise ValueError(f'{out} holds no finished run') from None
    for name, value in identity.items():
        if run.get(name) != value:
            raise ValueError(f'the run in {out} was made with another {name}')
    paths = sorted((out / 'raw').glob('*.png'))
    if [path.name for path in paths] != NAMES:
        raise ValueError(f'{out}/raw does not hold exactly the {FRAMES} frames of one run')
    for path in paths:
        with Image.open(path) as frame:
            if list(frame.size) != identity['size']:
                raise ValueError(f'{path.name} is not {identity["size"][0]} x {identity["size"][1]}')
    return paths


def video_writer(path, width, height):
    return subprocess.Popen(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{width}x{height}',
         '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', str(path)],
        stdin=subprocess.PIPE)


def cut(folder, frames, key, first, placed, box, drawing, screen, at):
    """Write one clip into folder and return what to look at."""
    import numpy as np
    from PIL import Image
    import art
    import motion

    raw = [np.asarray(Image.open(path).convert('RGB')) for path in frames]
    covers = [art.cover(frame, key) for frame in raw]
    # The first picture is the drawing itself, so movement is counted from it.
    moves = motion.follow([first, *raw[1:]], covers)
    # Without a screen the drawing keeps its own resolution.
    stage, corner = art.stage(drawing, first.shape[1::-1], box, at[2] if at else drawing.shape[0])
    if screen is None:
        screen = np.full((*stage.shape[:2], 3), 128, np.uint8)
        origin = (0, 0)
    else:
        origin = (at[0] - corner[0], at[1] - corner[1])

    (folder / 'layers').mkdir()
    height, width = art.even(screen).shape[:2]
    video = video_writer(folder / 'preview.mp4', width, height)
    picks = [round(index * (FRAMES - 1) / 7) for index in range(8)]
    tiles, rows = [placed], []
    # One frame at a time: all of a large screen's frames at once would take gigabytes.
    with video:
        for index, move in enumerate(moves):
            layer = motion.bend(stage, motion.scaled(move, stage.shape[1::-1]))
            Image.fromarray(layer).save(folder / 'layers' / NAMES[index])
            small = motion.bend(placed, move)
            rows.append({**art.look(small, covers[index]),
                         'stretched': round(motion.stretched(move, covers[index]), 3),
                         'cutOff': art.cut_off(layer, origin, screen)})
            video.stdin.write(art.even(art.over(screen, layer, origin)).tobytes())
            if index in picks:
                tiles.append(small)
    if video.returncode:
        raise ValueError(f'FFmpeg stopped with status {video.returncode}')

    white = np.full(first.shape, 255, np.uint8)
    tiles = [art.over(white, tile, (0, 0)) for tile in tiles]
    Image.fromarray(np.vstack([np.hstack(tiles[:5]), np.hstack([*tiles[5:], white])])).save(folder / 'contact.png')
    flags = art.flags(rows)
    (folder / 'fidelity.json').write_text(json.dumps({'flags': flags, 'frames': rows}, indent=1))
    return flags


def animate(args, python, model):
    import numpy as np
    from PIL import Image
    import art

    # Checked here so that such a mistake costs seconds, not the minutes of generation.
    if not shutil.which('ffmpeg'):
        raise ValueError('FFmpeg is not installed')
    drawing = art.trim(np.asarray(Image.open(args.drawing).convert('RGBA')))
    screen = np.asarray(Image.open(args.over).convert('RGB')) if args.over else None
    key = art.pick_key(drawing)
    size = art.canvas_size(drawing.shape[1], drawing.shape[0], args.size)
    first, placed, box = art.start_frame(drawing, size, key)
    identity = {'drawing': hashlib.sha256(args.drawing.read_bytes()).hexdigest(),
                'size': list(size), 'backdrop': key, 'frames': FRAMES}

    out = args.out
    if not args.recut:
        if out.exists() and any(out.iterdir()):
            raise ValueError(f'{out} is not empty; give a new folder, or --recut to redo its clip')
        (out / 'raw').mkdir(parents=True)
        Image.fromarray(first).save(out / 'start.png')
        started = time.time()
        status = subprocess.run(generation_command(python, model, out, size, args)).returncode
        if status:
            raise ValueError(f'generation stopped with status {status}')
        (out / 'run.json').write_text(json.dumps({
            **identity, 'motion': args.motion, 'seed': args.seed,
            'minutes': round((time.time() - started) / 60, 1),
        }, indent=2))
    frames = saved_frames(out, identity)

    # A fresh numbered folder for every cut: an earlier preview is never replaced.
    working = Path(tempfile.mkdtemp(prefix='.cut-', dir=out))
    try:
        flags = cut(working, frames, key, first, placed, box, drawing, screen, args.at)
        taken = [int(path.name[4:]) for path in out.glob('cut-*') if path.name[4:].isdigit()]
        folder = out / f'cut-{max(taken, default=0) + 1}'
        working.rename(folder)
    finally:
        shutil.rmtree(working, ignore_errors=True)

    for flag in flags:
        print(f"Look at: {flag['fault']} (frames {flag['frames'][0]} to {flag['frames'][-1]}, "
              f"{len(flag['frames'])} in all)")
    if not flags:
        print('No automatic flags. Watch the clip: they do not judge how it looks.')
    print(folder / 'preview.mp4')
    return 1 if flags else 0


def launch(args, argv):
    # Drawings and clips are private: what this and its children write is for this user alone.
    os.umask(0o077)
    home = model_home()
    python, model = home / 'venv/bin/python', home / MODEL
    if not (model / 'READY').exists() or not python.exists():
        raise ValueError(f'there is no model at {model}; run scripts/haru-motion/setup.sh first')
    # Every first start is relaunched. The probe can only refuse a relaunch, never excuse one.
    if os.environ.get(SEALED) != str(os.getpid()):
        # The picture libraries live with the model, so this also changes to its Python.
        seal(python, argv)
    if not sealed():
        raise ValueError('macOS did not block the network, so no picture was opened')
    memory.guard()
    return animate(args, python, model)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    args = arguments(argv)
    try:
        return launch(args, argv)
    except (OSError, ValueError) as error:
        print(f'No clip: {error}.', file=sys.stderr)
    except Exception:
        # Status 1 means a finished clip with flags, so no failure may leave with it.
        traceback.print_exc()
        print('No clip: see the error above.', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())
