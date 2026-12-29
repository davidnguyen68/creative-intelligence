"""Render one private Face Reader film from its private production inputs."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import re
import subprocess
import tempfile

import cv2
import numpy as np

import picture
import stories
from picture import FPS
from score import write_score
from script import SCRIPT, VOICES, Captions

WORKERS = 6
work = {}


def start(inputs, story, voice, folder):
    cv2.setNumThreads(1)
    picture.use(inputs)
    work.update(story=story, voice=voice, folder=folder, captions=Captions(story, voice))


def draw(f):
    grain = np.random.default_rng(f).normal(0, 1, (picture.HEIGHT, picture.WIDTH, 1))  # hides banding in the soft colours
    frame = np.clip(stories.frame(work['story'], work['voice'], f) + grain, 0, 255).astype(np.uint8)
    frame = np.clip(work['captions'].draw(frame, f), 0, 255).astype(np.uint8)
    cv2.imwrite(str(work['folder'] / f'{f:04d}.png'), frame, [cv2.IMWRITE_PNG_COMPRESSION, 1])


def loudness(path):
    report = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'],
                            check=True, capture_output=True, text=True).stderr
    return float(re.findall(r'^ +I: +(\S+) LUFS', report, re.M)[-1])


def encode(folder, output):
    # One fixed gain for the whole film: automatic levelling pulls the music up and down between the lines.
    gain = -13.8 - loudness(folder / 'score.wav')
    subprocess.run([
        'ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', folder / '%04d.png', '-i', folder / 'score.wav',
        '-af', f'volume={gain:.1f}dB,alimiter=limit=0.8:attack=4:release=80:level=false', '-ar', '48000',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'fast', '-crf', '17',
        '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', output], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('story', choices=stories.LENGTH)
    parser.add_argument('voice', choices=sorted({voice for voices in VOICES.values() for voice in voices}))
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.voice not in VOICES[args.story]:
        parser.error(f'{args.story} is spoken by: {", ".join(VOICES[args.story])}')
    needed = ['garden.npy', 'warm.npy', 'wall.npy', 'app/app-icon.webp', 'fonts/InstrumentSans.ttf',
              *(f'app/{person}-words.json' for person in 'imw'), f'voice/{args.voice}/words.json',
              *(f'voice/{args.voice}/{line[0]}.wav' for line in SCRIPT[args.story])]
    missing = [name for name in needed if not (args.inputs / name).is_file()]
    if missing:
        parser.error(f'missing inputs: {", ".join(missing[:5])}')
    if args.output.exists():
        parser.error(f'{args.output} already exists')
    picture.use(args.inputs)
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        write_score(folder / 'score.wav', args.story, args.voice)
        with ProcessPoolExecutor(WORKERS, initializer=start, initargs=(args.inputs, args.story, args.voice, folder)) as pool:
            list(pool.map(draw, range(stories.LENGTH[args.story]), chunksize=4))
        encode(folder, args.output)


if __name__ == '__main__':
    main()
