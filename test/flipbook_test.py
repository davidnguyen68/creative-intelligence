"""Flipbook: a clip list must keep the accepted timing, and no picture may squash a friend more than 4%."""

from importlib.util import find_spec
from pathlib import Path
import sys
import unittest

FLIPBOOK = Path(__file__).resolve().parents[1] / 'scripts' / 'flipbook'
sys.path.insert(0, str(FLIPBOOK))
import clip


class Flipbook(unittest.TestCase):
    def test_the_sample_keeps_its_timing_and_no_clip_squashes_past_four_percent(self):
        sample = clip.load(FLIPBOOK / 'clips' / 'sample.json')
        self.assertEqual(round(sample.length * 60), 642)
        times = {kind: [e['t'] for e in sample.events if e['type'] == kind] for kind in ('poke', 'shove', 'crash', 'land', 'laugh')}
        self.assertEqual(times, dict(poke=[2.52, 2.88], shove=[4.92], crash=[5.82], land=[6.26], laugh=[9.56]))
        for path in sorted((FLIPBOOK / 'clips').glob('*.json')):
            show = clip.load(path)
            for track in show.tracks.values():
                squash = [abs(track.at(f / 60)[1]['sq']) for f in range(round(show.length * 60)) if track.at(f / 60)]
                self.assertLessEqual(max(squash), .04, f'{path.name}: {track.name}')

    def test_the_turtle_walks_in_from_the_side_and_squashes_no_more_than_its_friends(self):
        show = clip.load(FLIPBOOK / 'clips' / 'haru-and-yuki.json')
        yuki = show.tracks['yuki']
        self.assertIsNone(yuki.at(.8))
        self.assertEqual((yuki.at(.9)[1]['x'], round(yuki.at(2.55)[1]['x'])), (-600, 0))
        self.assertEqual({yuki.at(f / 60)[0] for f in range(54, 636)}, {'wave', 'think', 'gasp', 'stuck', 'sleep'})

    def test_a_clip_names_its_place_and_a_wrong_name_is_refused(self):
        places = {path.stem: clip.load(path).scene for path in (FLIPBOOK / 'clips').glob('*.json')}
        self.assertEqual(places, {'sample': 'board', 'haru-and-kuku': 'board', 'haru-and-yuki': 'board', 'moon-jump': 'moon', 'meadow-nap': 'meadow', 'kitchen-hot-seat': 'kitchen', 'expressions': 'board', 'poses': 'meadow'})
        with self.assertRaisesRegex(ValueError, 'no scene "beach"'):
            clip.Show(dict(length=1, scene='beach', cast=dict(haru=dict(x=665, does=[[0, 'sulk']]))))

    def test_a_clip_can_name_each_new_expression(self):
        show = clip.load(FLIPBOOK / 'clips' / 'expressions.json')
        named = {action for _, action, _, _ in show.tracks['haru'].rows}
        self.assertEqual(named, set('beg cry bliss love yawn furious hug wink doubt refuse love_sit beg_sit cry_sit yawn_sit swoon smug worried hope'.split()))

    def test_a_pose_made_of_whole_parts_is_never_squashed_or_bent(self):
        show = clip.load(FLIPBOOK / 'clips' / 'poses.json')
        haru = show.tracks['haru']
        self.assertEqual({haru.at(f / 60)[0] for f in range(600)}, {'pointing', 'waving', 'running'})
        self.assertEqual({(haru.at(f / 60)[1]['sq'], haru.change(f / 60)) for f in range(600)}, {(0, None)})
        after = clip.Show(dict(length=2, cast=dict(haru=dict(x=665, does=[[0, 'greet'], [1, 'sulk']]))))
        self.assertIsNone(after.tracks['haru'].change(1), 'a whole-part pose must cut to the next drawing')

    @unittest.skipUnless(find_spec('cv2'), 'OpenCV is not installed')
    def test_a_change_bends_no_further_than_keeps_the_picture_whole_and_within_the_limit(self):
        import numpy as np
        from draw import bend, bend_within, box, pieces
        img = np.zeros((200, 200, 4), np.uint8)
        img[60:140, 60:140] = 255
        here = np.array([[60, 60], [140, 60], [140, 140], [60, 140]], float)
        taller = here + [[0, -50], [0, -50], [0, 0], [0, 0]]
        self.assertTrue(np.array_equal(bend_within(img, here, taller, .2, .16, 1)[0], bend(img, here, taller, .2)))
        out, grow = bend_within(img, here, taller, .9, .16, 1)
        self.assertEqual((box(out)[0], pieces(out)), (80, 1))
        self.assertTrue(.12 < grow <= .16 and box(out)[1] <= 80 * 1.16, grow)
        apart = here + [[0, 0], [40, 0], [40, 0], [0, 0]]  # stretched until the thin middle gives way
        img[60:140, 90:110, 3] = 140
        self.assertGreater(pieces(bend(img, here, apart, 1)), 1)
        self.assertEqual(pieces(bend_within(img, here, apart, 1, 9, 1)[0]), 1)

    def test_a_row_sets_what_when_and_how_fast(self):
        show = clip.Show({'length': 4, 'cast': {'haru': {'x': 665, 'does': [[1, 'poke', 2]]}}})
        self.assertIsNone(show.tracks['haru'].at(.9))
        self.assertEqual([e['t'] for e in show.events if e['type'] == 'poke'], [1.29, 1.47])
        with self.assertRaisesRegex(ValueError, 'cannot "fly"'):
            clip.Show({'length': 4, 'cast': {'haru': {'x': 665, 'does': [[0, 'fly']]}}})


if __name__ == '__main__':
    unittest.main()
