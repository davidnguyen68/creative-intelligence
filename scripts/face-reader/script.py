"""What is said, when, and which words show. Words appear as they are spoken, on the app's black or white pill."""

import functools
import json

import numpy as np
import soundfile
from PIL import Image, ImageDraw
from scipy.signal import resample_poly

from picture import HEIGHT, INK, LILAC, PAPER, WIDTH, font, inputs_file, over, spring

RATE = 48000
VOICES = {'photo': ('friends',), 'angry': ('male', 'female'), 'guess': ('male', 'female')}
# Spoken line, start frame, and captions: rows, height, frame it leaves, and the side it leans to.
# *Starred* words are lilac. None as the leaving frame means "when the next caption of the line starts".
# A line without captions, or the rest of a line after them, is read from the phone, where its words are marked instead.
SCRIPT = {
    'photo': [
        ('why', 6, [(['Why are you', 'taking my photo?'], 290, 60, -1)]),
        ('shh', 64, [(['Shh! It is going to', '*read your face.*'], 290, 120, 1)]),
        ('calm', 184, [(['Your eyes are *calm.*'], 1350, None, 1), (['Your brows are *gentle.*'], 1350, 260, 1)]),
        ('assume', 268, []),
        ('deeply', 388, []),
        ('who', 484, [(['Okay.'], 270, None, -1), (['Who told it that?'], 270, 540, -1)]),
        ('yours', 544, [(['*Your face did!*'], 270, 590, 1)]),
        ('end-photo', 598, [])],
    'angry': [
        ('same', 4, [(['Everyone asks him', 'the same thing.'], 1440, None, 0), (['*Are you angry?*'], 1440, 100, 0)]),
        ('just', 104, [(['No.'], 1400, None, 0), (['That is just *his face.*'], 1400, 174, 0)]),
        ('look', 176, [(['So we let Face Reader', '*take a look.*'], 1590, 240, 0)]),
        ('level', 244, [(['*Level* brows.'], 1350, None, 0), (['*Soft* eyes.'], 1350, None, 0), (['A *defined* jaw.'], 1040, 360, 0)]),
        ('remembers', 366, [(['And then,', '*it said this.*'], 1440, None, 0)]),
        ('birthday', 546, [(['So no,', 'he is not angry.'], 1420, None, 0), (['He is *planning*', '*your birthday.*'], 1420, 660, 0)]),
        ('end', 672, [])],
    'guess': [
        ('first', 5, [(['This app is about to', '*read her face.*'], 1530, None, 0), (['But *you go first.*'], 1470, 113, 0)]),
        ('options', 116, []),
        ('answer', 256, [(['Got your answer?'], 1350, 300, 0)]),
        ('her', 344, [(['Her *eyes.*'], 1380, None, 0), (['Her *brows.*'], 1380, None, 0), (['Her *smile.*'], 1380, 440, 0)]),
        ('warm', 446, []),
        ('right', 566, [(['Did you get it *right?*'], 1350, 620, 0)]),
        ('own', 624, [(['Now, try *your own face.*'], 1500, 680, 0)]),
        ('end', 690, [])]}

READ_ON = ('remembers',)  # starts as a caption and goes on as marked words on the phone


@functools.lru_cache(None)
def spoken(voice, line):
    """A recorded line at one level, and the second each of its words starts and ends."""
    sound, rate = soundfile.read(inputs_file(f'voice/{voice}/{line}.wav'))
    sound = resample_poly(sound, RATE // rate, 1)
    sound = sound / np.sqrt((sound[np.abs(sound) > .02] ** 2).mean()) * .13
    sound[:240] *= np.linspace(0, 1, 240)
    sound[-1200:] *= np.linspace(1, 0, 1200)
    return sound, json.loads(inputs_file(f'voice/{voice}/words.json').read_text())[line]


def starts(story, voice, line):
    """The film frame at which each word of a line starts."""
    at = next(start for name, start, _ in SCRIPT[story] if name == line)
    return [int(at + word[0] * 30) for word in spoken(voice, line)[1]]


def speech(story, voice):
    return [(spoken(voice, line)[0], at / 30) for line, at, _ in SCRIPT[story]]


def groups(story, voice):
    for line, _, wanted in SCRIPT[story]:
        times, k, group = starts(story, voice, line) if wanted else [], 0, []
        for rows, height, leave, side in wanted:
            count = sum(len(row.split()) for row in rows)
            group.append([rows, height, leave, side, times[k:k + count]])
            k += count
        if wanted and k != len(times) and line not in READ_ON:
            raise ValueError(f'{story}, {line}: {k} caption words for {len(times)} spoken words')
        for this, following in zip(group, group[1:]):
            this[2] = following[4][0] - 1 if this[2] is None else this[2]
        if group and group[-1][2] is None:
            group[-1][2] = times[k] - 1
        for rows, height, leave, side, times in group:
            yield line, rows, height, leave, side, times


class Captions:
    def __init__(self, story, voice):
        self.shown = [(self.pill(rows, height, side, times), times[0] - 2, leave, side, height)
                      for _, rows, height, leave, side, times in groups(story, voice)]

    @staticmethod
    def layout(rows, side, size=76):
        ruler = ImageDraw.Draw(Image.new('L', (8, 8)))
        bare = [[word.strip('*') for word in row.split()] for row in rows]
        widest = max(ruler.textlength(' '.join(row), font=font(size, 700)) for row in bare)
        size = min(size, int(size * 860 / widest))
        face, step = font(size, 700), size * 1.22
        widest = max(ruler.textlength(' '.join(row), font=face) for row in bare)
        w, h = widest / 2 + 54, len(rows) * step / 2 + 34
        middle = WIDTH / 2 + side * min(70, WIDTH / 2 - w - 40)
        return bare, face, step, middle, w, h

    @staticmethod
    def pill(rows, height, side, times, size=76):
        """The pill, and each word with its first frame, on layers the size of the film."""
        bare, face, step, middle, w, h = Captions.layout(rows, side, size)
        ruler = ImageDraw.Draw(Image.new('L', (8, 8)))
        space = ruler.textlength(' ', font=face)
        ink, back = (INK, PAPER) if side < 0 else (PAPER, INK)
        base = Image.new('RGBA', (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(base)
        draw.rounded_rectangle((middle - w, height - h, middle + w, height + h), min(h, 62), fill=(*back, 246))
        if side:  # two speakers: a small tail shows who talks
            x = middle + side * (w - 70)
            draw.polygon([(x - 26, height + h - 4), (x + 26, height + h - 4), (x + side * 30, height + h + 34)], fill=(*back, 246))
        words, accent, k = [], False, 0
        for i, row in enumerate(rows):
            x = middle - ruler.textlength(' '.join(bare[i]), font=face) / 2
            for raw, word in zip(row.split(), bare[i]):
                accent = accent or raw.startswith('*')
                layer = Image.new('RGBA', (WIDTH, HEIGHT))
                y = height - (len(rows) - 1) * step / 2 + i * step
                ImageDraw.Draw(layer).text((x, y), word, font=face, fill=(*(LILAC if accent else ink), 255), anchor='lm')
                words.append((layer, times[k]))
                accent = accent and not raw.endswith('*')
                x += ruler.textlength(word, font=face) + space
                k += 1
        return base, words

    def draw(self, frame, f):
        """Add the words of frame f."""
        for (base, words), first, leave, side, height in self.shown:
            if first <= f < leave:
                grown = spring((f - first + 1) / 7)
                whole = base.copy()
                for layer, start in words:
                    seen = np.clip((f - start + 1) / 3, 0, 1)
                    if seen > 0:
                        layer = layer.copy()
                        layer.putalpha(layer.getchannel('A').point(lambda a: int(a * seen)))
                        whole.alpha_composite(layer)
                frame = over(frame, whole, (f - first + 1) / 3, .8 + .2 * grown, (WIDTH / 2 + side * 300, height))
        return frame
