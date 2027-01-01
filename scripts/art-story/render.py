#!/usr/bin/env python3
"""Render one cut of the Art Story "Guess the book" ad from the private input pack."""

import argparse
import json
from functools import lru_cache
from math import exp, pi, sin
from pathlib import Path
import subprocess
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

import score
from story import CUTS, FPS, ORDER, SCREEN, grab_and_drop

W, H = 1080, 1920
TRAY_TOP = 1575
PAPER, TRAY, INK = (251, 247, 236), (229, 225, 212), (43, 33, 22)
COVERS = {'dracula': 230, 'frankenstein': 540, 'oz': 850}
COVER_Y, COVER_W = 1380, 256


def clamp(x):
    return min(1.0, max(0.0, x))


def smooth(x):
    x = clamp(x)
    return x * x * (3 - 2 * x)


def back(x):
    """0 to 1 with a small overshoot, for things that pop in."""
    x = clamp(x) - 1
    return 1 + 2.4 * x ** 3 + 1.4 * x ** 2


def mix(a, b, k):
    return tuple(p + (q - p) * k for p, q in zip(a, b))


class Art:
    def __init__(self, inputs):
        def load(name):
            with Image.open(inputs / name) as image:
                return image.convert('RGBA')

        self.inputs = inputs
        self.plate = load('plate.png')
        self.canon = load('canon.png')
        self.place = json.loads((inputs / 'meta.json').read_text())
        self.piece = {n: load(f'sp_{n}.png') for n in ORDER}
        self.outline = {}
        for n in ORDER:
            with Image.open(inputs / f'ol_{n}.png') as image:
                line = image.convert('L')
            box = line.getbbox()
            self.outline[n] = (line.crop(box), box[:2])
        self.tray = {}
        for n in ORDER:
            path = f'tray_{n}.png'
            if (inputs / path).exists():
                icon = load(path)
            else:  # the game's tray shows the piece itself, small
                icon = self.piece[n].copy()
                icon.putalpha(icon.getchannel('A').filter(ImageFilter.MinFilter(9)))  # no pale rim
                icon.thumbnail((170, 265), Image.LANCZOS)
            self.tray[n] = icon
        self.hand = load('hand.png')
        self.logo = load('logo.png')
        alpha = np.asarray(self.hand)[..., 3]
        top = int(np.argmax((alpha > 128).any(1)))
        self.tip = (float(np.median(np.nonzero(alpha[top + 8] > 128)[0])), top + 8.0)
        self.covers = {n: load(f'cover_{n}.png').resize((COVER_W, round(COVER_W * 528 / 402)), Image.LANCZOS)
                       for n in COVERS}
        self.end = sorted((inputs / 'end').glob('*.jpg'))

    @lru_cache(maxsize=32)
    def settled(self, names):
        """The finished picture along the edges where settled pieces meet: no cut fringe between them."""
        masks = {}
        for n in ORDER:
            mask = Image.new('L', self.canon.size)
            mask.paste(255, tuple(self.place[n]), self.piece[n].getchannel('A').point(lambda v: 255 * (v > 100)))
            masks[n] = np.asarray(mask)
        wide = {n: cv2.dilate(masks[n], np.ones((15, 15), np.uint8)) for n in names}
        seams, outside = np.zeros_like(masks[ORDER[0]]), np.zeros_like(masks[ORDER[0]])
        for n in ORDER:
            if n not in names:
                outside |= masks[n]
                continue
            edge = wide[n] & ~cv2.erode(masks[n], np.ones((15, 15), np.uint8))
            for other in names:
                if other != n:
                    seams |= edge & wide[other]
        seams &= ~cv2.dilate(outside, np.ones((7, 7), np.uint8))
        seams = Image.fromarray(seams)
        patch = self.canon.copy()
        patch.putalpha(seams.filter(ImageFilter.GaussianBlur(2)))
        return patch

    @lru_cache(maxsize=256)
    def font(self, size, weight='Bold'):
        return ImageFont.truetype(str(self.inputs / f'fonts/CrimsonText-{weight}.ttf'), size)


def put(base, layer, centre, scale=1.0, alpha=1.0, angle=0):
    """Composite `layer` with its middle at `centre`."""
    if alpha <= 0.004 or scale <= 0.01:
        return
    if scale != 1:
        layer = layer.resize((max(1, round(layer.width * scale)), max(1, round(layer.height * scale))), Image.LANCZOS)
    if angle:
        layer = layer.rotate(angle, Image.BICUBIC, expand=True)
    if alpha < 1:
        layer = layer.copy()
        layer.putalpha(layer.getchannel('A').point(lambda v: round(v * alpha)))
    x, y = round(centre[0] - layer.width / 2), round(centre[1] - layer.height / 2)
    left, top = max(0, -x), max(0, -y)
    if left < layer.width and top < layer.height and x < base.width and y < base.height:
        base.alpha_composite(layer, (x + left, y + top), (left, top))


def camera(cut, t):
    keys = cut['camera']
    a = b = keys[0]
    for key in keys:
        if key[0] <= t:
            a = b = key
        else:
            b = key
            break
    k = smooth((t - a[0]) / (b[0] - a[0])) if b is not a else 0
    window = mix(a[1][0], b[1][0], k)
    cx, cy, zoom = mix(a[1][1:], b[1][1:], k)
    # A slow push keeps a held shot alive.
    zoom *= 1 + 0.018 * sin(2 * pi * t / 9)
    x, y, w, h = (round(v) for v in window)
    zoom = max(zoom, w / 1542, h / 2008)
    cx = min(max(cx, w / zoom / 2), 1542 - w / zoom / 2)
    cy = min(max(cy, h / zoom / 2), 2008 - h / zoom / 2)
    return (x, y, w, h), cx, cy, zoom


def on_screen(view, point):
    (x, y, w, h), cx, cy, zoom = view
    return x + w / 2 + (point[0] - cx) * zoom, y + h / 2 + (point[1] - cy) * zoom


def middle(art, name):
    x, y = art.place[name]
    return x + art.piece[name].width / 2, y + art.piece[name].height / 2


def landed(cut, name):
    if name in cut['slams']:
        return cut['slams'][name]
    if name in cut['also']:
        return cut['also'][name]
    if name in cut['drags']:
        return cut['drags'][name][1]
    return None


def board(art, cut, t):
    """The whole picture as it stands at `t`, before the camera."""
    picture = art.plate.copy()
    used = set(cut['drags']) | set(cut['slams']) | set(cut['also'])
    broke, loose = cut.get('burst', (None, []))
    whole = broke is not None and t < broke
    pulse = 0.5 + 0.5 * sin(2 * pi * t * 1.1)
    for name in ORDER:
        when = landed(cut, name)
        stays_put = name == 'dorothy' and broke is not None  # she is left behind when the rest fly off
        if not stays_put and (name not in used or when is None):
            continue
        cx, cy = middle(art, name)
        piece = art.piece[name]
        if whole or stays_put:
            put(picture, piece, (cx, cy))
        elif name in cut['slams']:
            fall = 0.28
            if t < when - fall:
                continue
            k = clamp((t - (when - fall)) / fall)
            squash = 0.05 * exp(-max(0, t - when) * 14) * sin(max(0, t - when) * 40)
            put(picture, piece, (cx, cy - 900 * (1 - k * k)), 1 + squash)
        elif t >= when:
            k = clamp((t - when) / 0.3)
            shown = piece
            if k < 0.6:  # the game brings the full art up out of a soft glow
                shown = piece.filter(ImageFilter.GaussianBlur(14 * (1 - k / 0.6)))
            put(picture, shown, (cx, cy), 1 + 0.07 * sin(pi * k) * (1 - k) if name in cut['drags'] else 1, smooth(k * 2))
    stays = {'dorothy'} if broke is not None else set()
    times = sorted(landed(cut, n) for n in used - stays)
    done = [at for at in times if t >= at + 0.3]
    if whole:
        picture.alpha_composite(art.settled(frozenset(used | {'dorothy'})))
        done = []
    for i, at in enumerate(done[-2:]):
        patch = art.settled(frozenset(stays | {n for n in used - stays if landed(cut, n) <= at}))
        fresh = i == len(done[-2:]) - 1
        k = smooth((t - at - 0.3) / 0.2) if fresh else 1
        if k < 1:
            patch = patch.copy()
            patch.putalpha(patch.getchannel('A').point(lambda v: round(v * k)))
        picture.alpha_composite(patch)
    for name in ORDER:  # empty places, drawn as the game draws them
        when = landed(cut, name)
        if when is not None and t >= when + 0.1:
            continue
        # With friends to bring back, only their own places are marked.
        if broke is not None and (whole or name not in cut['drags']):
            continue
        line, (x, y) = art.outline[name]
        active = name in cut['drags'] and cut['drags'][name][0] <= t
        colour = (255, 226, 110) if active else (255, 255, 255)
        strength = 1.0 if active else 0.62 + 0.28 * pulse
        if active:
            glow = line.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(9))
            picture.paste(Image.new('RGBA', line.size, colour + (255,)), (x, y), glow)
        picture.paste(Image.new('RGBA', line.size, colour + (255,)), (x, y), line.point(lambda v: round(v * strength)))
    for name in used:
        when = landed(cut, name)
        if name in cut['also']:
            continue
        cx, cy = middle(art, name)
        piece = art.piece[name]
        # A ring of sparks when a piece settles.
        age = t - when
        if 0 <= age < 0.55:
            draw = ImageDraw.Draw(picture, 'RGBA')
            reach = max(piece.width, piece.height) * 0.46
            for i in range(14):
                angle = i * 2 * pi / 14 + 0.3
                r = reach * (0.75 + 0.6 * smooth(age / 0.55))
                x, y = cx + r * np.cos(angle), cy + r * np.sin(angle)
                s = (26 - 6 * (i % 3)) * (1 - age / 0.55)
                sparkle(draw, x, y, s, (255, 244, 190, round(235 * (1 - age / 0.55))))
    if broke is not None and 0 <= t - broke < 0.9:
        burst(art, picture, loose, t - broke)
    return picture


def sparkle(draw, x, y, s, colour):
    draw.polygon([(x, y - s), (x + s / 4, y - s / 4), (x + s, y), (x + s / 4, y + s / 4),
                  (x, y + s), (x - s / 4, y + s / 4), (x - s, y), (x - s / 4, y - s / 4)], fill=colour)


def burst(art, picture, names, age):
    """The pieces thrown out of the picture, spinning towards the viewer, with a trail behind each."""
    draw = ImageDraw.Draw(picture, 'RGBA')
    for n, name in enumerate(names):
        cx, cy = middle(art, name)
        dx, dy = cx - 520, cy - 1150
        length = max(1.0, (dx * dx + dy * dy) ** 0.5)
        dx, dy = dx / length, dy / length
        for lag, alpha in ((0.09, 0.22), (0.045, 0.4), (0.0, 1.0)):
            a = max(0.0, age - lag)
            far = 2600 * a * a + 240 * a
            rush = name == 'lion'  # the biggest comes at the viewer
            put(picture, art.piece[name], (cx + dx * far * (0.25 if rush else 1), cy + dy * far * (0.25 if rush else 1)),
                1 + (2.6 if rush else 0.9) * a, alpha * (1 - smooth((a - 0.35) / 0.35)),
                (1 if n % 2 else -1) * (60 if rush else 190) * a)
        for i in range(12):
            angle = i * 2 * pi / 12 + n
            reach = 70 + (650 + 60 * (i % 4)) * age
            sparkle(draw, cx + reach * np.cos(angle), cy + reach * np.sin(angle) + 500 * age * age,
                    (30 - 5 * (i % 3)) * (1 - age / 0.9), (255, 244, 200, round(240 * (1 - age / 0.9))))


def night(cut, t):
    if cut['night'] is None:
        return 0.0
    if isinstance(cut['night'], list):
        times, levels = zip(*cut['night'])
        return float(np.interp(t, times, levels))
    a, b = cut['night']
    return 1 - smooth((t - a) / (b - a))


def shade(picture, k):
    """Moonlight for the first half of the twist cut."""
    if k <= 0:
        return picture
    a = np.asarray(picture).astype(np.float32)
    a[..., :3] *= 1 - k * (1 - np.array([0.48, 0.55, 0.86], np.float32))
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), 'RGBA')


def words(art, text, size, colour, weight='Bold', edge=None):
    font = art.font(size, weight)
    probe = ImageDraw.Draw(Image.new('RGBA', (1, 1)))
    stroke = 0 if edge is None else max(3, size // 16)
    box = probe.multiline_textbbox((0, 0), text, font=font, align='center', spacing=0, stroke_width=stroke)
    layer = Image.new('RGBA', (int(box[2] - box[0]) + 20, int(box[3] - box[1]) + 20))
    ImageDraw.Draw(layer).multiline_text((10 - box[0], 10 - box[1]), text, font=font, fill=colour, align='center',
                                         spacing=0, stroke_width=stroke, stroke_fill=edge)
    return layer


def headline(art, frame, cut, t, dark):
    over = cut['camera'][0][1][0] == SCREEN  # the words lie on the scene itself
    if over and any(first <= t < leave for first, leave, _ in cut['headlines']):
        shadow = Image.new('RGBA', (1, 420))
        for y in range(420):
            shadow.putpixel((0, y), (16, 12, 30, round(205 * (1 - smooth((y - 180) / 240)))))
        frame.alpha_composite(shadow.resize((W, 420)))
    for first, leave, text in cut['headlines']:
        if not first <= t < leave:
            continue
        size = 84 if '\n' in text else 98
        colour = tuple(round(v) for v in mix(INK, (255, 244, 214), dark))
        if over:
            size += 14
            colour = (255, 248, 226, 255)
        layer = words(art, text, size, colour, edge=(30, 18, 24, 255) if over else None)
        if layer.width > 1000:
            layer = layer.resize((1000, round(layer.height * 1000 / layer.width)), Image.LANCZOS)
        # The opening question is already there on the first frame, for the feed and for muted viewers.
        k = 1 if first == 0 else (t - first) / 0.25
        put(frame, layer, (W / 2, 170), 0.7 + 0.3 * back(k), smooth(k * 2))


def chip(art, frame, cut, view, t):
    for first, leave, text in cut['chips']:
        if first <= t < leave:
            full = view[0] == SCREEN
            label = words(art, text, 66 if full else 50, (255, 250, 235, 255), 'SemiBold')
            tall = 108 if full else 84
            side = 27 if full else 22
            pill = Image.new('RGBA', (label.width + 2 * side, tall))
            ImageDraw.Draw(pill).rounded_rectangle([0, 0, pill.width - 1, tall - 1], tall // 2, fill=(38, 28, 18, 222))
            pill.alpha_composite(label, (side, (tall - label.height) // 2))
            k = (t - first) / 0.22
            x, y, w, _ = view[0]
            put(frame, pill, (x + w / 2, y + (362 if view[0][:4] == SCREEN else 62)), 0.6 + 0.4 * back(k), smooth(k * 2))


def badge(state):
    """A red cross for a wrong answer, a green tick for the right one."""
    mark = Image.new('RGBA', (150, 150))
    draw = ImageDraw.Draw(mark)
    draw.ellipse([5, 5, 144, 144], fill=(214, 45, 38, 255) if state == 'wrong' else (52, 156, 72, 255),
                 outline=(255, 255, 255, 255), width=9)
    if state == 'wrong':
        draw.line([46, 46, 104, 104], fill='white', width=19)
        draw.line([104, 46, 46, 104], fill='white', width=19)
    else:
        draw.line([40, 78, 66, 104, 112, 52], fill='white', width=19, joint='curve')
    return mark


def covers(art, frame, cut, t, dark):
    gone = 0 if cut['covers_gone'] is None else smooth((t - cut['covers_gone']) / 0.35)
    arrive = cut.get('covers_from')
    if gone >= 1 or (arrive is not None and t < arrive):
        return
    for i, (name, x) in enumerate(COVERS.items()):
        state, since = 'idle', 0.0
        for when, new in cut['covers'].get(name, []):
            if t >= when:
                state, since = new, t - when
        cover = art.covers[name]
        y = COVER_Y + 5 * sin(2 * pi * (t * 0.55 + i / 3))
        if arrive is not None:
            y = 1732 + 420 * (1 - back((t - arrive - i * 0.08) / 0.35))
        scale, angle = 1.0, 0.0
        if state in ('picked', 'right'):
            scale = 1 + 0.12 * back(since / 0.3)
            glow = (255, 198, 60) if state == 'right' else (178, 120, 255)
            halo = Image.new('RGBA', (cover.width + 110, cover.height + 110))
            ImageDraw.Draw(halo).rounded_rectangle([34, 34, halo.width - 35, halo.height - 35], 44, fill=glow + (255,))
            halo = halo.filter(ImageFilter.GaussianBlur(20))
            put(frame, halo, (x, y), scale, smooth(since / 0.15) * (1 - gone))
        if state == 'wrong':
            x += 22 * exp(-since * 7) * sin(since * 55)
            grey = cover.convert('L').point(lambda v: round(v * 0.7))
            cover = Image.merge('RGBA', (grey, grey, grey, cover.getchannel('A')))
        if dark > 0 and state == 'idle':
            cover = shade(cover, dark * 0.45)
        put(frame, cover, (x, y), scale, 1 - gone, angle)
        if state in ('wrong', 'right'):
            spot = (x, y + cover.height * 0.34)
            if arrive is not None:  # on the corner, so the title stays readable
                spot = (x + cover.width * 0.46, y - cover.height * 0.42)
            put(frame, badge(state), spot, 0.5 + 0.5 * back(since / 0.25), 1 - gone)


def tray(art, frame, cut, t, dark):
    away = 0 if cut['logo'] is None else smooth((t - cut['logo']) / 0.4)
    draw = ImageDraw.Draw(frame)
    draw.rectangle([0, TRAY_TOP + (H - TRAY_TOP) * away, W, H],
                   fill=tuple(round(v) for v in mix(TRAY, (52, 49, 74), dark)) + (255,))
    if away:
        put(frame, art.logo, (W / 2, 1700), 1.3 * (0.7 + 0.3 * back(away)), away)
    miss = cut.get('miss')
    for name, (x, y) in slots(art, cut).items():
        grabbed = cut['drags'].get(name, (1e9,))[0]
        away_missing = miss and name == miss['piece'] and miss['grab'] <= t < miss['home']
        if t < grabbed and not away_missing:
            put(frame, shade(art.tray[name], dark * 0.5), (x, y))


def slots(art, cut):
    names = cut['tray']
    step = W / len(names)
    return {n: (step * (i + 0.5), 1728) for i, n in enumerate(names)}


def icon_scale(art, cut, name):
    icon = art.tray[name]
    return min(1.0, (W / len(cut['tray']) - 20) / icon.width)


def dragged(art, cut, view, name, k, over=None):
    """Centre of the piece between its place in the tray and its place (or `over`'s) in the picture."""
    start = slots(art, cut)[name]
    goal = on_screen(view, middle(art, over or name))
    e = smooth(k)
    x, y = mix(start, goal, e)
    return x, y - 70 * sin(pi * e)


def hand_keys(art, cut):
    keys = []
    for key in cut['hand']:
        if key[0] in ('grab', 'drop'):
            name = key[1]
            miss = cut.get('miss')
            when = miss[key[0]] if name == 'miss' else cut['drags'][name][0 if key[0] == 'grab' else 1]
            keys.append((when, key[0], name))
        else:
            keys.append((key[0], 'at', key[1:]))
    return keys


def carried(art, cut, view, name, k):
    if name == 'miss':
        miss = cut['miss']
        return dragged(art, cut, view, miss['piece'], k, miss['over'])
    return dragged(art, cut, view, name, k)


def wrong_try(art, frame, cut, view, t):
    """A piece tried on the wrong place: crossed out, shaken, sent back to the tray."""
    miss = cut.get('miss')
    if not miss or not miss['grab'] <= t < miss['home']:
        return
    name, drop = miss['piece'], miss['drop']
    icon, size = art.tray[name], icon_scale(art, cut, name)
    if t < drop:
        k = (t - miss['grab']) / (drop - miss['grab'])
        put(frame, icon, carried(art, cut, view, 'miss', k), size + 0.5 * smooth(k))
        return
    x, y = carried(art, cut, view, 'miss', 1)
    back_from = miss['home'] - 0.25
    if t < back_from:
        x += 34 * exp(-(t - drop) * 6) * sin((t - drop) * 55)
        put(frame, icon, (x, y), size + 0.5)
        put(frame, badge('wrong'), (x, y), 0.8 + 0.7 * back((t - drop) / 0.2))
    else:
        k = (t - back_from) / 0.25
        put(frame, icon, mix((x, y), slots(art, cut)[name], smooth(k)), size + 0.5 * (1 - smooth(k)))


def hand(art, frame, cut, view, t):
    keys = hand_keys(art, cut)
    if not keys[0][0] - 0.2 <= t <= keys[-1][0]:
        return

    def point(key):
        when, kind, value = key
        if kind == 'at':
            return value[0], value[1], value[2]
        x, y = carried(art, cut, camera(cut, when), value, 0 if kind == 'grab' else 1)
        return x, y + 20, 1

    a = b = keys[0]
    for key in keys:
        if key[0] <= t:
            a = b = key
        else:
            b = key
            break
    if a[1] == 'grab' and b[1] == 'drop' and a is not b:
        x, y = carried(art, cut, view, a[2], (t - a[0]) / (b[0] - a[0]))
        y, pressed = y + 20, 1
    else:
        (x, y, pa), (bx, by, pb) = point(a), point(b)
        k = smooth((t - a[0]) / (b[0] - a[0])) if a is not b else 0
        # Just after a drop the finger lifts; just before a grab it comes down.
        pressed = pa if a[1] == 'at' else max(0, 1 - (t - a[0]) / 0.15)
        if b[1] == 'grab' and b[0] - t < 0.05:
            pressed = 1
        x, y = mix((x, y), (bx, by), k)
    scale = 0.86 - 0.09 * pressed
    hw, hh = art.hand.width * scale, art.hand.height * scale
    centre = (x - art.tip[0] * scale + hw / 2, y - art.tip[1] * scale + hh / 2)
    if pressed > 0.5:
        ring = Image.new('RGBA', (140, 140))
        ImageDraw.Draw(ring).ellipse([8, 8, 131, 131], outline=(255, 255, 255, 220), width=9)
        put(frame, ring, (x, y), 0.9, 0.8)
    put(frame, art.hand, centre, scale, smooth((t - keys[0][0] + 0.2) / 0.2))


def scene(art, cut, t):
    dark = night(cut, t)
    frame = Image.new('RGBA', (W, H), tuple(round(v) for v in mix(PAPER, (25, 23, 46), dark)) + (255,))
    view = camera(cut, t)
    (x, y, w, h), cx, cy, zoom = view
    picture = np.asarray(shade(board(art, cut, t), dark))
    matrix = np.float32([[zoom, 0, w / 2 - cx * zoom], [0, zoom, h / 2 - cy * zoom]])
    window = cv2.warpAffine(picture, matrix, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    window = window[..., :3].astype(np.float32)
    flash = sum(exp(-(t - at) * 11) for at in cut['flashes'] if 0 <= t - at < 0.4)
    if flash:
        window += (np.array([225, 232, 255], np.float32) - window) * min(0.45, flash * 0.45)
    mask = Image.new('L', (w, h))
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, w - 1, h - 1], 0 if view[0] == SCREEN else 26, fill=255)
    frame.paste(Image.fromarray(window.clip(0, 255).astype(np.uint8)), (x, y), mask)
    tray(art, frame, cut, t, 0 if view[0] == SCREEN else dark)  # full screen keeps the pieces bright
    covers(art, frame, cut, t, dark)
    chip(art, frame, cut, view, t)
    headline(art, frame, cut, t, dark)
    for name, a, b in grab_and_drop(cut):
        if a <= t < b:
            k = (t - a) / (b - a)
            put(frame, art.tray[name], dragged(art, cut, view, name, k),
                icon_scale(art, cut, name) + 0.22 * sin(pi * min(1, k * 1.2)) + 0.1 * k)
        elif b <= t < b + 0.22:  # the small piece grows into its full size rather than vanishing
            k = smooth((t - b) / 0.22)
            full = art.piece[name].width * view[3] / art.tray[name].width
            small = icon_scale(art, cut, name) + 0.1
            put(frame, art.tray[name], on_screen(view, middle(art, name)), small + (full - small) * k, 1 - k)
    wrong_try(art, frame, cut, view, t)
    hand(art, frame, cut, view, t)
    for at, strength in cut['shakes']:
        age = t - at
        if 0 <= age < 0.4:
            moved = Image.new('RGBA', (W, H), frame.getpixel((2, 2)))
            moved.paste(frame, (round(strength * sin(age * 90) * exp(-age * 9)),
                                round(strength * sin(age * 70) * exp(-age * 9))))
            frame = moved
    return frame


def draw(art, cut, f):
    t = f / FPS
    since = t - cut['end']
    if since < 0:
        return scene(art, cut, t).convert('RGB')
    # The end card of the studio's earlier Art Story ad, shot at 25 frames a second.
    card = Image.open(art.end[min(len(art.end) - 1, int(since * 25))]).convert('RGB')
    if since < 0.3:
        return Image.blend(scene(art, cut, cut['end']).convert('RGB'), card, smooth(since / 0.3))
    return card


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--cut', choices=CUTS, required=True)
    parser.add_argument('--stills', type=float, nargs='+', metavar='SECONDS',
                        help='write these moments as PNG files into OUTPUT, a folder, and stop')
    args = parser.parse_args()
    art, cut = Art(args.inputs), CUTS[args.cut]
    if args.stills:
        args.output.mkdir(parents=True, exist_ok=True)
        for t in args.stills:
            draw(art, cut, round(t * FPS)).save(args.output / f'{args.cut}-{t:05.2f}.png')
        return
    if args.output.exists():
        parser.error(f'{args.output} already exists')
    with tempfile.TemporaryDirectory() as folder:
        sound = Path(folder) / 'sound.wav'
        score.write(args.cut, sound)
        encode = subprocess.Popen(
            ['ffmpeg', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS),
             '-i', '-', '-i', str(sound), '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt',
             'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', str(args.output)],
            stdin=subprocess.PIPE)
        for f in range(round(cut['length'] * FPS)):
            encode.stdin.write(draw(art, cut, f).tobytes())
        encode.stdin.close()
        if encode.wait():
            raise SystemExit('ffmpeg failed')


if __name__ == '__main__':
    main()
