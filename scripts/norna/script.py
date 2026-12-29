"""What is said, when, and which words show. Words appear as they are spoken; *starred* words are gold,
and a +word waits for the one after it, so that no short word stands alone in a pause."""

import functools
import json

import cv2
import numpy as np
import soundfile
from PIL import Image, ImageDraw
from scipy.signal import resample_poly

import picture
from picture import HEIGHT, WIDTH, font

RATE = 48000
VOICES = ('male', 'female')
# Spoken line, its first and last-plus-one word, start frame, and captions: rows, height, size, frame they leave.
# None as the leaving frame means "when the next caption starts"; a caption without a height is only spoken.
SCRIPT = {
    'rain': [
        ('message', 0, 10, 10, [(['You deleted', 'the message.'], 1400, 118, None), (['But you still', 'think about *them.*'], 1400, 118, 120)]),
        ('tonight', 0, 5, 126, [(['So tonight, *ask the cards.*'], 82, 88, 200)]),
        ('three', 0, 2, 238, [(['Your past'], 1500, 132, 275)]),
        ('three', 2, 4, 278, [(['Your present'], 1500, 132, 315)]),
        ('three', 4, 6, 318, [(['Your *future*'], 1500, 132, 374)]),
        ('chapter', 0, 8, 408, []),
        ('light', 0, 10, 505, [(['Maybe it is time', 'to *let the light back in.*'], 1430, 104, 580)]),
        ('rain-end', 0, 6, 592, [(['Norna.'], None, 0, 0), (['What will', 'your cards say?'], 1192, 104, 999)])],
    'friends': [
        ('friend', 0, 9, 10, [(['There is one friend'], 1430, 112, None), (['who knows *everything*', 'about him.'], 1430, 112, 100)]),
        ('together', 0, 8, 104, [(['So sit down together,'], 770, 100, None), (['+and *ask the cards.*'], 770, 100, 200)]),
        ('both', 0, 2, 238, [(['Your past'], 765, 112, 275)]),
        ('both', 2, 4, 278, [(['Your present'], 765, 112, 315)]),
        ('both', 4, 12, 318, [(['And the one', 'you both *want to see*'], 655, 96, 386)]),
        ('star', 0, 5, 389, [(['*The Star!*'], 765, 112, None), (['It means *hope.*'], 765, 112, 440)]),
        ('smiling', 0, 6, 446, [(['And look who', 'is *smiling* now.'], 1430, 112, 520)]),
        ('friends-end', 0, 6, 532, [(['Norna.'], None, 0, 0), (['Who will you', 'draw with?'], 1192, 104, 999)])],
    'person': [
        ('one', 0, 8, 7, [(['Think of', '*one person.*'], 1400, 128, None), (['Don\u2019t say', 'the name.'], 1400, 128, 114)]),
        ('this', 0, 5, 116, [(['This card is', '*your past.*'], 1440, 112, 174)]),
        ('this', 5, 10, 176, [(['This one is', '*right now.*'], 1440, 112, 234)]),
        ('this', 10, 18, 236, [(['And this one, is', '*where it may go.*'], 1440, 112, 318)]),
        ('mind', 0, 5, 326, [(['Did someone', '*come to mind?*'], 1440, 118, 400)]),
        ('ours', 0, 4, 404, [(['These were', 'our cards.'], 1440, 112, 459)]),
        ('ours', 4, 7, 464, [(['Now, *draw yours.*'], 78, 96, 540)]),
        ('person-end', 0, 5, 552, [(['Norna.'], None, 0, 0), (['Tarot,', 'on your phone.'], 1192, 104, 999)])]}


@functools.lru_cache(None)
def spoken(voice, line, first, last):
    """Part of a recorded line, cut in its quietest gaps, and the second each of its words starts."""
    sound, rate = soundfile.read(picture.inputs / 'voice' / voice / f'{line}.wav')
    sound = resample_poly(sound, RATE // rate, 1)
    times = json.loads((picture.inputs / 'voice' / voice / 'words.json').read_text())[line]
    level = np.convolve(np.abs(sound), np.ones(960) / 960, 'same')

    def gap(i):
        if i <= 0 or i >= len(times):
            return 0 if i <= 0 else len(sound)
        a = int(max(times[i - 1][0], times[i - 1][1] - .25) * RATE)
        b = int((times[i][0] + .12) * RATE)
        return a + int(np.argmin(level[a:b])) if b > a + 50 else a

    start, end = gap(first), gap(last)
    part = sound[start:end].copy()
    loud = np.where(np.abs(part) > .02)[0]
    skip = max(0, loud[0] - 700)
    part = part[skip:min(len(part), loud[-1] + 4200)] / np.sqrt((sound[np.abs(sound) > .02] ** 2).mean()) * .13
    part[:240] *= np.linspace(0, 1, 240)
    part[-1200:] *= np.linspace(1, 0, 1200)
    return part, [max(0, t[0] - (start + skip) / RATE) for t in times[first:last]]


def speech(story, voice):
    return [(spoken(voice, line, a, b)[0], start / 30) for line, a, b, start, _ in SCRIPT[story]]


def captions(story, voice):
    """Each caption as (rows of (word, gold, first frame), height, size, first frame, leaving frame)."""
    result = []
    for line, a, b, start, wanted in SCRIPT[story]:
        times, k, gold, group = spoken(voice, line, a, b)[1], 0, False, []
        for rows, height, size, leave in wanted:
            made = []
            for row in rows:
                made.append([])
                for word in row.split():
                    gold = gold or word.startswith('*')
                    made[-1].append((word.strip('*+'), gold, int(start + times[k + word.startswith('+')] * 30) - 1))
                    gold = gold and not word.endswith('*')
                    k += 1
            group.append([made, height, size, made[0][0][2], leave])
        if wanted and k != b - a:
            raise ValueError(f'{story}, {line}: {k} caption words for {b - a} spoken words')
        for this, following in zip(group, group[1:]):
            this[4] = following[3] if this[4] is None else this[4]
        result += [g for g in group if g[1] is not None]
    return result


class Captions:
    def __init__(self, story, voice):
        self.shown = [(first, leave, self.words(rows, height, size))
                      for rows, height, size, first, leave in captions(story, voice)]

    @staticmethod
    def words(rows, height, size):
        ruler, margin, result = ImageDraw.Draw(Image.new('L', (8, 8))), 50, []
        widest = max(ruler.textlength(' '.join(word for word, _, _ in row), font=font('cormorant', size, 700)) for row in rows)
        size = min(size, int(size * 980 / widest))
        face = font('cormorant', size, 700)
        space = ruler.textlength(' ', font=face) * 1.05
        for i, row in enumerate(rows):
            widths = [ruler.textlength(word, font=face) for word, _, _ in row]
            x = (WIDTH - sum(widths) - space * (len(row) - 1)) / 2
            for (word, gold, first), width in zip(row, widths):
                ink = Image.new('L', (int(width) + 2 * margin, int(size * 1.35) + 2 * margin))
                ImageDraw.Draw(ink).text((margin, margin), word, font=face, fill=255)
                ink = np.array(ink).astype(np.float32) / 255
                dark = np.clip(cv2.GaussianBlur(ink, (0, 0), 13) * 1.25 + cv2.GaussianBlur(ink, (0, 0), 3) * .45, 0, .85)
                result.append((int(x) - margin, int(height + i * size * 1.02) - margin,
                               np.float32((112, 200, 246) if gold else (232, 246, 255)), ink[..., None], dark[..., None], first))
                x += width + space
        return result

    def draw(self, frame, f):
        """Add the words of frame f to an 8-bit frame."""
        for first, leave, words in self.shown:
            if not first <= f < leave:
                continue
            for x, y, colour, ink, dark, start in words:
                seen = 1 - (1 - np.clip((f - start + 1) / 5, 0, 1)) ** 2
                if not seen:
                    continue
                y = int(round(y + 14 * (1 - seen)))
                x0, y0, x1, y1 = max(0, x), max(0, y), min(WIDTH, x + ink.shape[1]), min(HEIGHT, y + ink.shape[0])
                part = slice(y0 - y, y1 - y), slice(x0 - x, x1 - x)
                under = frame[y0:y1, x0:x1].astype(np.float32) * (1 - dark[part] * seen)
                frame[y0:y1, x0:x1] = np.clip(under * (1 - ink[part] * seen) + colour * ink[part] * seen, 0, 255)
        return frame
