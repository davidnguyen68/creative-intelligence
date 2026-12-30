"""Render one private ThingPal film from its private production inputs."""

import argparse
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import subprocess
import tempfile

import cv2

import picture
from film import Film
from looks import LOOKS
from picture import FPS, HEIGHT, WIDTH
from score import write_score
from stories import SHUTTER, STORIES
from timeline import Timeline

WORKERS = 6
work = {}


def start(inputs, story, look):
    cv2.setNumThreads(1)
    picture.use(inputs, look)
    work['film'] = Film(Timeline(story))


def draw(number):
    return work['film'].frame(number / FPS).tobytes()


def missing(inputs, story):
    recorded = {picture.recording_path(phone['recording']) for shot in STORIES[story]['shots'] for phone in shot['phones']}
    pets = {f"pets/{pet['name']}" for shot in STORIES[story]['shots'] for pet in shot['pets']}
    needed = ['fonts/Baloo2-800.ttf', 'logo.png', 'mug.png', 'voice/words.json',
              *(f'{name}.png' if '/empty' in name else f'{name}/times.json' for name in sorted(recorded | pets)),
              *(f'voice/{line}.wav' for line, _, _ in STORIES[story]['lines'])]
    return [name for name in needed if not (inputs / name).is_file()]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('story', choices=STORIES)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--look', choices=LOOKS, default='bright')
    args = parser.parse_args()
    picture.use(args.inputs, args.look)
    if gone := missing(args.inputs, args.story):
        parser.error(f'missing inputs: {", ".join(gone[:5])}')
    if args.output.exists():
        parser.error(f'{args.output} already exists')
    timeline = Timeline(args.story)
    with tempfile.TemporaryDirectory() as folder:
        sound = Path(folder) / 'score.wav'
        write_score(sound, timeline, SHUTTER)
        encoder = subprocess.Popen([
            'ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{WIDTH}x{HEIGHT}', '-r', str(FPS), '-i', '-',
            '-i', sound, '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-colorspace', 'bt709',
            '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-crf', '18', '-preset', 'fast',
            '-c:a', 'aac', '-b:a', '192k', '-af', 'loudnorm=I=-14:TP=-1.2:LRA=9', '-ar', '48000', '-t', str(timeline.length),
            '-movflags', '+faststart', args.output], stdin=subprocess.PIPE)
        with ProcessPoolExecutor(WORKERS, initializer=start, initargs=(args.inputs, args.story, args.look)) as pool:
            for frame in pool.map(draw, range(timeline.frames), chunksize=4):
                encoder.stdin.write(frame)
        encoder.stdin.close()
        if encoder.wait():
            raise SystemExit('ffmpeg could not write the film')


if __name__ == '__main__':
    main()
