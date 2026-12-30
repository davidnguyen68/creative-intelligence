"""Check an AppBiz export against the source settings used to render it."""

import argparse
from fractions import Fraction
from itertools import combinations
import json
from operator import mul, sub
from pathlib import Path
import re
import subprocess
import sys

from film_sources import SOURCES


# Half-open frame intervals and rectangles: touching edges or a cut are not overlaps.
def captions(film):
    issues = {}
    for f, boxes in enumerate(film.frames):
        for name, (x, y, right, bottom) in boxes.items():
            if not (0 <= x < right <= film.width and 0 <= y < bottom <= film.height):
                issues.setdefault(f'caption outside frame: {name}', f)
        for (a, left), (b, right) in combinations(boxes.items(), 2):
            if all(max(left[i], right[i]) < min(left[i + 2], right[i + 2]) for i in (0, 1)):
                issues.setdefault(f'caption overlap: {a} / {b}', f)
    for line, first, end, names in film.speech:
        if not any(name in film.frames[f] or name in film.marked[f]
                   for f in range(max(0, first), min(end, len(film.frames))) for name in names):
            issues.setdefault(f'no caption or phone marking: {line}', first)
    return [(f, reason) for reason, f in issues.items()]


def difference(a, b):
    return sum(map(abs, map(sub, a, b))) / len(a)


def inspect_frames(frames, fps, first=0, app=False):
    """Compare an app crop or a whole shot, retaining the first frame of each suspect run."""
    issues = []
    before = previous = anchor = None
    blank = False
    last_change = 0
    for f, frame in enumerate(frames, first):
        if previous is not None:
            change = difference(previous, frame)
            jump = min(last_change, change)
            if before is not None and jump > 30 and difference(before, frame) < jump / 3:
                issues.append((f - 1, 'one-frame flash'))
            last_change = change
        before, previous = previous, frame
        if not app:
            continue
        variance = sum(map(mul, frame, frame)) / len(frame) - (sum(frame) / len(frame)) ** 2
        if variance < 3 ** 2:
            if not blank:
                issues.append((f, 'blank app screen'))
            blank, anchor = True, None
            continue
        blank = False
        # Compare with the start of the hold, not just the previous frame: slow pans accumulate.
        if anchor is None or difference(anchor, frame) > .65:
            anchor, since = frame, f
        if f - since + 1 == fps:
            issues.append((since, 'frozen app screen'))
    return issues


WIDTH, HEIGHT = 90, 160


def video(path, film):
    data = subprocess.check_output(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                                    'stream=width,height,avg_frame_rate', '-of', 'json', path])
    stream, = json.loads(data)['streams']
    if (stream['width'] * film.height != stream['height'] * film.width
            or Fraction(stream['avg_frame_rate']) != film.fps):
        raise ValueError('video shape or frame rate does not match the source')
    # Keep every frame, including duplicate timestamps. These short films need only thumbnail pixels.
    data = subprocess.check_output(['ffmpeg', '-v', 'error', '-xerror', '-i', path, '-map', '0:v:0',
                                    '-frames:v', str(len(film.frames) + 1),
                                    '-vf', f'scale={WIDTH}:{HEIGHT}:flags=area,format=gray',
                                    '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'])
    stride = WIDTH * HEIGHT
    if len(data) != len(film.frames) * stride:
        raise ValueError(f'expected {len(film.frames)} frames, decoded {len(data) / stride:g}')
    frames = [data[i:i + stride] for i in range(0, len(data), stride)]
    issues = inspect_frames(frames, film.fps)
    for start, end, box in film.screens:
        x, y, right, bottom = (round(p * scale) for p, scale in zip(box, (WIDTH, HEIGHT, WIDTH, HEIGHT)))
        crop = (b''.join(frame[row + x:row + right] for row in range(y * WIDTH, bottom * WIDTH, WIDTH))
                for frame in frames[start:end])
        issues.extend(inspect_frames(crop, film.fps, start, app=True))
    return issues


def loudness(path):
    summary = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-xerror', '-i', path, '-map', '0:a:0',
                              '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                             check=True, stderr=subprocess.PIPE, text=True).stderr
    integrated = re.findall(r'^ +I: +(\S+) LUFS', summary, re.M)
    peak = re.findall(r'^ +Peak: +(\S+) dBFS', summary, re.M)
    if not integrated or not peak:
        raise ValueError('could not measure integrated loudness and true peak')
    return float(integrated[-1]), float(peak[-1])


def audio_issues(level, peak):
    if not -16 <= level <= -12:
        yield 'loudness outside -16 to -12 LUFS'
    if peak >= 0:
        yield 'true peak reaches or exceeds 0 dBTP'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', choices=SOURCES)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('film', type=Path)
    parser.add_argument('--story', help='same story, animal or Palm Reader cut as the render')
    parser.add_argument('--voice', help='same voice as the render')
    args = parser.parse_args()
    if not args.inputs.is_dir() or not args.film.is_file():
        parser.error('give a private input directory and an existing finished film')
    # Each renderer imports sibling modules such as picture and score by their short names.
    sys.path.insert(0, str(Path(__file__).resolve().parent / args.source))
    try:
        film = SOURCES[args.source](args.inputs, args.story, args.voice)
        issues = captions(film) + video(args.film.resolve(), film)
        level, peak = loudness(args.film.resolve())
    except subprocess.CalledProcessError as exc:
        detail = exc.stderr.strip().splitlines()[-1] if exc.stderr else 'cannot decode the selected stream'
        parser.error(f'check incomplete: {exc.cmd[0]}: {detail}')
    except (ImportError, OSError, ValueError, KeyError, IndexError, ZeroDivisionError) as exc:
        parser.error(f'check incomplete: {exc}')
    print(f'{args.film.name}: {len(film.frames)} frames at {film.fps} fps; '
          f'{len(film.speech)} speech cues; {len(film.screens)} app intervals')
    print(f'Integrated loudness {level:g} LUFS; true peak {peak:g} dBTP')
    for frame, message in sorted(set(issues)):
        print(f'{frame / film.fps:.3f}s (frame {frame}): {message}')
    audio = list(audio_issues(level, peak))
    for message in audio:
        print(f'Whole film: {message}')
    if issues or audio:
        return 1
    print('No automatic flags. Watch and listen to the whole export.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
