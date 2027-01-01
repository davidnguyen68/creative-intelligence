#!/usr/bin/env python3
# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["demucs==4.0.1", "faster-whisper==1.2.1", "mlx==0.33.0", "mlx-audio==0.6.13", "torch==2.9.1", "torchaudio==2.9.1", "transformers==5.27.1"]
# [tool.uv]
# exclude-newer = "2027-01-01T00:00:00Z"
# ///
"""Hear a local video's soundtrack on this computer: speech, music and sound effects."""

import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]

from check_film import loudness
import measure
import models

WINDOW = 30  # seconds of audio the model describes at a time
HEARD = .15  # classifier score from which a sound is listed; short effects under music score low
# The classifier's labels for a voice. "Singing bowl" is not one.
VOICE = re.compile(r'speech|narration|conversation|singing$|rapping', re.I)
PROMPT = ('Describe the soundtrack of this video ad as a timeline. For each part, give the time range, '
          'the music (instruments, mood, speed and how it changes), every sound effect and any speech.')
TRUST = """\
No person listened. Nothing was uploaded.

## How far to trust this

- **Measured** values come from the samples. The tempo is an estimate and may read half or double.
- **Speech** is a transcription. It can mishear names and sung words, and write words over music alone.
  A line is marked unsure when the transcriber doubts it or the sound labels hear no voice at that time.
- **Sound labels** come from a classifier on 2-second slices, so a time is only that exact. It names kinds
  of sound, not their source, and can miss a short effect under music.
- **Effects track** is what is left after a separation model takes out music and speech. It shows short effects
  under music, but can keep some music in it or take a voice-like effect, such as a meow, out with the speech.
- **Descriptions** come from an audio model. It can misname or miss a sound, and time it a second or two off.
  Treat a detail as heard when the labels or measurements agree; otherwise call it the model's guess.
  Check one moment with `listen.py ask VIDEO "question" --from S --to S`."""


def timeline(slices, heard=HEARD):
    """(start, end, label, best score) for each unbroken run of a label, in order of appearance."""
    runs, open_runs = [], {}
    for start, end, scores in slices:
        for label, score in scores.items():
            if score < heard:
                continue
            run = open_runs.get(label)
            if run and abs(run[1] - start) < .01:
                run[1], run[3] = end, max(run[3], score)
            else:
                open_runs[label] = run = [start, end, label, score]
                runs.append(run)
    return sorted((tuple(run) for run in runs), key=lambda run: (run[0], -run[3]))


def voiced(slices, start, end):
    """Whether the classifier hears a voice too, which catches words transcribed over music."""
    return any(score >= HEARD and VOICE.search(label)
               for first, last, scores in slices if first < end and last > start
               for label, score in scores.items())


def windows(samples, seconds=WINDOW):
    """(start, end, samples); a tail under 3 seconds joins the window before it."""
    size, found = seconds * measure.RATE, []
    first = 0
    while first < len(samples):
        last = first + size
        if len(samples) - last < 3 * measure.RATE:
            last = len(samples)
        found.append((first / measure.RATE, last / measure.RATE, samples[first:last]))
        first = last
    return found


def effects_found(samples, ears):
    """Labels and jumps in the effects track, leaving out what the separation should have removed."""
    loud = measure.lifted(samples)
    if loud is None:
        return [], []
    labels = [run for run in timeline(ears.tags(loud))
              if 'music' not in run[2].lower() and run[2] not in ('Speech', 'Television')]
    return labels, measure.hits(measure.levels(loud))


def named(runs):
    return [{'start': a, 'end': b, 'label': label, 'score': round(score, 2)} for a, b, label, score in runs]


def study(video, language=None, ears=models):
    """(findings, windows) from everything but the audio model. `ears` does the model work."""
    samples = measure.decode(video)
    if not samples:
        raise ValueError('the audio stream is empty')
    db = measure.levels(samples)
    try:
        loud, peak = loudness(video)
    except ValueError:
        loud = peak = None  # too short or too quiet for ebur128
    pulse = measure.tempo(db)
    spoken, lines = ears.speech(samples, language)
    slices = ears.tags(samples)
    labels = timeline(slices)
    effect_labels, effect_hits = effects_found(ears.effects(video), ears)
    found = {
        'video': Path(video).name,
        'seconds': round(len(samples) / measure.RATE, 2),
        'loudness_lufs': loud,
        'true_peak_dbtp': peak,
        'tempo': pulse and {'bpm': round(pulse[0]), 'strength': round(pulse[1], 2)},
        'silences': measure.silences(db),
        'hits': measure.hits(db),
        'labels': named(labels),
        'effects': {'labels': named(effect_labels), 'hits': effect_hits},
        'language': spoken if lines else None,
        'speech': [{'start': round(a, 2), 'end': round(b, 2), 'text': text,
                    'unsure': unsure or not voiced(slices, a, b)}
                   for a, b, text, unsure in lines],
        'descriptions': [],
    }
    return found, windows(samples)


def describe(parts, ears):
    answers = ears.hear([part for _, _, part in parts], PROMPT)
    return [{'start': a, 'end': round(b, 2), 'text': text} for (a, b, _), text in zip(parts, answers)]


def write(found, folder):
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'listen.json').write_text(json.dumps(found, indent=1, ensure_ascii=False) + '\n')
    (folder / 'listen.md').write_text(render(found))


def render(found):
    span = lambda a, b: f'{a:.1f}–{b:.1f} s'
    level = ('not measurable' if found['loudness_lufs'] is None else
             f'{found["loudness_lufs"]:g} LUFS, true peak {found["true_peak_dbtp"]:g} dBTP')
    pulse = found['tempo']
    jumps = ', '.join(f'{t:.2f}' for t in found['hits']) or 'none'
    lines = [f'# Soundtrack of {found["video"]}', '', f'{found["seconds"]:g} seconds. {TRUST}', '',
             '## Measured', '',
             f'- Loudness: {level}',
             '- Tempo: ' + (f'about {pulse["bpm"]} beats a minute (regularity {pulse["strength"]:g} of 1)'
                            if pulse else 'no steady pulse found'),
             '- Silent stretches: ' + (', '.join(span(a, b) for a, b in found['silences']) or 'none'),
             f'- Sudden jumps in level, such as hits, taps or syllables (seconds): {jumps}',
             '', '## Sound labels by time', '']
    listed = lambda runs: [f'- {span(s["start"], s["end"])}: {s["label"]} ({s["score"]:g})' for s in runs] or ['None.']
    effects = found['effects']
    lines += listed(found['labels'])
    lines += ['', '## Effects track, with music and speech taken out', ''] + listed(effects['labels'])
    lines += ['', 'Jumps in this track (seconds): ' + (', '.join(f'{t:.2f}' for t in effects['hits']) or 'none')]
    lines += ['', '## Speech' + (f' (language: {found["language"]})' if found['language'] else ''), '']
    lines += [f'- {span(s["start"], s["end"])}: {s["text"]}' + (' (unsure)' if s['unsure'] else '')
              for s in found['speech']] or ['No speech found.']
    lines += ['', '## What the audio model heard', '']
    if not found['descriptions']:
        lines += [found['not_described']]
    for part in found['descriptions']:
        lines += [f'### {span(part["start"], part["end"])} (times inside start at this part\'s start)', '',
                  part['text'], '']
    return '\n'.join(lines).rstrip() + '\n'


def main(argv=None, ears=models):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    commands.add_parser('setup', help='download the models once (about 8 GB); the only step that uses the network')
    report = commands.add_parser('report', help='write listen.md and listen.json for one video')
    report.add_argument('video', type=Path)
    report.add_argument('--out', type=Path, required=True, help='folder for the report, outside Git')
    report.add_argument('--language', help='spoken language code such as en or hi, when known')
    report.add_argument('--no-describe', action='store_true',
                        help='leave out the 7 GB audio model when memory is short')
    ask = commands.add_parser('ask', help='put one question about the sound to the audio model')
    ask.add_argument('video', type=Path)
    ask.add_argument('question')
    ask.add_argument('--from', dest='start', type=float, default=0.0)
    ask.add_argument('--to', dest='end', type=float)
    args = parser.parse_args(argv)

    if args.command == 'setup':
        ears.setup()
        return 0
    # Read when huggingface_hub is first imported, which is later, inside models.
    os.environ['HF_HUB_OFFLINE'] = '1'
    if not args.video.is_file():
        parser.error(f'no such video: {args.video}')
    try:
        if args.command == 'ask':
            if args.start < 0 or (args.end is not None and args.end <= args.start):
                parser.error('--from must be 0 or more and --to must be after it')
            samples = measure.decode(args.video, args.start, args.end)
            if not samples:
                parser.error('there is no sound in that range')
            if len(samples) > (WINDOW + 3) * measure.RATE:
                parser.error(f'ask about at most {WINDOW} seconds; set --from and --to')
            with ears.turn():
                print(ears.hear([samples], args.question)[0])
            return 0
        with ears.turn():
            ears.room(2.5)
            found, parts = study(args.video.resolve(), args.language, ears)
            # Saved before the large model runs, so that running short of memory loses only its part.
            found['not_described'] = ('The audio model was left out of this run.' if args.no_describe
                                      else 'The audio model has not finished.')
            write(found, args.out)
            code = 0
            if not args.no_describe:
                try:
                    found['descriptions'] = describe(parts, ears)
                    del found['not_described']
                except SystemExit as stop:
                    found['not_described'], code = str(stop), 1
                    print(stop, file=sys.stderr)
                write(found, args.out)
    except subprocess.CalledProcessError as error:
        detail = error.stderr.decode() if isinstance(error.stderr, bytes) else error.stderr
        parser.error('cannot read the sound: ' + (detail or '').strip().rpartition('\n')[2])
    except ValueError as error:
        parser.error(str(error))
    print(args.out / 'listen.md')
    return code


if __name__ == '__main__':
    sys.exit(main())
