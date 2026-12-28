"""Draw the letter as pen strokes: every character is a path of a pen, never drawn the same way twice."""

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d

# Pen paths as "x,y" points: x-height is 1, the baseline 0. "|" after a point is a sharp turn
# and "/" lifts the pen.
GLYPHS = {
    'a': ['.70,.86 .48,1 .16,.78 .05,.38 .2,.03 .45,.16 .66,.6 .74,.93| .68,.45 .76,.04 .98,.14',
          '.72,.8 .42,.98 .1,.6 .1,.15 .34,.0 .6,.38 .72,.9| .7,.3 .82,.0 1.02,.2'],
    'b': ['.12,.5 .36,1.5 .36,2.1 .2,1.9 .14,1 .12,.1| .2,.65 .5,.95 .7,.62 .58,.12 .3,-.02 .13,.14',
          '.2,2.05 .14,1 .12,.06| .22,.7 .52,.92 .7,.55 .52,.05 .14,.06'],
    'c': ['.7,.82 .48,1 .16,.74 .06,.34 .24,.02 .5,.03 .78,.22',
          '.66,.76 .56,.98 .2,.85 .05,.4 .2,.0 .48,.0 .74,.16'],
    'd': ['.68,.84 .44,.98 .12,.72 .06,.3 .24,.0 .5,.2 .72,.85 .86,2.05| .74,.9 .7,.2 .82,.0 1.0,.14',
          '.7,.72 .4,.95 .08,.5 .16,.02 .44,.08 .68,.6 .82,1.95| .72,.5 .74,.02 .98,.12'],
    'e': ['.06,.42 .4,.5 .62,.78 .46,1 .2,.84 .08,.4 .26,.02 .52,.03 .82,.26',
          '.04,.36 .36,.46 .56,.74 .4,.96 .16,.72 .1,.26 .3,.0 .56,.06 .8,.24',
          '.1,.5 .44,.52 .6,.8 .42,.98 .14,.7 .08,.26 .3,-.02 .6,.08 .78,.2'],
    'f': ['.72,1.85 .54,2.08 .36,1.8 .26,.9 .18,-.1 .06,-.75/ .02,.92 .3,.96 .62,1.02',
          '.7,1.95 .48,2.05 .32,1.6 .24,.6 .22,.0/ .0,.94 .56,1.04'],
    'g': ['.7,.84 .44,.98 .1,.66 .1,.2 .32,.02 .56,.3 .74,.92| .68,.1 .56,-.65 .3,-.9 .08,-.68 .4,-.3 .98,.12',
          '.7,.78 .4,.98 .08,.55 .2,.05 .48,.16 .72,.88| .64,-.1 .46,-.82 .14,-.8 .1,-.6'],
    'h': ['.14,.6 .4,1.6 .38,2.12 .24,1.9 .16,1 .1,.0| .22,.6 .46,.95 .64,.78 .6,.3 .68,.02 .92,.16',
          '.24,2.05 .16,1 .1,.0| .24,.62 .5,.94 .62,.7 .58,.02'],
    'i': ['.1,.5 .26,.94| .2,.4 .28,.02 .5,.16/ .34,1.44 .37,1.47',
          '.22,.92 .18,.3 .26,.0 .44,.12/ .3,1.5 .4,1.44'],
    'j': ['.26,.94 .2,.1 .08,-.7 -.14,-.84 -.24,-.62/ .34,1.42 .37,1.45'],
    'k': ['.24,2.05 .15,1 .1,.0/ .62,.92 .36,.62 .16,.46| .38,.36 .5,.06 .78,.1',
          '.3,2.1 .16,1 .1,.0| .2,.5 .52,.95 .56,.7 .24,.5| .44,.2 .6,.0 .82,.16'],
    'l': ['.06,.4 .36,1.5 .38,2.08 .24,1.95 .16,1 .18,.12 .32,.0 .5,.16',
          '.28,2.06 .18,1 .16,.1 .3,.0 .44,.1'],
    'm': ['.08,.92 .12,.5 .08,.0| .2,.62 .38,.94 .48,.7 .42,.02| .54,.62 .74,.94 .84,.7 .8,.2 .9,.0 1.1,.14',
          '.04,.8 .14,.92 .1,.02| .24,.68 .42,.9 .48,.6 .44,.0| .6,.68 .78,.88 .84,.56 .84,.04 1.06,.1'],
    'n': ['.08,.92 .12,.5 .08,.0| .22,.62 .44,.95 .58,.72 .54,.2 .64,.0 .86,.14',
          '.02,.78 .13,.92 .1,.02| .26,.66 .48,.9 .56,.58 .56,.04 .8,.1'],
    'o': ['.46,.98 .16,.8 .06,.36 .24,.01 .52,.12 .66,.55 .5,.94 .36,.92 .56,.8 .86,.86',
          '.5,.94 .18,.86 .06,.4 .26,.0 .56,.2 .62,.68 .44,.98'],
    'p': ['.1,.92 .1,.2 .02,-.85| .1,.4 .28,.86 .54,.94 .68,.56 .5,.08 .24,.02 .12,.2',
          '.12,.96 .08,.0 .04,-.8| .12,.5 .4,.96 .66,.7 .56,.12 .22,.04'],
    'r': ['.06,.86 .14,.9 .1,.0| .18,.56 .38,.9 .62,.88',
          '.08,.5 .16,1 .24,.84 .46,.84| .4,.4 .48,.02 .7,.14',
          '.12,.94 .1,.02| .2,.64 .56,.92'],
    's': ['.58,.86 .38,1 .18,.8 .34,.54 .5,.26 .34,.0 .08,.08',
          '.06,.2 .36,.96| .4,.6 .52,.26 .34,.0 .1,.1/',
          '.56,.9 .3,.96 .2,.7 .46,.42 .42,.06 .06,.02'],
    't': ['.3,1.7 .2,.8 .18,.16 .34,.0 .56,.14/ -.02,1.12 .3,1.16 .62,1.24',
          '.28,1.6 .18,.6 .2,.06 .42,.04/ .0,1.06 .54,1.14'],
    'u': ['.08,.92 .08,.3 .22,.0 .46,.2 .62,.9| .58,.3 .7,.0 .92,.16',
          '.1,.94 .04,.36 .2,.0 .44,.14 .6,.88| .6,.1 .82,.06'],
    'v': ['.06,.9 .18,.4 .28,.0| .46,.5 .62,.98 .8,.92',
          '.04,.92 .26,.02| .58,.94'],
    'w': ['.06,.92 .12,.2 .24,.0 .42,.4 .5,.8| .5,.2 .66,.0 .84,.4 .9,.94 1.08,.88',
          '.04,.9 .2,.02| .46,.78| .58,.02| .9,.94'],
    'x': ['.06,.88 .3,.5 .58,.02/ .6,.92 .3,.44 .0,.02'],
    'y': ['.08,.92 .1,.4 .26,.12 .46,.3 .64,.92| .54,.1 .38,-.65 .14,-.86 -.02,-.66 .3,-.28 .86,.12',
          '.08,.92 .14,.36 .34,.2 .6,.9| .4,-.2 .16,-.82 -.06,-.78'],
    'z': ['.08,.88 .6,.92| .06,.04| .66,.08'],
    'q': ['.7,.84 .44,.98 .1,.66 .1,.2 .32,.02 .56,.3 .72,.9| .64,.0 .62,-.8 .82,-.5'],
    'A': ['.0,.0 .4,1.2 .62,1.98| .7,1 .86,.0/ .14,.7 .5,.76 .9,.8'],
    'B': ['.2,1.92 .14,1 .1,.02/ .0,1.76 .4,2.05 .82,1.75 .62,1.2 .24,1.06| .74,1.0 .92,.5 .62,.04 .06,.06'],
    'C': ['1.02,1.6 .84,1.98 .42,1.7 .1,.95 .2,.2 .58,-.02 1.02,.32'],
    'D': ['.26,1.9 .18,1 .14,.04/ .0,1.82 .5,1.98 1.0,1.5 1.02,.7 .64,.1 .08,.02'],
    'H': ['.16,1.95 .14,1 .06,.0/ .98,2 .9,1 .88,.0/ .08,.98 .5,1.02 .94,1.08'],
    'I': ['.3,1.94 .22,1 .2,.0/ .04,1.9 .56,1.98/ -.04,.0 .46,.06'],
    'J': ['.3,1.85 .9,1.98/ .66,1.92 .6,.8 .46,.08 .2,-.04 .02,.24'],
    'W': ['.02,1.94 .2,.9 .36,.02| .52,.8 .68,1.6| .8,.7 .94,.0| 1.14,1 1.36,2.0'],
    'L': ['.2,1.95 .12,1 .08,.1| .4,.02 .86,.12'],
    'M': ['.0,.0 .14,1 .24,1.92| .42,1.1 .58,.5| .84,1.2 1.06,1.94| 1.1,1 1.16,.0'],
    'N': ['.04,.0 .12,1 .16,1.9| .5,1 .84,.04| .92,1 1.04,2.02'],
    'O': ['.62,1.96 .2,1.6 .06,.8 .34,.02 .8,.2 1.04,1 .84,1.8 .5,1.94'],
    'P': ['.22,1.9 .16,1 .1,.0/ .02,1.7 .46,2.02 .9,1.7 .72,1.12 .2,.96'],
    'S': ['.86,1.7 .62,2 .28,1.7 .42,1.2 .74,.7 .6,.12 .22,-.02 .02,.3'],
    'T': ['.5,1.9 .46,1 .4,.0/ -.04,1.8 .5,1.9 1.06,2.0'],
    'R': ['.22,1.9 .16,1 .1,.0/ .02,1.7 .46,2.02 .86,1.7 .66,1.14 .2,.98| .5,.5 .92,.0'],
    'Y': ['.0,1.9 .3,1.1| .8,1.96/ .32,1.1 .26,.0'],
    '0': ['.5,1.7 .12,1.4 .06,.5 .36,.0 .68,.5 .66,1.3 .42,1.7'],
    '1': ['.06,1.4 .34,1.76| .28,.0'],
    '2': ['.06,1.4 .34,1.74 .62,1.4 .4,.7 .02,.04| .4,.1 .72,.06'],
    '3': ['.08,1.56 .42,1.74 .6,1.36 .28,.98| .64,.8 .6,.2 .28,-.02 .0,.2'],
    '4': ['.44,1.74 .24,1.1 .04,.62| .4,.66 .76,.7/ .56,1.1 .5,.0'],
    '7': ['.04,1.62 .68,1.7| .4,.8 .2,.0'],
    '.': ['.05,.03 .13,.08 .15,.0 .07,.0 .1,.05'],
    ',': ['.14,.08 .12,-.1 .0,-.34'],
    '!': ['.3,1.95 .2,1.1 .16,.5/ .12,.04 .15,.05'],
    "'": ['.14,2.0 .06,1.7'],
    '-': ['.05,.55 .5,.6'],
}
NO_JOIN_AFTER = set("ABCDHIJLMNOPSTRWY0123456789.,!'-bgjpqsfxzv")
NO_JOIN_BEFORE = set("ABCDHIJLMNOPSTRWY0123456789.,!'-fxzkptc")
TEXT = [
    ('address', 'The Old Mill,'),
    ('address', '14 Orchard Lane'),
    ('address', '3rd May'),
    ('gap', 0.55),
    ('greeting', 'Dear Nora,'),
    ('gap', 0.15),
    ('paragraph', 'Thank you for the lemon cake and for the long walk by the river. I have thought about '
                  'both all week.'),
    ('paragraph', 'The garden is finally in bloom. The roses your grandfather planted have reached the '
                  'kitchen window, and in the morning the whole room smells of them. He would have '
                  'pretended not to notice, of course.'),
    ('paragraph', 'Dad fixed the old radio on Sunday. Now he sings along all day and gets every word '
                  'wrong. Please come and save me!'),
    ('paragraph', 'I am putting the cake recipe in with this letter, in my own writing, so that you will '
                  'always have it. Do not lose it!'),
    ('paragraph', 'Bring the children in July. The blue room is ready.'),
    ('gap', 0.3),
    ('closing', 'With all my love,'),
    ('name', 'Aunt Clara'),
]
PAGE_W, PAGE_H = 2480, 3508
LINE, X_HEIGHT, PEN = 136, 40.5, 6.2
LEFT, RIGHT, TOP = 250, PAGE_W - 190, 330


def parse(path):
    strokes = []
    for stroke in path.split('/'):
        if not stroke.strip():
            continue
        parts = [[]]
        for token in stroke.split():
            x, y = map(float, token.rstrip('|').split(','))
            parts[-1].append((x, y))
            if token.endswith('|'):
                parts.append([(x, y)])
        strokes.append([np.array(p) for p in parts if len(p) > 1])
    return strokes


def reach(char):
    return max(part[:, 0].max() for stroke in parse(GLYPHS[char][0]) for part in stroke)


def spline(points, n=14):
    """Centripetal Catmull-Rom curve, which does not loop between close points."""
    if len(points) == 2:
        t = np.linspace(0, 1, n)[:, None]
        return points[0] * (1 - t) + points[1] * t
    steps = np.maximum(np.linalg.norm(np.diff(points, axis=0), axis=1), 1e-3) ** 0.5
    d = np.r_[0, np.cumsum(steps)]
    points = np.vstack([2 * points[0] - points[1], points, 2 * points[-1] - points[-2]])
    knots, curve = np.r_[-d[1], d, 2 * d[-1] - d[-2]], []
    for i in range(1, len(points) - 2):
        t = np.linspace(knots[i], knots[i + 1], n, endpoint=i == len(points) - 3)[:, None]
        a, b, c, e = knots[i - 1:i + 3]
        p0, p1, p2, p3 = points[i - 1:i + 3]
        a1 = (b - t) / (b - a) * p0 + (t - a) / (b - a) * p1
        a2 = (c - t) / (c - b) * p1 + (t - b) / (c - b) * p2
        a3 = (e - t) / (e - c) * p2 + (t - c) / (e - c) * p3
        b1 = (c - t) / (c - a) * a1 + (t - a) / (c - a) * a2
        b2 = (e - t) / (e - b) * a2 + (t - b) / (e - b) * a3
        curve.append((c - t) / (c - b) * b1 + (t - b) / (c - b) * b2)
    return np.vstack(curve)


class Writer:
    def __init__(self, seed):
        self.random, self.strokes, self.last = np.random.default_rng(seed), [], {}

    def glyph(self, char):
        """One of the character's forms, rarely the last one used, bent a little."""
        r, forms = self.random, GLYPHS[char]
        fresh = [i for i in range(len(forms)) if i != self.last.get(char) or r.random() < 0.35]
        pick = self.last[char] = int(r.choice(fresh or range(len(forms))))
        bend = np.array([[1 + r.normal(0, 0.07), r.normal(0, 0.03)],
                         [r.normal(0, 0.025), 1 + r.normal(0, 0.055)]])
        strokes = []
        for stroke in parse(forms[pick]):
            parts = []
            for part in stroke:
                part = part @ bend.T + r.normal(0, 0.026, part.shape)
                if parts:
                    part[0] = parts[-1][-1]
                parts.append(part)
            strokes.append(parts)
        return strokes

    def write(self, text, x, y, height):
        """Write one line from the baseline start x, y."""
        r, start = self.random, x
        drift, base = r.normal(0, 0.004) + 0.004, 0
        for word in text.split(' '):
            base = 0.75 * base + r.normal(0, 0.05)
            word_slant, word_size = 0.24 + r.normal(0, 0.03), 1 + r.normal(0, 0.04)
            squeeze, last = r.uniform(0.86, 0.98), None
            for char in word:
                shape = self.glyph(char)
                lift = base + r.normal(0, 0.03)
                size = height * word_size * (1 + r.normal(0, 0.03))
                slant = word_slant + r.normal(0, 0.02)
                shape = [[np.c_[x + (p[:, 0] * squeeze + p[:, 1] * slant) * size,
                                y - (x - start) * drift - (p[:, 1] + lift) * size]
                          for p in stroke] for stroke in shape]
                join = (last is not None and last[1] not in NO_JOIN_AFTER and char not in NO_JOIN_BEFORE
                        and r.random() < 0.8)
                if join:
                    self.join(last, shape)
                else:
                    self.strokes.extend(shape)
                last = shape[0][-1][-1], char, len(shape) - 1
                x += (reach(char) * squeeze + r.normal(0.10, 0.03) + (0 if join else 0.07)) * size
            x += height * max(r.normal(0.72, 0.08), 0.6)

    def join(self, last, shape):
        """Carry the pen on from the last letter, whose dots and bars come after its main stroke."""
        a, b, later = last[0], shape[0][0][0], last[2]
        middle = np.array([a[0] + (b[0] - a[0]) * 0.5, max(a[1], b[1]) - abs(a[1] - b[1]) * 0.35])
        stroke = self.strokes[-1 - later]
        stroke.append(np.array([a, middle, b]) if b[0] > a[0] else np.array([a, b]))
        stroke.extend(shape[0])
        if later:
            self.strokes.append(self.strokes.pop(-1 - later))
        self.strokes.extend(shape[1:])


def ink(strokes, seed, fine=2):
    """Ink on the page from 0 to 1, with tremor, pressure and thin spots along each stroke."""
    r = np.random.default_rng(seed)
    w, h = PAGE_W * fine, PAGE_H * fine
    page = np.zeros((h, w), np.float32)
    for stroke in strokes:
        curves = [spline(part) for part in stroke]
        path = np.vstack([curves[0]] + [c[1:] for c in curves[1:]])
        length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        length[-1] = max(length[-1], 1)
        n = max(int(length[-1] * fine / 1.2), 3)
        at, keep = np.linspace(0, length[-1], n), np.r_[True, np.diff(length) > 1e-6]
        path = np.c_[[gaussian_filter1d(np.interp(at, length[keep], path[keep, i]), 2, mode='nearest')
                      for i in (0, 1)]].T
        path = path + np.c_[gaussian_filter1d(r.normal(0, 1, n), 14),
                            gaussian_filter1d(r.normal(0, 1, n), 14)] * PEN * 0.35
        speed = np.gradient(path, axis=0)
        down = np.clip(speed[:, 1] / (np.linalg.norm(speed, axis=1) + 1e-6), -1, 1)
        press = 0.86 + 0.2 * gaussian_filter1d(down, 6) + gaussian_filter1d(r.normal(0, 1, n), 25) * 0.55
        end = np.minimum(np.arange(n), np.arange(n)[::-1]) / fine
        dot = length[-1] <= PEN * 2
        press *= np.clip((1.05 if dot else 0.62) + end / (PEN * 2.2), 0, 1.15)
        flow = 0.86 + gaussian_filter1d(r.normal(0, 1, n), 10) * 0.75 + 0.1 * down
        flow = np.clip(flow, 0.9 if dot else 0.35, 1)
        for (a, b), width, dark in zip(path * fine, press * PEN * fine, flow):
            radius = max(width / 2, 0.6)
            x0, y0, k = int(a - radius - 2), int(b - radius - 2), int(2 * radius + 5)
            if x0 < 0 or y0 < 0 or x0 + k >= w or y0 + k >= h:
                continue
            yy, xx = np.mgrid[0:k, 0:k]
            tip = np.clip(radius + 0.5 - np.hypot(xx + x0 - a, yy + y0 - b), 0, 1) * dark
            spot = page[y0:y0 + k, x0:x0 + k]
            np.maximum(spot, tip, out=spot)
    page = cv2.resize(page, (PAGE_W, PAGE_H), interpolation=cv2.INTER_AREA)
    grain = gaussian_filter(r.normal(0, 1, page.shape).astype(np.float32), 0.9)
    return np.clip(page * (1 - 0.16 * np.clip(grain / grain.std(), 0, 3)), 0, 1)


def draw_letter(seed=7):
    """The whole page in blue pen on slightly uneven paper, as an 8-bit BGR picture."""
    writer, y = Writer(seed), TOP
    r = writer.random

    def width(text):
        return sum(X_HEIGHT * 0.72 if c == ' ' else (reach(c) * 0.92 + 0.13) * X_HEIGHT for c in text)

    for kind, text in TEXT:
        if kind == 'gap':
            y += LINE * text
        elif kind == 'address':
            writer.write(text, 1560 + r.normal(0, 14), y, X_HEIGHT)
            y += LINE * 0.92
        elif kind == 'closing':
            writer.write(text, 1330, y, X_HEIGHT)
            y += LINE * 1.25
        elif kind == 'name':
            writer.write(text, 1460, y, X_HEIGHT * 1.2)
        else:
            words = text.split(' ')
            x = LEFT + (150 if kind == 'paragraph' else 0) + r.normal(0, 12)
            while words:
                line = []
                while words and width(' '.join(line + [words[0]])) < RIGHT - x + r.normal(0, 25):
                    line.append(words.pop(0))
                writer.write(' '.join(line), x, y, X_HEIGHT)
                y += LINE + r.normal(0, 4)
                x = LEFT + r.normal(0, 13) + (y - TOP) * 0.006
    page = gaussian_filter(ink(writer.strokes, seed + 1), 0.6)[..., None]
    r = np.random.default_rng(5)
    uneven = sum(cv2.resize(r.normal(0, 1, (PAGE_H // s + 2, PAGE_W // s + 2)).astype(np.float32),
                            (PAGE_W, PAGE_H), interpolation=cv2.INTER_CUBIC) * a
                 for s, a in ((2, 0.006), (8, 0.004), (60, 0.004), (500, 0.008)))
    paper = np.array([0.90, 0.885, 0.845], np.float32) * (1 + uneven[..., None])
    blue = np.array([0.055, 0.075, 0.27], np.float32)
    return (np.clip(paper * (1 - page) + blue * page, 0, 1)[..., ::-1] * 255).astype(np.uint8)
