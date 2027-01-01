"""Haru motion: the approved art and screen survive the video model, and nothing uploads."""

from pathlib import Path
import socket
import subprocess
import sys
import unittest

try:
    import numpy as np
    from PIL import Image
except ImportError:
    raise unittest.SkipTest('Haru motion tests need NumPy and Pillow')

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts/haru-motion'))
import art
from animate import NO_NETWORK
from home import model_home

CREAM, ORANGE, INK, GREEN = (243, 238, 226), (212, 126, 78), (20, 12, 8), (50, 190, 60)


def drawing(extra=None):
    """A small stand-in character: outlined cream body with an orange ear."""
    rgba = np.zeros((100, 80, 4), np.uint8)
    rgba[10:90, 10:70] = INK + (255,)
    rgba[14:86, 14:66] = CREAM + (255,)
    rgba[14:34, 14:34] = ORANGE + (255,)
    if extra:
        rgba[50:70, 30:50] = extra + (255,)
    return art.trim(rgba)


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

    def test_cut_out_removes_a_shaded_backdrop_and_keeps_the_character(self):
        first, placed, _ = art.start_frame(drawing(), (448, 640), 'green')
        # A soft shadow the model paints onto the backdrop.
        first[600:620, 100:350] = (0, 130, 0)
        layer = art.cut_out(first, 'green')
        self.assertEqual(int(layer[610, 200, 3]), 0)
        solid = placed[..., 3] == 255
        self.assertTrue((layer[solid, 3] == 255).all())
        np.testing.assert_array_equal(layer[solid, :3], placed[solid, :3])


class ScreenTests(unittest.TestCase):
    def test_screen_is_untouched_away_from_the_character(self):
        screen = np.random.default_rng(1).integers(0, 256, (900, 600, 3), dtype=np.uint8)
        _, placed, box = art.start_frame(drawing(), (448, 640), 'green')
        out = art.over(screen, placed, box, (100, 200, box[3] / 2))
        changed = (out != screen).any(-1)
        ys, xs = np.nonzero(changed)
        self.assertGreater(changed.sum(), 1000)
        # The resize filter feathers the outline by a few pixels, never further.
        self.assertGreaterEqual(xs.min(), 100 - 4)
        self.assertGreaterEqual(ys.min(), 200 - 4)
        self.assertLessEqual(xs.max(), 100 + box[2] // 2 + 4)
        self.assertLessEqual(ys.max(), 200 + box[3] // 2 + 4)


class FidelityTests(unittest.TestCase):
    def setUp(self):
        self.placed = art.start_frame(drawing(), (448, 640), 'green')[1]

    def faults(self, later):
        report = art.measure([self.placed, later], self.placed)
        return [flag['fault'] for flag in report['flags']]

    def test_the_drawing_itself_passes(self):
        self.assertEqual(self.faults(self.placed.copy()), [])

    def test_new_colour(self):
        later = self.placed.copy()
        later[later[..., 0] == CREAM[0], :3] = (90, 120, 200)
        self.assertEqual(self.faults(later), ['colours the drawing does not have'])

    def test_swelling_and_leaving_the_frame(self):
        later = self.placed.copy()
        later[:, 40:400] = CREAM + (255,)
        self.assertEqual(self.faults(later), ['shape grows or shrinks', 'pose differs from the drawing',
                                              'character leaves the frame'])

    def test_a_figure_that_stands_up_is_a_new_pose_but_a_move_is_not(self):
        self.assertEqual(self.faults(np.roll(self.placed, -30, axis=0)), [])
        # Narrower and taller at nearly the same area, so only the outline gives it away.
        ys, xs = np.nonzero(self.placed[..., 3])
        figure = Image.fromarray(self.placed[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
        tall = figure.resize((round(figure.width * 0.75), round(figure.height * 1.2)))
        later = Image.new('RGBA', (448, 640))
        later.paste(tall, ((448 - tall.width) // 2, (640 - tall.height) // 2))
        self.assertEqual(self.faults(np.asarray(later).copy()), ['pose differs from the drawing'])

    def test_colour_shift_of_the_model_is_taken_back_out(self):
        seen = self.placed.copy()
        seen[..., :3] = (seen[..., :3] * 0.93 + 4).round().astype(np.uint8)
        fixed = art.apply_fit(seen, art.colour_fit(seen, self.placed))
        solid = self.placed[..., 3] == 255
        error = np.abs(fixed[solid, :3].astype(int) - self.placed[solid, :3]).mean()
        self.assertLess(error, 1.5)


class PrivacyTests(unittest.TestCase):
    @unittest.skipUnless(Path('/usr/bin/sandbox-exec').exists(), 'macOS only')
    def test_generation_sandbox_refuses_connections(self):
        with socket.socket() as server:
            server.bind(('127.0.0.1', 0))
            server.listen(2)
            connect = [sys.executable, '-c',
                       f'import socket; socket.create_connection(("127.0.0.1", {server.getsockname()[1]}), 2)']
            self.assertEqual(subprocess.run(connect, capture_output=True).returncode, 0)
            sealed = subprocess.run(['/usr/bin/sandbox-exec', '-p', NO_NETWORK, *connect], capture_output=True)
            self.assertNotEqual(sealed.returncode, 0)
            self.assertIn(b'PermissionError', sealed.stderr)


class MemoryTests(unittest.TestCase):
    @unittest.skipUnless(sys.platform == 'darwin', 'macOS only')
    def test_a_run_stops_itself_past_the_limit(self):
        grow = ('import sys, time; sys.path.insert(0, sys.argv[1]); import memory; memory.guard(0.2, every=0.01)\n'
                'held = []\n'
                'for _ in range(100):\n'
                '    held.append(bytearray(b"x") * 10_000_000); time.sleep(0.01)\n')
        scripts = str(Path(__file__).resolve().parents[1] / 'scripts/haru-motion')
        run = subprocess.run([sys.executable, '-B', '-c', grow, scripts], capture_output=True, timeout=60)
        self.assertEqual(run.returncode, 3)
        self.assertIn(b'over the 0.2 GB limit', run.stderr)


class HomeTests(unittest.TestCase):
    def test_model_goes_beside_a_moved_cache(self):
        self.assertEqual(model_home({'HF_HUB_CACHE': '/big/Caches/hub'}), Path('/big/Caches/video-models'))
        self.assertEqual(model_home({'VIDEO_MODELS_HOME': '/m', 'HF_HUB_CACHE': '/big/hub'}), Path('/m'))
        self.assertEqual(model_home({}), Path.home() / '.cache/video-models')


if __name__ == '__main__':
    unittest.main()
