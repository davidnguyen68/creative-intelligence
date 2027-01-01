"""Haru motion: the approved art and screen survive the video model, and nothing uploads."""

import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

try:
    import numpy as np
    from PIL import Image
except ImportError:
    raise unittest.SkipTest('Haru motion tests need NumPy and Pillow')

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts/haru-motion'
sys.path.insert(0, str(SCRIPTS))
import animate
import art
from home import MARK, MODEL, in_the_way, model_home, refusal
import memory

OPENCV = importlib.util.find_spec('cv2') is not None
if OPENCV:
    import motion

CREAM, ORANGE, INK, GREEN = (243, 238, 226), (212, 126, 78), (20, 12, 8), (50, 190, 60)


def drawing(extra=None):
    """A small stand-in character: outlined cream body with an orange ear."""
    rgba = np.zeros((100, 80, 4), np.uint8)
    rgba[10:90, 10:70] = INK + (255,)
    rgba[14:86, 14:66] = CREAM + (255,)
    rgba[14:34, 14:34] = ORANGE + (255,)
    # Rounded corners, so the trimmed drawing still has a transparent background.
    for rows in (slice(10, 16), slice(84, 90)):
        for columns in (slice(10, 16), slice(64, 70)):
            rgba[rows, columns] = 0
    if extra:
        rgba[50:70, 30:50] = extra + (255,)
    return art.trim(rgba)


def model_frames(count=25):
    """What a model might return: the character slides right and gets a mouth it never had."""
    first, _, _ = art.start_frame(drawing(), (448, 384), 'green')
    redrawn = first.copy()
    redrawn[200:230, 210:240] = (150, 30, 30)
    frames = [first]
    for index in range(1, count):
        frame = np.full_like(first, art.KEYS['green'][0])
        frame[:, index:] = redrawn[:, :-index]
        frames.append(frame)
    return frames


class BackdropTests(unittest.TestCase):
    def test_backdrop_avoids_the_drawings_colours(self):
        self.assertEqual(art.pick_key(drawing()), 'green')
        self.assertNotEqual(art.pick_key(drawing(extra=GREEN)), 'green')

    def test_drawing_without_transparency_is_refused(self):
        with self.assertRaises(ValueError):
            art.trim(np.full((20, 20, 4), 255, np.uint8))

    def test_start_frame_leaves_headroom(self):
        first, placed, (x, y, w, h) = art.start_frame(drawing(), (448, 640), 'green')
        self.assertEqual(first.shape, (640, 448, 3))
        self.assertGreater(y, 640 - (y + h))
        self.assertEqual(tuple(first[0, 0]), art.KEYS['green'][0])
        self.assertEqual(placed[0, 0, 3], 0)

    def test_cover_ignores_a_shaded_backdrop_and_keeps_the_character(self):
        first, placed, _ = art.start_frame(drawing(), (448, 640), 'green')
        # A soft shadow the model paints onto the backdrop.
        first[600:620, 100:350] = (0, 130, 0)
        cover = art.cover(first, 'green')
        self.assertEqual(cover[610, 200], 0)
        self.assertTrue((cover[placed[..., 3] == 255] == 1).all())


class ScreenTests(unittest.TestCase):
    def setUp(self):
        self.screen = np.random.default_rng(1).integers(0, 256, (901, 601, 3), dtype=np.uint8)
        _, self.layer, _ = art.start_frame(drawing(), (448, 640), 'green')

    def test_screen_is_untouched_where_the_layer_is_clear(self):
        out = art.over(self.screen, self.layer, (-50, 100))
        clear = np.ones(self.screen.shape[:2], bool)
        clear[100:740, :398] = self.layer[:, 50:, 3] == 0
        np.testing.assert_array_equal(out[clear], self.screen[clear])
        self.assertGreater((out != self.screen).any(-1).sum(), 1000)

    def test_a_character_past_the_screen_edge_is_noticed(self):
        self.assertFalse(art.cut_off(self.layer, (0, 0), self.screen))
        for origin in ((-200, 0), (400, 0), (0, -400), (0, 500), (5000, 5000)):
            self.assertTrue(art.cut_off(self.layer, origin, self.screen), origin)

    def test_odd_screen_sides_are_padded_never_cropped(self):
        padded = art.even(self.screen)
        self.assertEqual(padded.shape, (902, 602, 3))
        np.testing.assert_array_equal(padded[:901, :601], self.screen)


class OriginalArtTests(unittest.TestCase):
    def test_the_stage_holds_the_original_drawing_resized_once(self):
        original = np.asarray(Image.fromarray(drawing()).resize((600, 800), Image.NEAREST))
        _, _, box = art.start_frame(original, (448, 640), 'green')
        stage, (x, y) = art.stage(original, (448, 640), box, 700)
        want = np.asarray(Image.fromarray(original).resize((525, 700), Image.LANCZOS))
        solid = want[..., 3] == 255
        np.testing.assert_array_equal(stage[y:y + 700, x:x + 525][solid], want[solid])


@unittest.skipUnless(OPENCV, 'needs OpenCV')
class MotionTests(unittest.TestCase):
    def setUp(self):
        self.frames = model_frames(12)
        self.covers = [art.cover(frame, 'green') for frame in self.frames]
        self.placed = art.start_frame(drawing(), (448, 384), 'green')[1]

    def test_an_unmoved_frame_is_the_drawing_itself(self):
        moves = motion.follow(self.frames, self.covers)
        np.testing.assert_array_equal(motion.bend(self.placed, moves[0]), self.placed)

    def test_movement_carries_the_drawings_colours_not_the_models(self):
        bent = motion.bend(self.placed, motion.follow(self.frames, self.covers)[-1])
        across = lambda layer: np.nonzero(layer[..., 3] > 127)[1].mean()
        self.assertAlmostEqual(across(bent) - across(self.placed), 11, delta=3)
        # The model painted a dark red mouth; no pixel of it may reach the drawing.
        red = (np.abs(bent[..., :3].astype(int) - (150, 30, 30)).sum(-1) < 60) & (bent[..., 3] > 200)
        self.assertEqual(int(red.sum()), 0)

    def test_stretching_is_measured_and_sliding_is_not(self):
        cover = self.placed[..., 3] / 255
        still = np.zeros((*cover.shape, 2), np.float32)
        self.assertEqual(motion.stretched(still + 9, cover), 0)
        down, across = np.mgrid[0:cover.shape[0], 0:cover.shape[1]].astype(np.float32)
        self.assertEqual(motion.stretched(np.dstack([across, down]) * 0.5, cover), 1)
        # Half as wide and twice as tall covers the same area.
        self.assertEqual(motion.stretched(np.dstack([across, -down / 2]), cover), 1)
        # A quarter turn changes no proportion.
        self.assertEqual(motion.stretched(np.dstack([-down - across, across - down]), cover), 0)


class FlagTests(unittest.TestCase):
    FINE = {'follows': 0.98, 'leavesFrame': False, 'stretched': 0.0, 'cutOff': False}

    def faults(self, **change):
        return [flag['fault'] for flag in art.flags([self.FINE, {**self.FINE, **change}])]

    def test_each_fault_is_named(self):
        self.assertEqual(self.faults(), [])
        self.assertEqual(self.faults(stretched=0.5), ['the movement stretches the drawing'])
        self.assertEqual(self.faults(follows=0.8), ["the drawing could not follow all of the model's movement"])
        self.assertEqual(self.faults(leavesFrame=True), ['character leaves the frame'])
        self.assertEqual(self.faults(cutOff=True), ['the screen edge cuts the character off'])


# Stands in for the model's Python: it notes whether a connection is refused, then runs.
PYTHON = '''#!/bin/sh
"{python}" -I -c 'import socket
try:
    socket.create_connection(("127.0.0.1", {port}), 2); print("open")
except PermissionError:
    print("sealed")' >> "{log}"
exec "{python}" "$@"
'''


@unittest.skipUnless(OPENCV and Path('/usr/bin/sandbox-exec').exists() and shutil.which('ffmpeg'),
                     'needs macOS, OpenCV and FFmpeg')
class CommandTests(unittest.TestCase):
    """animate.py as it is really started, with a stand-in for the installed model."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name).resolve()
        server = socket.socket()
        self.addCleanup(server.close)
        server.bind(('127.0.0.1', 0))
        server.listen(8)
        self.log = self.root / 'seen'
        python = self.root / 'home/venv/bin/python'
        python.parent.mkdir(parents=True)
        python.write_text(PYTHON.format(python=sys.executable, port=server.getsockname()[1], log=self.log))
        python.chmod(0o755)
        (self.root / 'home' / MODEL).mkdir()
        (self.root / 'home' / MODEL / 'READY').touch()
        self.drawing = self.root / 'cat.png'
        Image.fromarray(drawing()).save(self.drawing)
        self.screen = self.root / 'screen.png'
        Image.fromarray(np.full((301, 401, 3), 90, np.uint8)).save(self.screen)
        self.run_folder = self.saved_run()

    def saved_run(self):
        out = self.root / 'run'
        (out / 'raw').mkdir(parents=True)
        size = art.canvas_size(*drawing().shape[1::-1], 448)
        for index, frame in enumerate(model_frames()):
            Image.fromarray(frame).resize(size).save(out / 'raw' / f'{index:04d}.png')
        (out / 'run.json').write_text(json.dumps({
            'drawing': hashlib.sha256(self.drawing.read_bytes()).hexdigest(),
            'size': list(size), 'backdrop': art.pick_key(drawing()), 'frames': 25}))
        return out

    def animate(self, *arguments, out=None, **environment):
        return subprocess.run(
            [sys.executable, '-B', str(SCRIPTS / 'animate.py'), str(self.drawing), 'a sway',
             str(out or self.run_folder), '--size', '448', *arguments],
            env={**os.environ, 'VIDEO_MODELS_HOME': str(self.root / 'home'), **environment},
            capture_output=True, text=True, timeout=120)

    def assert_private(self, *paths):
        for path in paths:
            self.assertEqual(stat.S_IMODE(path.stat().st_mode) & 0o077, 0, path)

    def place(self, at='100,120,150'):
        return ('--recut', '--over', str(self.screen), '--at', at)

    def test_a_clip_is_cut_offline_from_the_original_drawing_and_earlier_cuts_stay(self):
        first = self.animate(*self.place())
        self.assertIn(first.returncode, (0, 1), first.stderr)
        preview = self.run_folder / 'cut-1/preview.mp4'
        kept = preview.read_bytes()
        again = self.animate(*self.place('10,20,100'))
        self.assertIn(again.returncode, (0, 1), again.stderr)
        self.assertEqual(preview.read_bytes(), kept)
        self.assertTrue((self.run_folder / 'cut-2/preview.mp4').exists())
        # Each command tries the sandboxed Python once, then runs in it.
        self.assertEqual(self.log.read_text().split(), ['sealed'] * 4)
        cut = self.run_folder / 'cut-1'
        self.assert_private(cut, preview, cut / 'contact.png', cut / 'fidelity.json', cut / 'layers/0000.png')
        shown = subprocess.run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v',
                                '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'csv=p=0',
                                str(preview)], capture_output=True, text=True, check=True).stdout.strip()
        self.assertEqual(shown, '402,302,25')
        layer = np.asarray(Image.open(self.run_folder / 'cut-1/layers/0000.png'))
        width = round(drawing().shape[1] * 150 / drawing().shape[0])
        want = np.asarray(Image.fromarray(drawing()).resize((width, 150), Image.LANCZOS))
        rows, columns = np.nonzero(layer[..., 3])
        top, left = rows.min(), columns.min()
        np.testing.assert_array_equal(layer[top:top + 150, left:left + width], want)

    def test_generation_runs_with_no_network_and_a_failure_is_no_clip(self):
        out = self.root / 'new'
        run = self.animate(out=out)
        self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
        self.assertIn('No clip: generation stopped', run.stderr)
        # The trial start, the command itself, then the generation it starts.
        self.assertEqual(self.log.read_text().split(), ['sealed'] * 3)
        self.assertFalse((out / 'run.json').exists())
        self.assert_private(out, out / 'raw', out / 'start.png')

    def test_a_sandbox_that_cannot_start_is_no_clip(self):
        (self.root / 'home/venv/bin/python').write_text('#!/bin/sh\nexit 1\n')
        self.refused('could not be started with the network blocked')

    def refused(self, reason, *arguments):
        run = self.animate(*(arguments or self.place()))
        self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
        self.assertIn(reason, run.stderr)
        self.assertEqual(list(self.run_folder.glob('*cut-*')), [])

    def test_a_recut_of_another_drawing_is_refused(self):
        Image.fromarray(drawing(extra=ORANGE)).save(self.drawing)
        self.refused('made with another drawing')

    def test_a_recut_of_an_incomplete_or_mismatched_run_is_refused(self):
        (self.run_folder / 'raw/0024.png').rename(self.run_folder / 'raw/0025.png')
        self.refused('exactly the 25 frames')
        (self.run_folder / 'raw/0025.png').rename(self.run_folder / 'raw/0024.png')
        Image.new('RGB', (384, 384)).save(self.run_folder / 'raw/0007.png')
        self.refused('0007.png is not')
        (self.run_folder / 'run.json').unlink()
        self.refused('holds no finished run')

    def test_bad_inputs_end_with_status_2(self):
        self.refused('--at', *self.place('100,120'))
        self.refused('--size', '--recut', '--size', '500')
        self.refused('--at', *self.place('inf,120,150'))
        for limit in ('nan', 'plenty'):
            run = self.animate(*self.place(), VIDEO_MEMORY_LIMIT_GB=limit)
            self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
        self.screen.write_text('not a picture')
        self.refused('No clip: cannot identify image')

    def test_an_unexpected_failure_is_not_a_flagged_clip(self):
        with mock.patch.object(animate, 'launch', side_effect=RuntimeError('broke')), \
                mock.patch('sys.stderr'):
            self.assertEqual(animate.main([str(self.drawing), 'a sway', str(self.run_folder)]), 2)

    def test_the_first_start_is_relaunched_whatever_the_probe_or_environment_says(self):
        self.addCleanup(os.umask, os.umask(0o022))
        environment = {'VIDEO_MODELS_HOME': str(self.root / 'home'), animate.SEALED: '1'}
        arguments = [str(self.drawing), 'a sway', str(self.run_folder), '--recut']
        with mock.patch.dict(os.environ, environment), mock.patch.object(animate, 'sealed', return_value=True), \
                mock.patch.object(animate, 'seal', side_effect=SystemExit('relaunched')), \
                mock.patch.object(animate, 'animate') as opened, mock.patch.object(memory, 'guard'):
            with self.assertRaisesRegex(SystemExit, 'relaunched'):
                animate.main(arguments)
        opened.assert_not_called()


class SetupTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name)

    def folder(self, name, *files):
        path = self.home / name
        path.mkdir()
        for file in files:
            (path / file).touch()
        return path

    def test_setup_leaves_folders_it_did_not_make(self):
        self.assertIsNone(in_the_way(self.home))
        # A mark left beside the environment says nothing about what now has its name.
        (self.home / 'venv.haru-motion').touch()
        for name in ('venv', MODEL, f'{MODEL}.building'):
            theirs = self.folder(name, 'keep.txt')
            self.assertEqual(in_the_way(self.home), theirs)
            shutil.rmtree(theirs)
        (self.home / 'venv').symlink_to(self.folder('elsewhere', MARK))
        self.assertEqual(in_the_way(self.home), self.home / 'venv')
        (self.home / 'venv').unlink()
        self.folder('venv', MARK, 'pyvenv.cfg')
        self.folder(f'{MODEL}.building', MARK, 'part')
        self.assertIsNone(in_the_way(self.home))

    def test_too_little_space_stops_setup_unless_the_model_is_there(self):
        self.assertIn('setup needs 45 GB', refusal(self.home, free=44))
        self.assertIsNone(refusal(self.home, free=45))
        self.assertIsNone(refusal(self.home / 'not-yet', free=45))
        # What an interrupted setup already downloaded counts.
        with open(self.folder(f'{MODEL}.building', MARK) / 'part', 'wb') as part:
            part.truncate(2 * 10**9)
        self.assertIsNone(refusal(self.home, free=44))
        self.folder(MODEL, 'READY')
        self.assertIsNone(refusal(self.home, free=1))

    def test_setup_script_stops_before_touching_someone_elses_environment(self):
        self.folder('venv', 'keep.txt')
        run = subprocess.run(['/bin/sh', str(SCRIPTS / 'setup.sh')], capture_output=True, text=True, timeout=30,
                             env={'PATH': '/usr/bin:/bin', 'VIDEO_MODELS_HOME': str(self.home)})
        self.assertEqual(run.returncode, 2, run.stderr)
        self.assertIn('was not made by this setup', run.stderr)
        self.assertEqual(sorted(path.name for path in self.home.rglob('*')), ['keep.txt', 'venv'])


class MemoryTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform == 'darwin', 'macOS only')
    def test_a_run_stops_itself_past_the_limit(self):
        grow = ('import sys, time; sys.path.insert(0, sys.argv[1]); import memory; memory.guard(0.2, every=0.01)\n'
                'held = []\n'
                'for _ in range(100):\n'
                '    held.append(bytearray(b"x") * 10_000_000); time.sleep(0.01)\n')
        run = subprocess.run([sys.executable, '-B', '-c', grow, str(SCRIPTS)], capture_output=True, timeout=60)
        self.assertEqual(run.returncode, 2)
        self.assertIn(b'over the 0.2 GB limit', run.stderr)

    def test_a_limit_that_would_switch_the_guard_off_is_refused(self):
        self.assertEqual(memory.limit_gb({'VIDEO_MEMORY_LIMIT_GB': '7.5'}), 7.5)
        for limit in ('nan', 'inf', '0', '-1', 'plenty'):
            with self.assertRaises(ValueError, msg=limit):
                memory.limit_gb({'VIDEO_MEMORY_LIMIT_GB': limit})


class HomeTests(unittest.TestCase):
    def test_model_goes_beside_a_moved_cache(self):
        self.assertEqual(model_home({'HF_HUB_CACHE': '/big/Caches/hub'}), Path('/big/Caches/video-models'))
        self.assertEqual(model_home({'VIDEO_MODELS_HOME': '/m', 'HF_HUB_CACHE': '/big/hub'}), Path('/m'))
        self.assertEqual(model_home({}), Path.home() / '.cache/video-models')


if __name__ == '__main__':
    unittest.main()
