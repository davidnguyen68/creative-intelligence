"""Listening tool: the report must time what is on the soundtrack and say what each part is worth."""

from array import array
import contextlib
import fcntl
import io
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts' / 'listen'))
import listen
import measure
import models

RATE = measure.RATE


def clicks(bpm, seconds):
    samples = array('h', [0]) * (RATE * seconds)
    beat = 60 / bpm
    for n in range(int(seconds / beat)):
        first = round((n * beat + .005) * RATE)
        for i in range(min(800, len(samples) - first)):
            samples[first + i] = round(20000 * math.exp(-i / 200) * math.sin(i * .7))
    return samples


class MeasureTests(unittest.TestCase):
    def test_tempo_and_hits_of_a_steady_beat(self):
        db = measure.levels(clicks(128, 20))
        bpm, strength = measure.tempo(db)
        self.assertAlmostEqual(bpm, 128, delta=2)
        self.assertGreater(strength, .5)
        hits = measure.hits(db)
        self.assertEqual(len(hits), 42)
        self.assertAlmostEqual(hits[4], 4 * 60 / 128, delta=.02)

    def test_a_held_tone_has_no_pulse(self):
        tone = array('h', (round(8000 * math.sin(i * .2)) for i in range(RATE * 10)))
        self.assertIsNone(measure.tempo(measure.levels(tone)))

    def test_a_faint_track_is_raised_but_silence_is_not(self):
        self.assertIsNone(measure.lifted(array('h', [20, -20] * 100)))
        self.assertEqual(max(measure.lifted(array('h', [1000, -1000]))), 10000)

    def test_quiet_stretches(self):
        loud = array('h', [8000, -8000] * (RATE // 2))
        quiet = array('h', [0]) * RATE
        self.assertEqual(measure.silences(measure.levels(loud + quiet + loud)), [(1.0, 2.0)])


class ReportShapeTests(unittest.TestCase):
    def test_a_sound_across_slices_is_one_run_and_weak_scores_are_left_out(self):
        slices = [(0, 2, {'Music': .8, 'Meow': .05}), (2, 4, {'Music': .5, 'Meow': .2}),
                  (4, 6, {'Music': .1, 'Meow': .1}), (6, 8, {'Music': .6, 'Meow': .01})]
        self.assertEqual(listen.timeline(slices),
                         [(0, 4, 'Music', .8), (2, 4, 'Meow', .2), (6, 8, 'Music', .6)])

    def test_a_short_tail_joins_the_window_before_it(self):
        def spans(seconds):
            return [(a, b) for a, b, _ in listen.windows(array('h', [0]) * (RATE * seconds))]
        self.assertEqual(spans(62), [(0, 30), (30, 62)])
        self.assertEqual(spans(64), [(0, 30), (30, 60), (60, 64)])


class MemoryTests(unittest.TestCase):
    def test_available_memory_counts_what_macos_can_hand_out(self):
        report = ('Mach Virtual Memory Statistics: (page size of 16384 bytes)\n'
                  'Pages free:   65536.\nPages inactive: 999999.\nPages speculative: 32768.\n'
                  'Pages wired down: 999999.\nPages purgeable: 32768.\nFile-backed pages: 65536.\n'
                  'Anonymous pages: 999999.\n')
        self.assertEqual(models.available_gb(report), 3.0)

    def test_a_model_runs_in_its_own_process_and_its_death_is_reported(self):
        self.assertNotEqual(models.apart(os.getpid), os.getpid())
        with self.assertRaisesRegex(SystemExit, 'lack of memory'):
            models.apart(os._exit, 9)

    def test_the_large_model_waits_for_memory_and_gives_up(self):
        readings, pauses = iter([2.0, 5.0, 9.0]), []
        with contextlib.redirect_stderr(io.StringIO()):
            models.room(8.5, read=lambda: next(readings), sleep=pauses.append)
            self.assertEqual(pauses, [20, 20])
            with self.assertRaisesRegex(SystemExit, 'no-describe'):
                models.room(8.5, minutes=1, read=lambda: 2.0, sleep=pauses.append)
        self.assertEqual(len(pauses), 5)

    def test_a_second_run_waits_its_turn(self):
        with tempfile.TemporaryDirectory() as folder:
            lock = Path(folder) / 'lock'
            with models.turn(lock), open(lock, 'a') as other:
                with self.assertRaises(BlockingIOError):
                    fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)
            with open(lock, 'a') as other:
                fcntl.flock(other, fcntl.LOCK_EX | fcntl.LOCK_NB)


class Ears:
    """Stands in for the models and records the audio each was given."""

    def __init__(self):
        self.asked = []

    def turn(self):
        return contextlib.nullcontext()

    def room(self, needed):
        pass

    def effects(self, video):
        """A faint click 3 seconds in, as a separated effects track might hold."""
        samples = array('h', [0]) * (RATE * 4)
        samples[RATE * 3:RATE * 3 + 800] = array('h', [900, -900] * 400)
        return samples

    def speech(self, samples, language):
        return 'en', [(1.0, 2.0, 'Wake up', False), (1.5, 2.0, 'Haru', True), (2.5, 3.5, 'Thank you', False)]

    def tags(self, samples):
        return [(0.0, 2.0, {'Music': .9, 'Speech': .5}), (2.0, 4.0, {'Meow': .4})]

    def hear(self, clips, prompt):
        self.asked.append((prompt, [len(clip) / RATE for clip in clips]))
        return ['A cat meows.' for _ in clips]


@unittest.skipUnless(shutil.which('ffmpeg'), 'FFmpeg is not installed')
class VideoTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)

    def video(self, name='ad.mp4', audio=True, delay=0):
        path = self.folder / name
        command = ['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'color=s=64x64:d=4']
        if audio:
            # One second of tone starting one second into the sound.
            command += ['-itsoffset', str(delay), '-f', 'lavfi', '-i',
                        "aevalsrc='if(between(t,1,2),0.5*sin(2*PI*440*t),0)':d=4:s=48000", '-c:a', 'aac']
        subprocess.run(command + ['-c:v', 'mpeg4', str(path)], check=True)
        return path

    def run_main(self, *argv, ears=None):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                code = listen.main([str(a) for a in argv], ears or Ears())
            except SystemExit as stop:
                code = stop.code
        return code, out.getvalue(), err.getvalue()

    def test_report_holds_measurements_and_every_way_of_listening(self):
        ears = Ears()
        self.assertEqual(self.run_main('report', self.video(), '--out', self.folder / 'out', ears=ears)[0], 0)
        found = json.loads((self.folder / 'out' / 'listen.json').read_text())
        self.assertAlmostEqual(found['seconds'], 4, delta=.1)
        self.assertIsNotNone(found['loudness_lufs'])
        self.assertAlmostEqual(found['hits'][0], 1, delta=.05)
        self.assertEqual([(s['label'], s['start']) for s in found['labels']],
                         [('Music', 0), ('Speech', 0), ('Meow', 2)])
        self.assertEqual([s['label'] for s in found['effects']['labels']], ['Meow'])
        self.assertAlmostEqual(found['effects']['hits'][0], 3, delta=.02)
        self.assertEqual(found['descriptions'][0]['text'], 'A cat meows.')
        text = (self.folder / 'out' / 'listen.md').read_text()
        self.assertIn('Haru (unsure)', text)
        self.assertIn('Wake up\n', text)
        # The transcriber is sure, but the labels hear only a meow there.
        self.assertIn('Thank you (unsure)', text)
        self.assertIn('2.0–4.0 s: Meow (0.4)', text)
        self.assertIn('No person listened', text)

    def test_times_are_times_in_the_video_when_the_sound_starts_late(self):
        samples = measure.decode(self.video(delay=.5))
        self.assertAlmostEqual(measure.hits(measure.levels(samples))[0], 1.5, delta=.06)

    def test_a_report_can_leave_the_large_model_out(self):
        ears = Ears()
        self.run_main('report', self.video(), '--out', self.folder / 'out', '--no-describe', ears=ears)
        self.assertEqual(ears.asked, [])
        self.assertIn('left out', (self.folder / 'out' / 'listen.md').read_text())

    def test_the_other_findings_survive_when_the_large_model_cannot_run(self):
        class Full(Ears):
            def hear(self, clips, prompt):
                raise SystemExit('Only 3.0 GB of memory is available.')

        code, _, err = self.run_main('report', self.video(), '--out', self.folder / 'out', ears=Full())
        self.assertEqual(code, 1)
        self.assertIn('Only 3.0 GB', err)
        found = json.loads((self.folder / 'out' / 'listen.json').read_text())
        self.assertEqual(found['labels'][0]['label'], 'Music')
        self.assertIn('Only 3.0 GB', (self.folder / 'out' / 'listen.md').read_text())

    def test_ask_sends_only_the_chosen_seconds(self):
        ears = Ears()
        code, out, _ = self.run_main('ask', self.video(), 'What is that?', '--from', 1, '--to', 2.5, ears=ears)
        self.assertEqual((code, out), (0, 'A cat meows.\n'))
        (prompt, lengths), = ears.asked
        self.assertEqual(prompt, 'What is that?')
        self.assertAlmostEqual(lengths[0], 1.5, delta=.05)

    def test_a_video_without_sound_writes_no_report(self):
        code, _, err = self.run_main('report', self.video(audio=False), '--out', self.folder / 'out')
        self.assertEqual(code, 2)
        self.assertIn('cannot read the sound', err)
        self.assertFalse((self.folder / 'out').exists())


if __name__ == '__main__':
    unittest.main()
