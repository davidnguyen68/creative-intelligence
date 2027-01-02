"""Start the party: one fiddler alone, and every guest you drag in adds a player to the tune.

The screen is the game's own, rebuilt: a still camera and seven slow drags, each landing on a
beat of the jig in score.py. The growing tune and the floating notes are this film's way of
telling it; they are not a feature of the game.

  render.py INPUTS film.mp4                        the film with its sound
  render.py INPUTS sheet.jpg --sheet 0 2.5 9       small pictures of those seconds on one sheet
  render.py INPUTS frame.png --frame 12.0          one picture, full size
"""

import argparse
import glob
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

import score
from plan import AUTHOR, BAR, BOOK, END, FIN, HOOK, LAND, LENGTH, LIVE, MISSING, PAYOFF, PLAYERS, TASK, TIP, TOUCH, UPBEAT

W, H, FPS = 1080, 1920, 30
CREAM, INK, YEL = (253, 248, 234), (38, 34, 30), (250, 214, 62)
TRAY, MUTE, ORANGE, GREY = (221, 216, 202), (226, 219, 206), (206, 92, 20), (96, 88, 78)

TARGET = -14.0  # LUFS, as the other films

BW0, BH0 = 900, 1200  # the board as cut from the game
PW = 800
PS = PW / BW0
PH = round(BH0 * PS)
PX, PY, FR = (W - PW) // 2, 344, 26
TY0 = PY + PH + FR + 52
TY1 = TY0 + 248
TCY = (TY0 + TY1) // 2 + 16
SPACE, SLIDE = 390, 0.45
GAUGE = (196, 876, 262)
BIG_W = 880
BIG_H = round(BIG_W * BH0 / BW0)
BIG_X, BIG_Y = (W - BIG_W) // 2, 238
FIDDLE = (352, 104)  # where the notes leave the violin, on the board


def clamp(x):
    return max(0.0, min(1.0, x))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def ease(x):
    x = clamp(x)
    return x * x * x * (x * (6 * x - 15) + 10)


def back(x):
    x = clamp(x) - 1
    return 1 + x * x * (2.7 * x + 1.7)


def small(im, k):
    return im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)


def faded(mask, al):
    return mask if al >= 1 else mask.point(lambda v: int(v * al))


class Art:
    """Everything cut from the game, loaded once."""

    def __init__(self, folder):
        self.folder = Path(folder)
        meta = json.loads((self.folder / 'meta.json').read_text())
        self.order, self.z = meta['order'], meta['z']
        self.piece = {n: Image.open(self.folder / f'sp_{n}.png').convert('RGBA') for n in self.order}
        self.at = {n: tuple(meta[n]) for n in self.order}
        states = [Image.open(self.folder / f'st_{k}.png').convert('RGB') for k in range(8)]
        self.state = [s.resize((PW, PH), Image.LANCZOS) for s in states]
        self.whole = states[7]
        self.clip = self.folder / 'dance.mp4'  # the finished picture brought to life, when there is one
        self.plate = Image.open(self.folder / 'plate.png').convert('RGB')
        self.cut = {}  # which edges of the picture cut through a guest: left, right, bottom
        for n in self.order:
            a, (x, y) = np.array(self.piece[n].getchannel('A')), self.at[n]
            self.cut[n] = (x == 0 and a[:, 0].max() > 128, x + a.shape[1] == BW0 and a[:, -1].max() > 128, y + a.shape[0] == BH0 and a[-1].max() > 128)
        self.scene = {n: small(self.piece[n], PS) for n in self.order}
        self.mid = {
            n: (PX + (self.at[n][0] + self.piece[n].width / 2) * PS, PY + (self.at[n][1] + self.piece[n].height / 2) * PS)
            for n in self.order
        }
        self.alpha = {}
        for n in self.order:
            a = Image.new('L', (PW, PH))
            a.paste(self.scene[n].getchannel('A'), (round(self.at[n][0] * PS), round(self.at[n][1] * PS)))
            self.alpha[n] = a
        self.tray = {n: small(self.piece[n], self.half(n)) for n in self.order}
        self.line = [self.edge(self.alpha[n]) for n in self.order]
        hand = Image.open(self.folder / 'hand.png').convert('RGBA')
        self.hand = small(hand, 250 / hand.height)
        a = np.array(self.hand)[..., 3]
        self.tip_y = int(np.where(a.max(1) > 128)[0][0])
        self.tip_x = int(np.where(a[self.tip_y + 6] > 128)[0].mean())
        self.end = sorted(glob.glob(str(self.folder / 'end' / '*.jpg')))
        self.fonts = self.folder / 'fonts'

    @staticmethod
    def edge(alpha):
        """The outer edge of a guest as one smooth line, to light its outline while it is in play."""
        grown = Image.new('L', (alpha.width + 20, alpha.height + 20))
        grown.paste(alpha.filter(ImageFilter.GaussianBlur(2)).point(lambda v: 255 if v > 127 else 0), (10, 10))
        ImageDraw.floodfill(grown, (0, 0), 128)
        whole = grown.point(lambda v: 0 if v == 128 else 255).crop((10, 10, alpha.width + 10, alpha.height + 10))
        return ImageChops.subtract(whole.filter(ImageFilter.MaxFilter(5)), whole.filter(ImageFilter.MinFilter(5))).filter(ImageFilter.GaussianBlur(0.7))

    def half(self, n):
        """How large a guest waits in the tray."""
        return min(204 / self.piece[n].height, 290 / self.piece[n].width)


class Type:
    def __init__(self, fonts):
        self.fonts = fonts
        self.cache = {}

    def crimson(self, size):
        return ImageFont.truetype(str(self.fonts / 'CrimsonText-Bold.ttf'), size)

    def nunito(self, size, weight=800):
        f = ImageFont.truetype(str(self.fonts / 'Nunito.ttf'), size)
        f.set_variation_by_axes([weight])
        return f

    def label(self, text, font, fill, k):
        w, h = int(font.getlength(text)) + 40, int(font.size * 1.5)
        layer = Image.new('RGBA', (w * 2, h * 2), fill + (0,))
        double = font.font_variant(size=font.size * 2)
        try:
            double.set_variation_by_axes([800])
        except OSError:
            pass
        ImageDraw.Draw(layer).text((w, h), text, font=double, anchor='mm', fill=fill + (255,))
        return layer.resize((round(w * k), round(h * k)), Image.LANCZOS)

    def words(self, f, text, cx, cy, font, fill, al=1.0, k=1.0, fit=None):
        """Centre a line of words; returns its width."""
        if al <= 0:
            return 0
        if fit:
            k *= min(1.0, fit / font.getlength(text))
        key = (text, font.size, fill, round(k, 3))
        if key not in self.cache:
            self.cache[key] = self.label(text, font, fill, k)
        paste(f, self.cache[key], cx, cy, al)
        return self.cache[key].width - 40


def paste(f, im, cx, cy, al=1.0):
    f.paste(im.convert('RGB'), (round(cx - im.width / 2), round(cy - im.height / 2)), faded(im.getchannel('A'), al))


def soft_shadow(size, box, blur, a):
    m = Image.new('L', size)
    ImageDraw.Draw(m).rectangle(box, fill=a)
    return m.filter(ImageFilter.GaussianBlur(blur))


def frame_layer(f, x, y, w, h, fr):
    f.paste((150, 140, 120), (0, 0), soft_shadow(f.size, [x - fr + 2, y - fr + 10, x + w + fr + 4, y + h + fr + 16], 10, 110))
    d = ImageDraw.Draw(f)
    d.rectangle([x - fr, y - fr, x + w + fr - 1, y + h + fr - 1], fill=(231, 225, 210))
    d.rectangle([x - fr, y - fr, x + w + fr - 1, y + h + fr - 1], outline=(205, 197, 178), width=3)
    d.rectangle([x - 5, y - 5, x + w + 4, y + h + 4], fill=(196, 187, 166))


def arrow_back(d, x, y):
    d.line([x - 30, y, x + 30, y], fill=INK, width=6)
    d.line([(x - 4, y - 26), (x - 30, y), (x - 4, y + 26)], fill=INK, width=6, joint='curve')


def bulb(f, x, y):
    layer = Image.new('RGBA', (360, 360))
    d = ImageDraw.Draw(layer)
    c = 180
    for a in range(-180, 1, 36):
        ca, sa = math.cos(math.radians(a)), math.sin(math.radians(a))
        d.line([c + ca * 118, c - 14 + sa * 118, c + ca * 150, c - 14 + sa * 150], fill=INK, width=15)
    d.ellipse([c - 88, c - 102, c + 88, c + 74], fill=INK)
    d.polygon([(c - 58, c + 36), (c + 58, c + 36), (c + 40, c + 96), (c - 40, c + 96)], fill=INK)
    d.ellipse([c - 70, c - 84, c + 70, c + 56], fill=YEL)
    d.polygon([(c - 46, c + 34), (c + 46, c + 34), (c + 26, c + 82), (c - 26, c + 82)], fill=YEL)
    d.rounded_rectangle([c - 38, c + 84, c + 38, c + 104], 9, fill=INK)
    d.rounded_rectangle([c - 30, c + 110, c + 30, c + 128], 9, fill=INK)
    layer = layer.resize((104, 104), Image.LANCZOS)
    f.paste(layer, (x - 52, y - 52), layer)


def note_glyph():
    """A quaver in the film's yellow and ink, drawn large and kept for scaling."""
    layer = Image.new('RGBA', (240, 300))
    d = ImageDraw.Draw(layer)
    for colour, grow in ((INK + (255,), 13), (YEL + (255,), 0)):
        head = Image.new('RGBA', (240, 300))
        ImageDraw.Draw(head).ellipse([30 - grow, 196 - grow, 124 + grow, 262 + grow], fill=colour)
        head = head.rotate(20, center=(77, 229), resample=Image.BICUBIC)
        layer.alpha_composite(head)
        d.line([(114, 222), (114, 50)], fill=colour, width=16 + 2 * grow)
        flag = [(114 + 90 * u, 50 + 40 * u + 70 * u * u) for u in np.linspace(0, 1, 24)]
        d.line(flag, fill=colour, width=20 + 2 * grow, joint='curve')
        d.ellipse([114 - 8 - grow, 50 - 8 - grow, 114 + 8 + grow, 50 + 8 + grow], fill=colour)
    return layer.crop(layer.getbbox())


class Film:
    def __init__(self, folder):
        self.art = art = Art(folder)
        self.type = Type(art.fonts)
        self.head, self.sub, self.tip = self.type.crimson(104), self.type.crimson(80), self.type.nunito(52)
        self.blank = Image.new('RGB', (W, H), CREAM)
        self.base = self.blank.copy()
        frame_layer(self.base, PX, PY, PW, PH, FR)
        d = ImageDraw.Draw(self.base)
        arrow_back(d, 92, GAUGE[2])
        bulb(self.base, 985, GAUGE[2])
        d.rectangle([0, TY0, W, TY1], fill=TRAY)
        self.note = note_glyph()
        self.notes = {}
        self.moving = None

    # ---- the tune made visible: notes leave the fiddle, and reach further with every player
    def floating(self, t, scale, size):
        layer = Image.new('RGBA', size)
        starts = [0.0] + LAND
        for player, first in enumerate(starts, 1):
            reach = 70 + 58 * player
            j = 0
            while True:
                born = first + 0.12 + 0.11 * player + j * 1.2
                j += 1
                if born > t or born > END:
                    break
                u = (t - born) / 2.3
                if u >= 1 or (player > 1 and LAND[6] - BAR - 0.3 <= born < LAND[6]):
                    continue
                rng = np.random.default_rng(player * 1000 + j)
                lift, lean, sway = rng.uniform(20, 84), rng.uniform(-14, 14), rng.uniform(0, 6.28)
                x = FIDDLE[0] + rng.uniform(-6, 26) + reach * (u ** 0.65) + 8 * math.sin(sway + u * 5)
                y = FIDDLE[1] + rng.uniform(-10, 14) - lift * smooth(u * 1.6) + 6 * math.sin(sway + u * 7)
                al = smooth(u / 0.12) * (1 - smooth((u - 0.62) / 0.38))
                k = round((0.21 + 0.04 * rng.random()) * scale * (0.7 + 0.3 * smooth(u / 0.15)), 3)
                key = (k, round(lean / 4))
                if key not in self.notes:
                    self.notes[key] = small(self.note, k).rotate(key[1] * 4, expand=True, resample=Image.BICUBIC)
                im = self.notes[key]
                layer.paste(im, (round(x * scale - im.width / 2), round(y * scale - im.height / 2)), faded(im.getchannel('A'), al))
        return layer

    def hand(self, f, x, y, press, al=1.0):
        if al <= 0:
            return
        k = 1 - 0.06 * press
        h = small(self.art.hand, k)
        shade = Image.new('L', (h.width + 60, h.height + 60))
        shade.paste(h.getchannel('A').point(lambda v: int(v * 70 * al) // 255), (30, 30))
        x0, y0 = round(x - self.art.tip_x * k), round(y - self.art.tip_y * k)
        f.paste((60, 45, 30), (x0 + 8 - 30, y0 + 12 - 30), shade.filter(ImageFilter.GaussianBlur(6)))
        f.paste(h, (x0, y0), faded(h.getchannel('A'), al))

    def tray_x(self, i, t):
        """Centre of guest i in the tray: the one to play next sits in the middle."""
        return W / 2 + (i - sum(ease((t - z - 0.15) / SLIDE) for z in LAND[:-1])) * SPACE

    def heading(self, f, t, drop=0.0):
        words = self.type.words
        swap = LAND[0] + 0.75
        words(f, HOOK, W / 2, 92, self.head, INK, 1 - smooth((t - swap) / 0.25), fit=990)
        words(f, TASK, W / 2, 92, self.head, INK, smooth((t - swap - 0.3) / 0.25) * (1 - smooth((t - LIVE) / 0.2)))
        words(f, PAYOFF, W / 2, 92 + drop, self.head, INK, smooth((t - LIVE - 0.25) / 0.25))
        y = 182
        words(f, TIP, W / 2, y, self.tip, GREY, 1 - smooth((t - LAND[0] + 0.2) / 0.25))
        # one line for each guest's player; before the last guest, the line says who is missing
        shown = [(LAND[i] + 0.25, LAND[i + 1] - 0.4) for i in range(5)] + [(LAND[5] + 0.25, LAND[5] + 1.5), (LAND[6] + 0.25, FIN + 0.3)]
        for name, (t0, out) in zip(PLAYERS[1:], shown):
            if t0 <= t < out + 0.2:
                k = 0.8 + 0.2 * back((t - t0) / 0.3) if t < t0 + 0.3 else 1.0
                words(f, '+ ' + name, W / 2, y, self.sub, ORANGE, smooth((t - t0) / 0.15) * (1 - smooth((t - out) / 0.18)), k)
        t0 = LAND[5] + 1.7
        if t >= t0:
            words(f, MISSING, W / 2, y, self.sub, ORANGE, smooth((t - t0) / 0.2) * (1 - smooth((t - LAND[6] + 0.3) / 0.25)), fit=800)

    def progress(self, f, v):
        x0, x1, y = GAUGE
        w = (x1 - x0) * 2
        layer = Image.new('RGB', (w + 48, 40), CREAM)
        d = ImageDraw.Draw(layer)
        d.rounded_rectangle([24, 13, 24 + w, 27], 7, fill=MUTE)
        d.rounded_rectangle([24, 13, 24 + max(14, w * v), 27], 7, fill=YEL)
        for i in range(1, 5):
            d.ellipse([24 + w * i / 5 - 9, 11, 24 + w * i / 5 + 9, 29], fill=INK)
        f.paste(layer.resize((x1 - x0 + 24, 20), Image.LANCZOS), (x0 - 12, y - 10))

    def counter(self, f, t):
        n = sum(t >= z for z in LAND)
        pop = max([0] + [math.sin(math.pi * clamp((t - z) / 0.35)) for z in LAND if t >= z])
        self.progress(f, sum(smooth((t - z) / 0.5) for z in LAND) / 7)
        k = 1 + 0.16 * pop
        w, h = round(206 * k), round(78 * k)
        pill = Image.new('L', (w * 2 + 80, h * 2))
        ImageDraw.Draw(pill).rounded_rectangle([0, 0, w * 2 + 79, h * 2 - 1], h, fill=255)
        f.paste(YEL, (W - w, round(TY0 - 4 - h / 2)), pill.resize((w + 40, h), Image.LANCZOS))
        self.type.words(f, f'{n} / 7', W - w / 2 + 6, TY0 - 4, self.type.crimson(54), INK, 1, round(k, 2))

    def teach(self, f, t):
        """The store pictures' yellow arrow, from the waiting guest to its outline."""
        a = 1 - smooth((t - 1.25) / 0.3)
        if a <= 0:
            return
        first = self.art.order[0]
        box = self.art.alpha[first].getbbox()
        x0, y0 = W / 2 - 96, TCY - 30
        x1, y1 = PX + (box[0] + box[2]) / 2 - 10, PY + box[3] + 58
        path = [
            ((1 - u) ** 2 * x0 + 2 * u * (1 - u) * (x0 - 150) + u * u * x1, (1 - u) ** 2 * y0 + 2 * u * (1 - u) * (y0 - 40) + u * u * y1)
            for u in np.linspace(0, 1, 60)
        ]
        layer = Image.new('RGBA', (W, H), YEL + (0,))
        d = ImageDraw.Draw(layer)
        for colour, width, grow in ((INK + (255,), 30, 8), (YEL + (255,), 16, 0)):
            d.line(path, fill=colour, width=width, joint='curve')
            (ax, ay), (bx, by) = path[-6], path[-1]
            turn = math.atan2(by - ay, bx - ax)
            r = 50 + grow
            tip = (bx + math.cos(turn) * (36 + grow), by + math.sin(turn) * (36 + grow))
            d.polygon([tip] + [(tip[0] - r * math.cos(turn + s * 0.55), tip[1] - r * math.sin(turn + s * 0.55)) for s in (1, -1)], fill=colour)
        f.paste(layer.convert('RGB'), (0, 0), faded(layer.getchannel('A'), a))

    def board(self, t):
        """The game's own board for this moment, with the outline in play lit and a flash on landing."""
        art = self.art
        placed = sum(t >= z for z in LAND)
        b = art.state[placed].copy() if t < LIVE else self.dance(t).resize((PW, PH), Image.LANCZOS)
        # the next outline lights once the guest before it has settled, well before the finger comes
        lit = 0.0 if placed == 7 else smooth((t - LAND[placed - 1] - 0.9) / 0.3) if placed else 1.0
        if lit > 0:
            u = 0.5 + 0.5 * math.sin((t - TOUCH[placed]) * 6.5) * smooth((t - TOUCH[placed] + 0.35) / 0.35)
            wide = art.line[placed]
            glow = wide.filter(ImageFilter.GaussianBlur(11)).point(lambda v: min(255, int(v * (1.3 + 0.9 * u) * lit)))
            b.paste(YEL, (0, 0), glow)
            b.paste((255, 226, 84), (0, 0), faded(wide, lit))
        if placed:
            n = art.order[placed - 1]
            u = (t - LAND[placed - 1]) / 0.45
            if 0 <= u < 1:
                m = np.array(art.alpha[n]).astype(float)
                front = np.zeros_like(m)
                for q in art.z[art.z.index(n) + 1:]:
                    if art.order.index(q) < placed:
                        front = np.maximum(front, np.array(art.alpha[q]))
                rim = np.array(art.alpha[n].filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(5))).astype(float)
                seen = 1 - front / 255
                b.paste((255, 226, 84), (0, 0), Image.fromarray(((1 - m / 255) * rim * seen * (1 - u)).astype(np.uint8)))
                b.paste((255, 255, 255), (0, 0), Image.fromarray((m * seen * 0.6 * (1 - smooth(u))).astype(np.uint8)))
        notes = self.floating(t, PS, (PW, PH))
        b.paste(notes, (0, 0), notes)
        return b

    def game(self, t, heading=True):
        art = self.art
        f = self.base.copy()
        f.paste(self.board(t), (PX, PY))
        placed = sum(t >= z for z in LAND)
        for i, n in enumerate(art.order):
            if i < placed or (i == placed and t >= TOUCH[i]):
                continue
            x = self.tray_x(i, t)
            if -200 < x < W + 200:
                paste(f, art.tray[n], x, TCY)
        self.counter(f, t)
        if heading:
            self.heading(f, t)
        self.teach(f, t)
        if placed < 7:
            n = art.order[placed]
            a, z = TOUCH[placed], LAND[placed]
            lift = a + 0.3
            if t >= a:
                k = ease((t - lift) / (z - 0.12 - lift))
                g = smooth((t - a) / 0.3)
                rest = art.half(n)
                s = rest * (1 + 0.12 * g)
                if t >= lift:
                    s += (PS - rest * 1.12) * smooth((t - lift) / ((z - lift) * 0.55))
                cx = W / 2 + (art.mid[n][0] - W / 2) * k
                cy = TCY - 22 * g * (1 - k) + (art.mid[n][1] - TCY) * k
                im = small(art.piece[n], s)
                up = 1 - smooth((t - z + 0.2) / 0.2)
                shade = Image.new('L', (im.width + 60, im.height + 60))
                shade.paste(im.getchannel('A'), (30, 30))
                shade = shade.filter(ImageFilter.GaussianBlur(7)).point(lambda v: int(v * 0.38 * up))
                f.paste((40, 30, 20), (round(cx - im.width / 2 + 10) - 30, round(cy - im.height / 2 + 16) - 30), shade)
                paste(f, im, cx, cy)
                self.hand(f, cx + 10, cy + 10, 1.0)
            else:
                u = ease((t - (a - 0.62)) / 0.5) if placed else 0.55 + 0.45 * ease(t / 0.5)
                see = smooth((t - (a - 0.62)) / 0.2) if placed else 1.0
                self.hand(f, W / 2 + 10 + (1 - u) * 190, TCY + 10 + (1 - u) * 150, smooth((t - a + 0.12) / 0.12), see)
        if placed:  # the finger lets go and moves off
            n = art.order[placed - 1]
            u = (t - LAND[placed - 1]) / 0.5
            if 0 <= u < 1:
                self.hand(f, art.mid[n][0] + 10 + u * u * 120, art.mid[n][1] + 10 + u * u * 300, 1 - smooth(u * 3), 1 - smooth((u - 0.45) / 0.5))
        return f

    # ---- the finished picture
    def dance(self, t):
        """The finished picture dancing: the generated clip if the inputs hold one, else the cut-out guests."""
        return self.filmed(t) if self.art.clip.exists() else self.hopping(t)

    def filmed(self, t):
        """The generated clip: it starts from the finished picture, which fades into it. The picture is its lower 3:4 part."""
        if self.moving is None:
            raw = subprocess.run(
                ['ffmpeg', '-v', 'error', '-i', str(self.art.clip), '-t', str(END - LIVE + 0.5), '-vf',
                 f'crop=iw:iw*4/3:0:ih-iw*4/3,scale={BW0}:{BH0}:flags=lanczos,fps={FPS}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                capture_output=True, check=True).stdout
            self.moving = np.frombuffer(raw, np.uint8).reshape(-1, BH0, BW0, 3)
        frame = Image.fromarray(self.moving[min(len(self.moving) - 1, max(0, round((t - LIVE) * FPS)))])
        return Image.blend(self.art.whole, frame, smooth((t - LIVE) / 0.2))

    def hopping(self, t):
        """The picture as cut from the game, every guest moving on the beat, whole, so nothing is redrawn.

        A guest the picture's edge cuts through only moves in ways that keep that cut out of sight.
        Before anyone moves this is the game's finished picture again.
        """
        art = self.art
        into = smooth((t - LIVE) / 0.6)
        beat = (t - UPBEAT) / (BAR / 2)
        out = art.plate.copy()
        for i, n in enumerate(art.z):
            turn = math.pi * (beat + art.order.index(n) % 2 * 0.5)
            bounce, sway = abs(math.sin(turn)) ** 0.8 * into, math.sin(turn + i) * into
            im, (x, y) = art.piece[n], art.at[n]
            left, right, bottom = art.cut[n]
            pad = 50
            canvas = Image.new('RGBA', (im.width + 2 * pad, im.height + 2 * pad))
            canvas.paste(im, (pad, pad))
            foot = pad + im.height
            hop = step = 0
            if bottom:  # swells from the corner it is cut at
                k = 1 + 0.04 * bounce
                px = pad if left else pad + im.width if right else pad + im.width / 2
                canvas = canvas.transform(canvas.size, Image.AFFINE, (1 / k, 0, px - px / k, 0, 1 / k, foot - foot / k), resample=Image.BICUBIC)
            elif left or right:  # hops, and tips towards the edge that cuts it
                hop = 18 + 3 * (i % 3)
                canvas = canvas.rotate((1.6 if left else -1.6) * bounce, center=(pad if left else pad + im.width, foot), resample=Image.BICUBIC)
            else:  # hops, leans and steps from side to side
                hop, step = 18 + 3 * (i % 3), 5 * sway
                canvas = canvas.rotate((2.6 + 0.8 * (i % 2)) * sway, center=(pad + im.width / 2, pad + im.height * 0.96), resample=Image.BICUBIC)
            out.paste(canvas, (x - pad + round(step), y - pad - round(hop * bounce)), canvas)
        return out

    def finish(self, t):
        """The game's parts fade away and the dancing picture grows, with the book it comes from under it."""
        words = self.type.words
        k = ease((t - FIN) / 0.6)
        w = round(PW + (BIG_W - PW) * k)
        x, y, h = round(PX + (BIG_X - PX) * k), round(PY + (BIG_Y - PY) * k), round(w * BH0 / BW0)
        gone = smooth((t - FIN) / 0.3)
        f = Image.blend(self.game(t, heading=False), self.blank, gone) if gone < 1 else self.blank.copy()
        frame_layer(f, x, y, w, h, FR)
        pic = self.dance(t).resize((w, h), Image.LANCZOS)
        notes = self.floating(t, w / BW0, (w, h))
        pic.paste(notes, (0, 0), notes)
        f.paste(pic, (x, y))
        self.heading(f, t, 20 * k)
        ty = BIG_Y + BIG_H + FR + 118
        u = t - FIN - 0.3
        words(f, BOOK, W / 2, ty + (1 - smooth(u / 0.5)) * 24, self.type.crimson(76), INK, smooth(u / 0.4))
        words(f, AUTHOR, W / 2, ty + 96, self.type.crimson(56), (110, 100, 88), smooth((u - 0.35) / 0.4))
        return f

    def draw(self, t):
        if t >= END:
            frames = self.art.end
            card = Image.open(frames[min(len(frames) - 1, int((t - END) * 25))]).convert('RGB').resize((W, H), Image.LANCZOS)
            return Image.blend(self.finish(END - 0.01), card, smooth((t - END) / 0.25)) if t < END + 0.25 else card
        return self.finish(t) if t >= FIN else self.game(t)


def loudness(path):
    """Integrated loudness in LUFS and true peak in dBTP, as FFmpeg measures them."""
    report = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                            capture_output=True, text=True, check=True).stderr
    summary = report[report.rindex('Summary:'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', summary)[1]), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', summary)[1])


def stretch(film, index, of, out):
    """One of several stretches of the film, so they can be drawn at the same time."""
    total = round(LENGTH * FPS)
    encoder = subprocess.Popen(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
         '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-threads', '2', str(out)],
        stdin=subprocess.PIPE)
    for j in range(total * index // of, total * (index + 1) // of):
        encoder.stdin.write(film.draw(j / FPS).tobytes())
    encoder.stdin.close()
    return encoder.wait()


def whole(inputs, out, of=8):
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        parts = [work / f'part-{i}.mp4' for i in range(of)]
        jobs = [subprocess.Popen([sys.executable, '-B', __file__, str(inputs), str(part), '--part', str(i), str(of)]) for i, part in enumerate(parts)]
        score.write(work / 'party.wav')
        if any([job.wait() for job in jobs]):
            return 1
        (work / 'list.txt').write_text(''.join(f"file '{part.name}'\n" for part in parts))
        # One fixed gain for the whole film, so the tune still grows from one fiddle to the full band.
        gain = TARGET - loudness(work / 'party.wav')[0]
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(work / 'list.txt'), '-i', str(work / 'party.wav'),
             '-af', f'volume={gain:.2f}dB', '-ar', '48000', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(out)],
            check=True)
    print('%s: %.1f LUFS, true peak %.1f dBTP' % ((Path(out).name,) + loudness(out)))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('inputs', help='the private folder of game art, fonts and end card')
    ap.add_argument('output', help='the film, or the sheet or picture asked for')
    ap.add_argument('--sheet', nargs='+', type=float, metavar='SECONDS')
    ap.add_argument('--frame', type=float, metavar='SECONDS')
    ap.add_argument('--part', nargs=2, type=int, help=argparse.SUPPRESS)
    args = ap.parse_args()
    if not (args.sheet or args.frame is not None or args.part):
        return whole(args.inputs, args.output)
    film = Film(args.inputs)
    if args.part:
        return stretch(film, *args.part, args.output)
    if args.frame is not None:
        film.draw(args.frame).save(args.output)
        return 0
    frames = [film.draw(t).resize((360, 640), Image.LANCZOS) for t in args.sheet]
    across = min(6, len(frames))
    sheet = Image.new('RGB', (across * 366, math.ceil(len(frames) / across) * 646), (200, 30, 30))
    for i, frame in enumerate(frames):
        sheet.paste(frame, (i % across * 366, i // across * 646))
    sheet.save(args.output, quality=90)
    return 0


if __name__ == '__main__':
    sys.exit(main())
