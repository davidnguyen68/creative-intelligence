"""AppBiz maker check: catch caption and export faults before a story is shown."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from check_film import audio_issues, captions, inspect_frames
from film_sources import Timeline


class CaptionTests(unittest.TestCase):
    def test_label_enters_from_outside_frame(self):
        # Palm Reader's Heart line label slides in from the right, then settles.
        film = Timeline((720, 1280), 24, 552)
        film.frames[187]['Heart line'] = (499, 866, 745, 948)
        film.frames[259]['Heart line'] = (458, 866, 704, 948)
        self.assertEqual(captions(film), [(187, 'caption outside frame: Heart line')])

    def test_one_frame_of_overlapping_pills(self):
        # Face Reader, angry, male: the second pill starts growing before the first clears.
        film = Timeline((1080, 1920), 30, 780)
        film.frames[66]['Everyone'] = (153.39, 1313.28, 926.61, 1566.72)
        film.frames[66]['Angry?'] = (244.55, 1367.40, 835.45, 1512.60)
        self.assertEqual(captions(film), [(66, 'caption overlap: Everyone / Angry?')])
        film.frames[67]['Angry?'] = film.frames[66].pop('Angry?')
        self.assertEqual(captions(film), [])

    def test_missing_spoken_line(self):
        film = Timeline((1080, 1920), 30, 705)
        film.frames[35]['message'] = (255, 1424, 821, 1664)
        film.say('message', 10, 94, 'message')
        film.say('tonight', 126, 195, 'tonight')
        self.assertEqual(captions(film), [(126, 'no caption or phone marking: tonight')])

    def test_missing_phone_words_after_caption(self):
        # In angry, “And then, it said this” introduces the reading; it cannot cover the reading itself.
        film = Timeline((1080, 1920), 30, 780)
        film.screen(180, 540)
        film.say('reading', 424, 541, 'remembers')
        film.mark('remembers', 366, 424)
        film.mark('jaw', 326, 360)
        self.assertEqual(captions(film), [(424, 'no caption or phone marking: reading')])
        film.mark('remembers', 424, 540)
        self.assertEqual(captions(film), [])


# Thirty middle-row brightness readings in the check's 90 × 160 picture: Face Reader,
# angry, male, frames 200–201 of the export and the blank at 290 of the earlier draft.
SCAN = bytes([161, 156, 140, 131, 127, 134, 123, 111, 116, 113, 113, 118, 111, 117, 118,
              113, 116, 110, 103, 88, 83, 91, 82, 75, 71, 68, 63, 44, 44, 44])
NEXT = bytes([162, 157, 144, 135, 128, 134, 125, 111, 119, 115, 117, 118, 112, 115, 120,
              110, 113, 106, 103, 89, 83, 92, 85, 78, 73, 71, 67, 46, 44, 44])
BLANK = bytes([236] * 2 + [235] * 25 + [234] * 3)


class ExportTests(unittest.TestCase):
    def test_blank_phone_only_during_app(self):
        self.assertEqual(inspect_frames([BLANK], 30, 290, app=True), [(290, 'blank app screen')])
        self.assertEqual(inspect_frames([BLANK], 30, 290), [])

    def test_frozen_phone_not_a_brief_hold(self):
        self.assertEqual(inspect_frames([SCAN] * 30, 30, 200, app=True), [(200, 'frozen app screen')])
        self.assertEqual(inspect_frames([SCAN] * 29 + [NEXT], 30, 200, app=True), [])

    def test_single_flash_not_a_cut(self):
        self.assertEqual(inspect_frames([SCAN, BLANK, NEXT], 30, 200), [(201, 'one-frame flash')])
        self.assertEqual(inspect_frames([SCAN, NEXT, BLANK], 30, 200), [])

    def test_loudness_and_true_peak(self):
        # FFmpeg EBU R128 measurements of the same export, unmodified, then at -12 and +9 dB gain.
        self.assertEqual(list(audio_issues(-14.3, -1.8)), [])
        self.assertEqual(list(audio_issues(-26.3, -13.8)), ['loudness outside -16 to -12 LUFS'])
        self.assertEqual(list(audio_issues(-5.3, 7.2)), ['loudness outside -16 to -12 LUFS',
                                                       'true peak reaches or exceeds 0 dBTP'])
