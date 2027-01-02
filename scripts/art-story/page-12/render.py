"""Page 12: a reader stuck on page 12 of a thick book plays the book instead.

Three generated clips (a book, a phone, the finished picture moving) and the game's own screen,
rebuilt: a still camera and three slow drags. The phone in the clips has a green screen, and the
game is laid into it.

  render.py INPUTS film.mp4                        the film with its sound
  render.py INPUTS sheet.jpg --sheet 0 2.5 9       small pictures of those seconds on one sheet
  render.py INPUTS frame.png --frame 12.0          one picture, full size
"""

import argparse
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import score
from plan import (
    ALIVE_FROM, AUTHOR, BOOK, BOOK_FROM, CLOSING, END, FINISH, GAME, LAND, LEAVE, LENGTH, LINES, LIVE, OPENING,
    PHONE, PHONE_AGAIN, PULL, PUSH, ROOM, STEPS, TASK, TITLE, TOUCH)

W, H, FPS = 1080, 1920, 30
CREAM, INK, YEL = (253, 248, 234), (38, 34, 30), (250, 214, 62)
TRAY, MUTE, ORANGE = (221, 216, 202), (226, 219, 206), (206, 92, 20)
LIT = (255, 226, 84)

# the part of the board the film shows: closer on the door, so the pieces are larger
CROP_X, CROP_Y, SW, SH = 40, 120, 760, 990
PW = 800
PS = PW / SW
PH = round(SH * PS)
PX, PY, FR = (W - PW) // 2, 344, 26
TY0 = PY + PH + FR + 52
TY1 = TY0 + 248
TCY = (TY0 + TY1) // 2 + 16
SPACE, SLIDE = 390, 0.45
GAUGE = (196, 876, 262)
BIG_W = 880
BIG_H = round(BIG_W * SH / SW)
BIG_X, BIG_Y = (W - BIG_W) // 2, 238
GRIP = {'mary': (0.0, 0.12), 'robin': (0.22, 0.2), 'hat': (0.1, 0.2)}  # the fingertip, as a share of the piece's size from its middle
TALL = 2394  # a phone's screen is taller than the film: more cream above and below
TOP = (TALL - H) // 2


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


def faded(mask, alpha):
    return mask.point(lambda v: int(v * alpha)) if alpha < 1 else mask


def largest_part(im):
    """The piece without the specks its cut-out left behind."""
    a = np.array(im)
    _, labels, stats, _ = cv2.connectedComponentsWithStats((a[..., 3] > 60).astype(np.uint8))
    keep = cv2.dilate((labels == 1 + np.argmax(stats[1:, 4])).astype(np.uint8), np.ones((5, 5))) > 0
    a[~keep, 3] = 0
    return Image.fromarray(a)


def picture_frame(f, x, y, w, h):
    shadow = Image.new('L', f.size)
    ImageDraw.Draw(shadow).rectangle([x - FR + 2, y - FR + 10, x + w + FR + 4, y + h + FR + 16], fill=110)
    f.paste((150, 140, 120), (0, 0), shadow.filter(ImageFilter.GaussianBlur(10)))
    d = ImageDraw.Draw(f)
    d.rectangle([x - FR, y - FR, x + w + FR - 1, y + h + FR - 1], fill=(231, 225, 210))
    d.rectangle([x - FR, y - FR, x + w + FR - 1, y + h + FR - 1], outline=(205, 197, 178), width=3)
    d.rectangle([x - 5, y - 5, x + w + 4, y + h + 4], fill=(196, 187, 166))


def arrow_back(d, x, y):
    d.line([x - 30, y, x + 30, y], fill=INK, width=6)
    d.line([(x - 4, y - 26), (x - 30, y), (x - 4, y + 26)], fill=INK, width=6, joint='curve')


def bulb(f, x, y):
    im = Image.new('RGBA', (360, 360))
    d = ImageDraw.Draw(im)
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
    im = im.resize((104, 104), Image.LANCZOS)
    f.paste(im, (x - 52, y - 52), im)


def chalk_outline(piece):
    """A hand-drawn chalk line round the piece, in the style of the game's own outlines."""
    m = (np.array(piece)[..., 3] > 90).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9)))
    m = cv2.GaussianBlur(cv2.resize(m * 255, (PW * 2, PH * 2), interpolation=cv2.INTER_LINEAR), (0, 0), 3)
    edges, _ = cv2.findContours((m > 127).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    line = np.zeros((PH * 2, PW * 2), np.uint8)
    rng = np.random.default_rng(7)
    soft = np.hanning(23)
    soft /= soft.sum()
    for edge in edges:
        if cv2.contourArea(edge) < 900:
            continue
        p = edge[:, 0, :].astype(float)
        p = np.stack([np.convolve(np.r_[p[-11:, i], p[:, i], p[:11, i]], soft, 'valid') for i in (0, 1)], 1)
        wobble = rng.random(len(p))
        wobble = np.convolve(np.r_[wobble[-20:], wobble, wobble[:20]], np.ones(41) / 41, 'valid')
        for i in range(0, len(p), 2):
            cv2.circle(line, (int(p[i, 0]), int(p[i, 1])), int(round(6 + (wobble[i] - 0.5) * 16)), 255, -1, cv2.LINE_AA)
    grain = cv2.GaussianBlur(rng.random(line.shape).astype(np.float32), (0, 0), 1.3)
    grain = (grain - grain.mean()) / grain.std()
    line = (line * np.clip(0.97 + 0.13 * grain, 0.55, 1)).astype(np.uint8)
    return Image.fromarray(line).resize((PW, PH), Image.LANCZOS)


def sparkle():
    y, x = np.mgrid[-1:1:240j, -1:1:240j]
    star = (np.sqrt(np.abs(x)) + np.sqrt(np.abs(y)) < 1) * 150
    return Image.fromarray(star.astype(np.uint8)).resize((76, 76), Image.LANCZOS)


def read_clip(path, filters, size):
    raw = subprocess.run(
        ['ffmpeg', '-v', 'error', '-i', str(path), '-vf', f'{filters},fps={FPS}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, size[1], size[0], 3)


class Film:
    def __init__(self, inputs):
        self.inputs = Path(inputs)
        rgba = lambda name: Image.open(self.inputs / name).convert('RGBA')
        place = json.loads((self.inputs / 'meta.json').read_text())['pos']
        crop = (CROP_X, CROP_Y, CROP_X + SW, CROP_Y + SH)

        self.boards = [Image.open(self.inputs / f's{i}.png').convert('RGB').crop(crop) for i in range(4)]
        self.finished = self.boards[-1]
        self.boards = [b.resize((PW, PH), Image.LANCZOS) for b in self.boards]
        self.cut, self.scene, self.box, self.middle, self.seen, self.outline, self.waiting = {}, {}, {}, {}, {}, {}, {}
        for name in STEPS:
            at = place[name][0] - CROP_X, place[name][1] - CROP_Y
            piece = Image.new('RGBA', (SW, SH))
            piece.paste(rgba(f'sp_{name}.png'), at)
            piece = largest_part(piece)
            self.cut[name] = piece.crop(piece.getbbox())
            self.scene[name] = small(piece, PS)
            x0, y0, x1, y1 = self.box[name] = self.scene[name].getbbox()
            self.middle[name] = PX + (x0 + x1) / 2, PY + (y0 + y1) / 2
            seen = Image.new('L', (SW, SH))  # the part of a piece the picture shows once it is placed
            seen.paste(Image.open(self.inputs / f'vis_{name}.png').convert('L'), at)
            self.seen[name] = seen.resize((PW, PH), Image.LANCZOS)
            self.outline[name] = chalk_outline(piece)
            self.waiting[name] = small(self.cut[name], self.tray_scale(name))

        hand = rgba('hand.png')
        self.hand_art = small(hand, 250 / hand.height)
        a = np.array(self.hand_art)[..., 3]
        self.tip_y = int(np.where(a.max(1) > 128)[0][0])
        self.tip_x = int(np.where(a[self.tip_y + 6] > 128)[0].mean())

        bold, semi = self.inputs / 'fonts/CrimsonText-Bold.ttf', self.inputs / 'fonts/CrimsonText-SemiBold.ttf'
        self.head, self.sub = ImageFont.truetype(str(bold), 104), ImageFont.truetype(str(semi), 60)
        self.tip = ImageFont.truetype(str(self.inputs / 'fonts/Nunito.ttf'), 52)
        self.count, self.book = ImageFont.truetype(str(bold), 54), ImageFont.truetype(str(bold), 84)
        self.author, self.big = ImageFont.truetype(str(bold), 56), ImageFont.truetype(str(bold), 100)
        self.tip.set_variation_by_axes([800])

        self.base = Image.new('RGB', (W, H), CREAM)
        picture_frame(self.base, PX, PY, PW, PH)
        d = ImageDraw.Draw(self.base)
        arrow_back(d, 92, GAUGE[2])
        bulb(self.base, 985, GAUGE[2])
        d.rectangle([0, TY0, W, TY1], fill=TRAY)

        self.mark = sparkle()
        self.end_card = sorted((self.inputs / 'end').glob('*.jpg'))
        self.labels, self.clips, self.corners = {}, {}, {}

    def tray_scale(self, name):
        w, h = self.cut[name].size
        return min(214 / h, 290 / w, 1.45)

    # ---- words

    def words(self, f, text, cx, cy, font, fill, alpha=1.0, scale=1.0):
        if alpha <= 0:
            return
        key = text, id(font), fill, round(scale, 3)
        if key not in self.labels:
            w, h = int(font.getlength(text)) + 40, int(font.size * 1.5)
            im = Image.new('RGBA', (w * 2, h * 2), fill + (0,))
            twice = font.font_variant(size=font.size * 2)
            if font is self.tip:
                twice.set_variation_by_axes([800])
            ImageDraw.Draw(im).text((w, h), text, font=twice, anchor='mm', fill=fill + (255,))
            self.labels[key] = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
        self.paste(f, self.labels[key], cx, cy, alpha)

    @staticmethod
    def paste(f, im, cx, cy, alpha=1.0):
        f.paste(im.convert('RGB'), (round(cx - im.width / 2), round(cy - im.height / 2)), faded(im.getchannel('A'), alpha))

    def caption(self, f, text, alpha):
        """White words with a soft dark halo, over the filmed shots."""
        if alpha <= 0:
            return
        if text not in self.labels:
            w = int(self.big.getlength(text)) + 120
            dark = Image.new('RGBA', (w, 260))
            ImageDraw.Draw(dark).text((w / 2, 130), text, font=self.big, anchor='mm', fill=(30, 24, 18, 255))
            halo = dark.getchannel('A').filter(ImageFilter.GaussianBlur(14)).point(lambda v: min(255, int(v * 1.6)))
            im = Image.new('RGBA', (w, 260), (30, 24, 18, 0))
            im.putalpha(halo)
            ImageDraw.Draw(im).text((w / 2, 130), text, font=self.big, anchor='mm', fill=(255, 252, 244, 255))
            self.labels[text] = im
        im = self.labels[text]
        f.paste(im.convert('RGB'), (round(W / 2 - im.width / 2), 200), faded(im.getchannel('A'), alpha))

    def heading(self, f, t):
        self.words(f, TITLE, W / 2, 92, self.head, INK)
        self.words(f, TASK, W / 2, 182, self.tip, (96, 88, 78), 1 - smooth((t - LAND['mary'] - 0.25) / 0.25))
        for i, name in enumerate(STEPS):
            comes = LAND[name] + 0.55
            goes = LAND[STEPS[i + 1]] + 0.2 if i + 1 < len(STEPS) else FINISH + 0.1
            if comes <= t < goes + 0.3:
                scale = 0.9 + 0.1 * back((t - comes) / 0.3) if t < comes + 0.3 else 1.0
                self.words(f, LINES[name], W / 2, 182, self.sub, ORANGE, smooth((t - comes) / 0.2) * (1 - smooth((t - goes) / 0.25)), scale)

    # ---- the game's screen

    def counter(self, f, t):
        x0, x1, y = GAUGE
        w = (x1 - x0) * 2
        share = sum(smooth((t - LAND[n]) / 0.5) for n in STEPS) / len(STEPS)
        bar = Image.new('RGB', (w + 48, 40), CREAM)
        d = ImageDraw.Draw(bar)
        d.rounded_rectangle([24, 13, 24 + w, 27], 7, fill=MUTE)
        d.rounded_rectangle([24, 13, 24 + max(14, w * share), 27], 7, fill=YEL)
        for i in range(1, len(STEPS)):
            d.ellipse([24 + w * i / len(STEPS) - 9, 11, 24 + w * i / len(STEPS) + 9, 29], fill=INK)
        f.paste(bar.resize((x1 - x0 + 24, 20), Image.LANCZOS), (x0 - 12, y - 10))

        landed = [n for n in STEPS if t >= LAND[n]]
        swell = 1 + 0.16 * max([math.sin(math.pi * clamp((t - LAND[n]) / 0.35)) for n in landed] + [0])
        w, h = round(190 * swell), round(78 * swell)
        tab = Image.new('L', (w * 2 + 80, h * 2))
        ImageDraw.Draw(tab).rounded_rectangle([0, 0, w * 2 + 79, h * 2 - 1], h, fill=255)
        f.paste(YEL, (W - w, round(TY0 - 4 - h / 2)), tab.resize((w + 40, h), Image.LANCZOS))
        self.words(f, f'{len(landed)} / {len(STEPS)}', W - w / 2 + 6, TY0 - 4, self.count, INK, 1, round(swell, 2))

    def teach(self, f, t):
        """The yellow arrow from the first piece to its outline."""
        alpha = 1 - smooth((t - TOUCH['mary'] - 0.75) / 0.3)
        if alpha <= 0:
            return
        im = Image.new('RGBA', (W, H), YEL + (0,))
        x0, y0 = W / 2 - 70, TCY - 70
        x1, y1 = PX + self.box['mary'][0] - 6, PY + self.box['mary'][3] - 210
        path = [((1 - u) ** 2 * x0 + 2 * u * (1 - u) * (x0 - 150) + u * u * x1,
                 (1 - u) ** 2 * y0 + 2 * u * (1 - u) * (y0 - 150) + u * u * y1) for u in np.linspace(0, 1, 60)]
        d = ImageDraw.Draw(im)
        (ax, ay), (bx, by) = path[-6], path[-1]
        a = math.atan2(by - ay, bx - ax)
        for color, width, more in ((INK + (255,), 30, 8), (YEL + (255,), 16, 0)):
            d.line(path, fill=color, width=width, joint='curve')
            r = 50 + more
            tip = bx + math.cos(a) * (36 + more), by + math.sin(a) * (36 + more)
            d.polygon([tip] + [(tip[0] - r * math.cos(a + s * 0.55), tip[1] - r * math.sin(a + s * 0.55)) for s in (1, -1)], fill=color)
        f.paste(im.convert('RGB'), (0, 0), faded(im.getchannel('A'), alpha))

    def hand(self, f, x, y, press):
        k = 1 - 0.06 * press
        im = small(self.hand_art, k)
        self.shadow(f, im.getchannel('A').point(lambda v: v * 70 // 255), round(x - self.tip_x * k + 8), round(y - self.tip_y * k + 12), 6, 1, (60, 45, 30))
        f.paste(im, (round(x - self.tip_x * k), round(y - self.tip_y * k)), im)

    @staticmethod
    def shadow(f, mask, x, y, blur, strength, color):
        im = Image.new('L', (mask.width + 60, mask.height + 60))
        im.paste(mask, (30, 30))
        f.paste(color, (x - 30, y - 30), faded(im.filter(ImageFilter.GaussianBlur(blur)), strength))

    def board(self, t, done, active):
        b = self.boards[len(done)].copy()
        if done:  # what changes round a placed piece fades in; the piece itself is there at once
            u = (t - LAND[done[-1]]) / 0.35
            if u < 1:
                b = Image.blend(self.boards[len(done) - 1], b, smooth(u))
                b.paste(self.boards[len(done)], (0, 0), self.seen[done[-1]])
        for name in STEPS:
            if name in done or (name == 'hat' and 'mary' not in done):  # the hat's outline waits for the head under it
                continue
            alpha = smooth((t - LAND['mary'] - 0.5) / 0.5) if name == 'hat' else 1.0
            line = self.outline[name]
            if name == active and (t >= TOUCH[name] - 0.35 or name == 'mary'):
                pulse = 0.5 + 0.5 * math.sin((t - TOUCH[name]) * 6.5)
                wide = line.filter(ImageFilter.MaxFilter(5))
                glow = wide.filter(ImageFilter.GaussianBlur(11)).point(lambda v: min(255, int(v * (1.3 + 0.9 * pulse))))
                b.paste(YEL, (0, 0), faded(glow, alpha))
                b.paste(LIT, (0, 0), faded(wide, alpha))
            else:
                b.paste((255, 255, 250), (0, 0), faded(line, alpha))
        for name in done:  # the placed piece flashes white, then settles
            u = (t - LAND[name]) / 0.45
            if 0 <= u < 1:
                m = np.array(self.seen[name]).astype(float)
                rim = np.array(self.scene[name].getchannel('A').filter(ImageFilter.MaxFilter(13)).filter(ImageFilter.GaussianBlur(5))).astype(float)
                b.paste(LIT, (0, 0), Image.fromarray(((1 - m / 255) * rim * (1 - u)).astype(np.uint8)))
                b.paste((255, 255, 255), (0, 0), Image.fromarray((m * 0.6 * (1 - smooth(u))).astype(np.uint8)))
        return b

    def drag(self, f, t, name):
        touch, land, first = TOUCH[name], LAND[name], name == STEPS[0]
        gx, gy = GRIP[name]
        if t < touch:  # the finger comes to the piece
            w, h = self.waiting[name].size
            u = 0.72 + 0.28 * ease((t - 0.2) / 0.6) if first else ease((t - (touch - 0.62)) / 0.5)
            if first or touch - 0.62 <= t:
                self.hand(f, W / 2 + gx * w + (1 - u) * 190, TCY + gy * h + (1 - u) * 150, smooth((t - touch + 0.12) / 0.12))
            return
        lift = touch + 0.3
        way, grow = ease((t - lift) / (land - 0.12 - lift)), smooth((t - touch) / 0.3)
        rest = self.tray_scale(name)
        scale = rest * (1 + 0.12 * grow)
        if t >= lift:
            scale += (PS - rest * 1.12) * smooth((t - lift) / ((land - lift) * 0.55))
        cx = W / 2 + (self.middle[name][0] - W / 2) * way
        cy = TCY - 22 * grow * (1 - way) + (self.middle[name][1] - TCY) * way
        im = small(self.cut[name], scale)
        self.shadow(f, im.getchannel('A'), round(cx - im.width / 2 + 10), round(cy - im.height / 2 + 16), 7, 0.38 * (1 - smooth((t - land + 0.2) / 0.2)), (40, 30, 20))
        self.paste(f, im, cx, cy)
        self.hand(f, cx + gx * im.width, cy + gy * im.height, 1.0)

    def game(self, t):
        f = self.base.copy()
        done = [n for n in STEPS if t >= LAND[n]]
        active = next((n for n in STEPS if t < LAND[n]), None)
        f.paste(self.board(t, done, active), (PX, PY))
        ImageDraw.Draw(f).rectangle([0, TY0, W, TY1], fill=TRAY)
        moved = sum(ease((t - LAND[n] - 0.15) / SLIDE) for n in STEPS[:-1])
        for i, name in enumerate(STEPS):
            x = W / 2 + (i - moved) * SPACE
            if name not in done and not (name == active and t >= TOUCH[name]) and -200 < x < W + 200:
                self.paste(f, self.waiting[name], x, TCY)
        self.counter(f, t)
        self.heading(f, t)
        self.teach(f, t)
        if active:
            self.drag(f, t, active)
        if done:  # the finger lets go and moves off
            name = done[-1]
            u = (t - LAND[name]) / 0.5
            if u < 0.99:
                x0, y0, x1, y1 = self.box[name]
                gx, gy = GRIP[name]
                self.hand(f, self.middle[name][0] + gx * (x1 - x0) + u * u * 120, self.middle[name][1] + gy * (y1 - y0) + u * u * 560, 1 - smooth(u * 3))
        return f

    def finish(self, t):
        """The finished picture grows, the book's name comes under it, and it comes alive."""
        f = Image.new('RGB', (W, H), CREAM)
        k = ease((t - FINISH) / 0.6)
        w = PW + (BIG_W - PW) * k
        x, y, w, h = map(round, (PX + (BIG_X - PX) * k, PY + (BIG_Y - PY) * k, w, w * SH / SW))
        picture_frame(f, x, y, w, h)
        if t >= LIVE:
            picture = self.moment('alive', round((t - LIVE + ALIVE_FROM) * FPS))
            flash = 1 - smooth((t - LIVE) / 0.45)
        else:
            picture = self.finished.resize((w, h), Image.LANCZOS)
            flash = smooth((t - LIVE + 0.16) / 0.16)
        if flash > 0:  # a soft white flash hides the join
            picture = Image.blend(picture, Image.new('RGB', picture.size, (255, 252, 240)), 0.93 * flash)
        f.paste(picture, (x, y))
        if t >= LIVE:  # the video model's sparkle sits outside the crop of this clip, so it is drawn back on
            f.paste((240, 240, 240), (BIG_X + BIG_W - 104, BIG_Y + BIG_H - 104), faded(self.mark, smooth((t - LIVE) / 0.3)))
        self.words(f, TITLE, W / 2, 92 + 20 * k, self.head, INK)
        below, u = BIG_Y + BIG_H + FR + 118, t - FINISH - 0.45
        self.words(f, BOOK, W / 2, below + (1 - smooth(u / 0.5)) * 24, self.book, INK, smooth(u / 0.4))
        self.words(f, AUTHOR, W / 2, below + 100, self.author, (110, 100, 88), smooth((u - 0.35) / 0.4))
        return Image.blend(self.game(t), f, smooth((t - FINISH) / 0.3)) if t < FINISH + 0.3 else f

    def screen(self, t):
        return self.finish(t) if t >= FINISH else self.game(t)

    # ---- the filmed shots

    def frames(self, name):
        if name not in self.clips:
            size = (BIG_W, BIG_H) if name == 'alive' else (W, H)
            crop = 'crop=1080:1407:0:257,' if name == 'alive' else ''  # the picture without the cream bands round it
            self.clips[name] = read_clip(self.inputs / f'{name}.mp4', f'{crop}scale={size[0]}:{size[1]}:flags=lanczos', size)
        return self.clips[name]

    def moment(self, name, i):
        frames = self.frames(name)
        return Image.fromarray(frames[max(0, min(len(frames) - 1, i))])

    def green_corners(self, i):
        """The corners of the phone's green screen in frame i, clockwise from the top left."""
        if i not in self.corners:
            m = cv2.inRange(cv2.cvtColor(self.frames('phone')[i], cv2.COLOR_RGB2HSV), (40, 110, 90), (88, 255, 255))
            m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
            edges, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            p = cv2.boxPoints(cv2.minAreaRect(cv2.convexHull(max(edges, key=cv2.contourArea))))
            p = p[np.argsort(p[:, 1])]
            top, bottom = p[:2][np.argsort(p[:2, 0])], p[2:][np.argsort(p[2:, 0])]
            self.corners[i] = np.array([top[0], top[1], bottom[1], bottom[0]], np.float32)
        return self.corners[i]

    def phone(self, i, screen, zoom=0.0):
        """Frame i of the phone clip with the screen on it. zoom goes from 0, the shot as filmed, to 1, the screen filling the picture."""
        frames = self.frames('phone')
        i = max(0, min(len(frames) - 1, i))
        shot = frames[i]
        # steadied over the neighbouring frames, so the screen does not tremble in the hand
        corners = np.mean([self.green_corners(j) for j in range(i - 2, i + 3) if 0 <= j < len(frames)], 0)
        tall = Image.new('RGB', (W, TALL), CREAM)
        tall.paste(screen, (0, TOP))
        onto = cv2.getPerspectiveTransform(np.array([[0, 0], [W, 0], [W, TALL], [0, TALL]], np.float32), corners)
        if zoom:
            inner = cv2.perspectiveTransform(np.array([[[0, TOP], [W, TOP], [W, TOP + H], [0, TOP + H]]], np.float32), onto)[0]
            full = cv2.getAffineTransform(inner[:3], np.array([[0, 0], [W, 0], [W, H]], np.float32))
            s = np.linalg.norm(full[:, 0])
            a = math.atan2(full[1, 0] / s, full[0, 0] / s) * zoom
            k, c, n = s ** zoom, math.cos(a), math.sin(a)
            mid = inner.mean(0)  # held at the middle of the picture as it moves in
            x, y = W / 2 + (mid[0] - W / 2) * ease(zoom), H / 2 + (mid[1] - H / 2) * ease(zoom)
            move = np.array([[k * c, -k * n, W / 2 - k * (c * x - n * y)], [k * n, k * c, H / 2 - k * (n * x + c * y)], [0, 0, 1]])
            shot = cv2.warpAffine(shot, move[:2], (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
            onto = move @ onto
        laid = cv2.warpPerspective(np.asarray(tall), onto, (W, H), flags=cv2.INTER_AREA if zoom < 0.5 else cv2.INTER_LINEAR)
        shot = shot.astype(np.float32)
        r, g, b = shot[..., 0], shot[..., 1], shot[..., 2]
        green = np.clip((g - np.maximum(r, b) - 28) / 70, 0, 1)  # by how green a pixel is, fingers and the phone's rim stay
        green = cv2.GaussianBlur(green, (0, 0), 0.8)[..., None]
        shot[..., 1] = np.where(green[..., 0] > 0.02, np.minimum(g, np.maximum(r, b)), g)
        out = shot * (1 - green) + laid.astype(np.float32) * 0.97 * green
        return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

    # ---- the film

    def draw(self, t):
        if t < PHONE:
            f = self.moment('book', round((t + BOOK_FROM) * FPS))
            self.caption(f, OPENING, smooth((t - 0.3) / 0.3))
            return f
        if t < GAME:
            f = self.phone(round((t - PHONE) * FPS), self.game(0.0), ease((t - PUSH) / (GAME - PUSH)))
            self.caption(f, TITLE, smooth((t - PHONE - 0.25) / 0.3) * (1 - smooth((t - PUSH + 0.1) / 0.3)))
            return f
        if t - GAME < LEAVE:
            return self.screen(t - GAME)
        if t < END:
            f = self.phone(round((t - ROOM) * FPS) + round(PHONE_AGAIN * FPS), self.screen(t - GAME), 1 - ease((t - ROOM) / PULL))
            self.caption(f, CLOSING, smooth((t - ROOM - PULL - 0.1) / 0.3))
            return f
        card = Image.open(self.end_card[min(len(self.end_card) - 1, int((t - END) * 25))]).convert('RGB').resize((W, H), Image.LANCZOS)
        return Image.blend(self.draw(END - 0.01), card, smooth((t - END) / 0.25)) if t < END + 0.25 else card


def stretch(film, part, of, out):
    """One of the stretches the film is drawn in at the same time, without sound."""
    total = round(LENGTH * FPS)
    encoder = subprocess.Popen(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
         '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-threads', '2', str(out)],
        stdin=subprocess.PIPE)
    for i in range(total * part // of, total * (part + 1) // of):
        encoder.stdin.write(film.draw(i / FPS).tobytes())
    encoder.stdin.close()
    return encoder.wait()


def loudness(path):
    log = subprocess.run(['ffmpeg', '-hide_banner', '-i', str(path), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, check=True).stderr
    summary = log[log.rindex('Summary:'):]
    return tuple(float(re.search(pattern, summary).group(1)) for pattern in (r'I:\s+(\S+) LUFS', r'Peak:\s+(\S+) dBFS'))


def whole(inputs, out, of=8):
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        parts = [work / f'part-{i}.mp4' for i in range(of)]
        jobs = [subprocess.Popen([sys.executable, '-B', __file__, str(inputs), str(part), '--part', str(i), str(of)]) for i, part in enumerate(parts)]
        score.write(work / 'sound.wav', Path(inputs))
        if any([job.wait() for job in jobs]):
            return 1
        (work / 'list.txt').write_text(''.join(f"file '{part.name}'\n" for part in parts))
        subprocess.run(
            ['ffmpeg', '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(work / 'list.txt'), '-i', str(work / 'sound.wav'),
             '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11', '-ar', '48000', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(out)],
            check=True)
    print('%s: %.1f LUFS, true peak %.1f dBTP' % ((Path(out).name,) + loudness(out)))
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('inputs', help='the private folder of clips, game art, fonts and end card')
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
