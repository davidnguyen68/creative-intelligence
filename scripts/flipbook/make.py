#!/usr/bin/env python3
# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["numpy==2.6.0", "opencv-python-headless==5.1.0.95", "pillow==13.0.0", "scipy==1.18.1", "tinysoundfont==0.3.7"]
# [tool.uv]
# override-dependencies = ["pyaudio ; sys_platform == 'never'"]  # only tinysoundfont's live playback wants it
# exclude-newer = "2027-01-01T00:00:00Z"
# ///
"""Make a preview clip from a short list of what the friends do.

    uv run scripts/flipbook/make.py scripts/flipbook/clips/sample.json -o ~/Movies/sample.mp4

Everything happens on this computer: no video model, no upload, no cost. The art stays outside the repository.
"""
import argparse
import hashlib
import multiprocessing
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np

sys.dont_write_bytecode = True  # keep the repository folder as it was
sys.path.insert(0, str(Path(__file__).resolve().parent))
import clip  # noqa: E402
import sound  # noqa: E402
from scene import BETWEEN, H, W, Scene  # noqa: E402

FPS = 60
LOUDNESS = -14  # LUFS


def find_art(given):
    if given or os.environ.get('FLIPBOOK_ART'):
        found = [Path(given or os.environ['FLIPBOOK_ART']).expanduser()]
    else:
        found = sorted(Path('/Volumes').glob('*/Projects/flipbook-art'))
    if len(found) != 1 or not (found[0] / 'stage').is_dir():
        sys.exit(f'Art folder not found ({", ".join(map(str, found)) or "none"}). Pass --art or set FLIPBOOK_ART.')
    return found[0]


def start_worker(path, art, frames):
    global SCENE, PUSH
    cv2.setNumThreads(1)
    SHOW = clip.load(path)
    SCENE, PUSH = Scene(SHOW, art), SHOW.pushed(frames, FPS)


def one_frame(f):
    img, measured = SCENE.frame(f / FPS, PUSH[f])
    return img.tobytes(), measured


def run(*cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True)


def loudness(path):
    log = run('ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af', 'ebur128', '-f', 'null', '-').stderr
    return float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])


def label(img, text):
    cv2.putText(img, text, (6, 20), cv2.FONT_HERSHEY_SIMPLEX, .6, (255, 255, 255), 3, cv2.LINE_AA)
    cv2.putText(img, text, (6, 20), cv2.FONT_HERSHEY_SIMPLEX, .6, (20, 10, 10), 1, cv2.LINE_AA)
    return img


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('clip', help='the clip file (see clips/)')
    ap.add_argument('-o', '--out', required=True, help='the mp4 to write')
    ap.add_argument('--art', help='the private art folder')
    ap.add_argument('--sheet', help='also write a contact sheet PNG, five pictures a second')
    ap.add_argument('--jobs', type=int, default=max(1, min(8, (os.cpu_count() or 4) - 2)))
    args = ap.parse_args()
    show, art, out = clip.load(args.clip), find_art(args.art), Path(args.out).expanduser()
    out.parent.mkdir(parents=True, exist_ok=True)
    frames = round(show.length * FPS)

    with tempfile.TemporaryDirectory() as tmp:
        silent, wav = Path(tmp, 'silent.mp4'), Path(tmp, 'sound.wav')
        enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                                '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-crf', '18',
                                '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', str(silent)], stdin=subprocess.PIPE)
        seen, sheet, worst = set(), [], dict(sq=0., between=0., over10=0, torn=[])
        with multiprocessing.Pool(args.jobs, start_worker, (args.clip, art, frames)) as pool:
            for f, (raw, measured) in enumerate(pool.imap(one_frame, range(frames), chunksize=2)):
                enc.stdin.write(raw)
                seen.add(hashlib.md5(raw).digest())
                for m in measured:
                    worst['sq'] = max(worst['sq'], m['sq'])
                    worst['between'] = max(worst['between'], m['between'])
                    if m['torn']:
                        worst['torn'].append(f'{m["who"]} {m["draw"]} at {f / FPS:.3f}s')
                worst['over10'] += any(m['between'] > .10 for m in measured)
                if args.sheet and f % 12 == 0:
                    img = np.frombuffer(raw, np.uint8).reshape(H, W, 3)
                    sheet.append(label(cv2.resize(img, (270, 480), interpolation=cv2.INTER_AREA), f'{f / FPS:.1f}'))
        enc.stdin.close()
        if enc.wait():
            sys.exit('ffmpeg could not encode the pictures')
        sound.write(show, art, wav)
        gain = LOUDNESS - loudness(wav)
        run('ffmpeg', '-v', 'error', '-y', '-i', str(silent), '-i', str(wav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
            '-af', f'volume={gain:.2f}dB,alimiter=limit=0.8:level=false', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(out))

    if args.sheet:
        sheet += [np.zeros_like(sheet[0])] * (-len(sheet) % 9)
        cv2.imwrite(args.sheet, np.vstack([np.hstack(sheet[i:i + 9]) for i in range(0, len(sheet), 9)]))
    got = int(run('ffprobe', '-v', 'error', '-select_streams', 'v', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', str(out)).stdout.strip().strip(','))
    level = loudness(out)
    checks = [
        (f'{got} pictures at {FPS} a second, {got / FPS:.2f} s, {len(seen)} different', got == frames),
        (f'squash inside a pose at most {worst["sq"] * 100:.1f}% (limit 4%)', worst['sq'] <= .04 + 1e-9),
        (f'between poses at most {worst["between"] * 100:.1f}% (limit {BETWEEN:.0%}; over 10% in {worst["over10"]} pictures)', worst['between'] <= BETWEEN),
        (f'torn pictures: {len(worst["torn"])}' + ''.join(f'\n      {t}' for t in worst['torn'][:8]), not worst['torn']),
        (f'loudness {level:.1f} LUFS (aim {LOUDNESS})', abs(level - LOUDNESS) <= 1),
    ]
    for text, ok in checks:
        print('ok  ' if ok else 'FAIL', text)
    print(out)
    sys.exit(0 if all(ok for _, ok in checks) else 1)


if __name__ == '__main__':
    main()
