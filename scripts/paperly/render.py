"""Render the private Paperly film from its private production inputs."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import subprocess
import tempfile

import cv2
import numpy as np

import endcard
from letter import draw_letter
from score import write_score
from shot import FIRST_SCREEN, FPS, LAST_SCREEN, Desk
from tap import Finger, read_taps
from track import desk_motion, read_clip, screen_corners

FRAMES, WORKERS = 330, 4
LAYERS = ('end-icon.png', 'end-words.png', 'end-button.png')
work = {}


def prepare(inputs, folder):
    clip = read_clip(inputs / 'phone-clip.mp4')
    np.save(folder / 'clip.npy', clip)
    np.save(folder / 'screen.npy', screen_corners(clip))
    np.save(folder / 'desk.npy', desk_motion(clip))
    np.save(folder / 'taps.npy', read_taps(inputs / 'tap-clip.mp4'))
    cv2.imwrite(str(folder / 'letter.png'), draw_letter())


def start(inputs, folder):
    cv2.setNumThreads(2)
    desk = Desk(np.load(folder / 'clip.npy', mmap_mode='r'), np.load(folder / 'screen.npy'),
                np.load(folder / 'desk.npy'), cv2.imread(str(folder / 'letter.png')), inputs / 'screens',
                Finger(np.load(folder / 'taps.npy')))
    layers = [cv2.imread(str(inputs / name), cv2.IMREAD_UNCHANGED).astype(np.float32) for name in LAYERS]
    work.update(desk=desk, card=endcard.EndCard(desk, layers), paint=endcard.Paint(), folder=folder)


def draw(n):
    t = n / FPS
    picture = work['card'].frame(n) if t >= endcard.UNCOVER else work['desk'].frame(n)
    if endcard.COVER <= t < endcard.CLEAR:
        picture = work['paint'].over(picture, t)
    cv2.imwrite(str(work['folder'] / f'{n:04d}.png'), np.clip(picture, 0, 255).astype(np.uint8))


def encode(folder, output):
    write_score(folder / 'score.wav', FRAMES / FPS)
    # AAC pushes the short clicks above the loudness limit, so the limit and bitrate leave them room.
    subprocess.run([
        'ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', folder / '%04d.png',
        '-i', folder / 'score.wav', '-af', 'loudnorm=I=-14:TP=-2.5:LRA=9', '-ar', '48000',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264',
        '-preset', 'slow', '-crf', '17', '-maxrate', '9M', '-bufsize', '14M', '-colorspace', 'bt709',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '320k',
        '-t', str(FRAMES / FPS), '-movflags', '+faststart', output], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    needed = ['phone-clip.mp4', 'tap-clip.mp4', *LAYERS,
              *(f'screens/{n:04d}.png' for n in range(FIRST_SCREEN, LAST_SCREEN + 1))]
    missing = [name for name in needed if not (args.inputs / name).is_file()]
    if missing:
        parser.error(f'missing inputs: {", ".join(missing[:5])}')
    if args.output.exists():
        parser.error(f'{args.output} already exists')
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        prepare(args.inputs, folder)
        with ProcessPoolExecutor(WORKERS, initializer=start, initargs=(args.inputs, folder)) as pool:
            list(pool.map(draw, range(FRAMES)))
        encode(folder, args.output)


if __name__ == '__main__':
    main()
