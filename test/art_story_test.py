"""Start the party: each guest lands on a beat, unhurried, and brings exactly one more player."""

from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import unittest

spec = spec_from_file_location('start_the_party_plan', Path(__file__).resolve().parents[1] / 'scripts' / 'art-story' / 'start-the-party' / 'plan.py')
plan = module_from_spec(spec)
spec.loader.exec_module(plan)


class StartTheParty(unittest.TestCase):
    def test_each_guest_lands_on_a_beat_and_brings_one_more_player(self):
        for guest, land in enumerate(plan.LAND, 1):
            self.assertEqual((land - plan.UPBEAT) % (plan.BAR / 2), 0)
            self.assertEqual((plan.players(land - .01), plan.players(land)), (guest, guest + 1))
        self.assertEqual(plan.players(plan.END), len(plan.PLAYERS))

    def test_no_drag_is_rushed_and_each_landing_is_left_two_seconds(self):
        self.assertGreaterEqual(min(land - touch for touch, land in zip(plan.TOUCH, plan.LAND)), 1.5)
        self.assertGreaterEqual(min(touch - land for land, touch in zip(plan.LAND, plan.TOUCH[1:])), 2)

    def test_the_band_waits_one_bar_for_the_last_guest_and_the_tune_ends_with_the_picture(self):
        waits = [plan.UPBEAT + bar * plan.BAR for bar, (notes, _) in enumerate(plan.bars()) if notes is plan.RUN]
        self.assertEqual(waits, [plan.LAND[-1] - plan.BAR])
        self.assertEqual(plan.UPBEAT + len(plan.bars()) * plan.BAR, plan.END)

    def test_the_second_fiddle_stays_a_third_below_in_the_key(self):
        key = {step % 12 for step in plan.SCALE}
        for notes, _ in plan.bars():
            for note in filter(None, notes):
                self.assertIn(note - plan.third_below(note), (3, 4))
                self.assertIn(plan.third_below(note) % 12, key)


if __name__ == '__main__':
    unittest.main()
