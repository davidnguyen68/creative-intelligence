"""Render one private ClipKeep film from its private production inputs."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re
import subprocess
import tempfile

import cv2
import numpy as np

import ending
import hand
import screen
from animals import NAMES, Animals
from picture import FPS, HEIGHT, WIDTH, ease_out, over, smooth
from score import LINES, write_score

FRAMES, WORKERS = 645, 6
CAPTIONS = [('hook', 0, 64), ('gone-line', 78, 136), ('step-1', 150, 218), ('step-2', 224, 298),
            ('saved', 315, 352), ('step-3', 355, 424), ('offline', 424, 480)]
OWN_LAYERS = ('hook', 'player')
SHARED_LAYERS = ('gone', 'rewind', 'share-menu', 'copied', 'icon', 'name', 'line', 'button',
                 *(name for name, _, _ in CAPTIONS[1:]))
work = {}


def layer_files(name):
    return {**{layer: f'layers/{name}-{layer}.png' for layer in OWN_LAYERS},
            **{layer: f'layers/{layer}.png' for layer in SHARED_LAYERS}}


def start(inputs, name, folder):
    cv2.setNumThreads(1)
    layers = {layer: cv2.imread(str(inputs / path), cv2.IMREAD_UNCHANGED).astype(np.float32)
              for layer, path in layer_files(name).items()}
    animals = Animals(inputs)
    phone = hand.Hand(inputs)
    work.update(folder=folder, layers=layers, hand=phone, screen=screen.Screen(inputs, name, animals, layers),
                ending=ending.Ending(name, animals, layers))


def captions(f):
    """The captions before the ending: name, how visible, and how far below its place."""
    for name, first, end in CAPTIONS:
        if first <= f < end:
            seen, down = smooth((end - f) / 4), 0
            if name != 'hook':  # frame 0 is also the cover picture, so the hook is there from the start
                seen, down = seen * smooth((f - first) / 5), int((1 - ease_out((f - first) / 7)) * 30)
            yield name, seen, down


def picture(f):
    if f < hand.LAST:
        frame = work['hand'].frame(f, work['screen'].frame(f))
    else:
        frame = np.zeros((HEIGHT, WIDTH, 3), np.float32)
    if f < 78:  # a shade at the top keeps the first line readable over pale fur
        shade = np.clip((560 - np.arange(HEIGHT)) / 560, 0, 1)[:, None, None]
        frame = frame * (1 - .42 * shade * (1 - smooth((f - 62) / 14)))
    for name, seen, down in captions(f):
        frame = over(frame, np.roll(work['layers'][name], down, 0), seen)
    if f < ending.START:
        return frame
    return work['ending'].frame(f, frame, work['hand'].outline(min(f, hand.LAST - 1)))


def draw(f):
    path = work['folder'] / f'{f:04d}.png'
    cv2.imwrite(str(path), np.clip(picture(f), 0, 255).astype(np.uint8), [cv2.IMWRITE_PNG_COMPRESSION, 1])


def loudness(path):
    report = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'],
                            check=True, capture_output=True, text=True).stderr
    return float(re.findall(r'^ +I: +(\S+) LUFS', report, re.M)[-1])


def encode(folder, output):
    # One fixed gain for the whole film: automatic levelling pulls the music up and down between the lines.
    gain = -14 - loudness(folder / 'score.wav')
    subprocess.run([
        'ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', folder / '%04d.png',
        '-i', folder / 'score.wav', '-af', f'volume={gain:.1f}dB,alimiter=limit=0.86:attack=3:release=60:level=false',
        '-ar', '48000', '-c:v', 'libx264', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-crf', '16',
        '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', output], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('animal', choices=NAMES)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    needed = ['corners.npy', 'faces.npz', *layer_files(args.animal).values(),
              *(f'voice/{line}.wav' for line, _ in LINES[args.animal]),
              *(f'hand/{hand.clip_frame(f):04d}.jpg' for f in range(hand.LAST)),
              *(f'screens/{args.animal}/{screen.app_frame(f):04d}.webp' for f in range(screen.OPEN, hand.LAST))]
    missing = [name for name in needed if not (args.inputs / name).is_file()]
    if missing:
        parser.error(f'missing inputs: {", ".join(missing[:5])}')
    if args.output.exists():
        parser.error(f'{args.output} already exists')
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        write_score(folder / 'score.wav', args.animal, args.inputs / 'voice')
        with ProcessPoolExecutor(WORKERS, initializer=start, initargs=(args.inputs, args.animal, folder)) as pool:
            list(pool.map(draw, range(FRAMES), chunksize=4))
        encode(folder, args.output)


if __name__ == '__main__':
    main()
