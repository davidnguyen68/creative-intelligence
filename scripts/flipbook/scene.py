"""The scene: board or other place, cats, friends, clock, dust, smoke and notes, seen by a camera. Places are scene units, y down.

The board, its cats and the other places are pictures taken from the studio's ads and animations; the friends are drawn by draw.py.
A layer at depth z is seen with scale F / (distance - z).
"""
import json
import math

import cv2
import numpy as np

from clip import CHARACTERS, SCENES, ss
from draw import CW, S, Drawing, bend_within, cut_off, marks, pieces
from parts import Rigid

W, H = 1080, 1920
F = (H / 2) / math.tan(math.radians(14))  # a 28 degree lens
EYE = (570, 380, 4100)                    # where the board was photographed from
HY, HZ, K = 372, 92, .37                  # the ledge, its depth, scene units per drawing pixel
PX = K / S                                # scene units per canvas pixel
PLATE_SCALE = .75
BETWEEN = .16                             # between two poses height and width change by this much at most


def rng(seed):  # mulberry32, as in the ads, so the sparks fly the same way
    a = seed & 0xffffffff

    def imul(x, y):
        return (x * y) & 0xffffffff

    def next_():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xffffffff
        t = imul(a ^ (a >> 15), a | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xffffffff
        return (t ^ (t >> 14)) / 4294967296

    return next_


def noise1(t, seed):
    def hash_(n):
        x = math.sin(n * 127.1 + 311.7) * 43758.5453
        return x - math.floor(x)

    i = math.floor(t)
    f = t - i
    u = f * f * (3 - 2 * f)
    a, b = hash_(i + seed * 57.3), hash_(i + 1 + seed * 57.3)
    return (a + (b - a) * u) * 2 - 1


def premultiply(img):
    out = img.copy()
    out[:, :, :3] = (img[:, :, :3].astype(np.uint16) * img[:, :, 3:] // 255).astype(np.uint8)
    return out


def over(dst, src, M, alpha=1.0):
    """Lay a premultiplied picture on dst (BGR), placed by the 2x3 matrix M (picture pixels to screen)."""
    h, w = src.shape[:2]
    corners = np.array([[0, 0, 1], [w, 0, 1], [0, h, 1], [w, h, 1]]) @ np.array(M).T
    x0, y0 = np.maximum(np.floor(corners.min(0)).astype(int) - 1, 0)
    x1, y1 = np.minimum(np.ceil(corners.max(0)).astype(int) + 2, (W, H))
    if x1 <= x0 or y1 <= y0 or alpha <= .004:
        return
    T = np.float64(M)
    T[:, 2] -= (x0, y0)
    q = cv2.warpAffine(src, T, (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_LINEAR).astype(np.float32)
    if alpha < 1:
        q *= alpha
    roi = dst[y0:y1, x0:x1]
    roi[:] = np.clip(q[:, :, :3] + roi * (1 - q[:, :, 3:] / 255) + .5, 0, 255).astype(np.uint8)


def place(ax, ay, wx, wy, sx=1., sy=1., r=0.):
    """3x3: picture point (ax, ay) goes to (wx, wy), scaled, then turned clockwise by r."""
    c, s = math.cos(r), math.sin(r)
    return np.array([[c * sx, -s * sy, wx - c * sx * ax + s * sy * ay], [s * sx, c * sy, wy - s * sx * ax - c * sy * ay], [0, 0, 1]])


class Stage:
    """The still art: the place behind the friends, and the things in it."""

    def __init__(self, art, scene='board'):
        def read(name, flags=-1, folder='stage'):
            img = cv2.imread(str(art / folder / name), flags)
            if img is None:
                raise FileNotFoundError(art / folder / name)
            return img

        self.board = scene == 'board'
        if self.board:
            plate, full = read('board-empty.jpg', 1), read('board.jpg', 1)
            meta = json.loads((art / 'stage' / 'cats.json').read_text())
            unit = (EYE[2] - meta['z']) / F / 2  # scene units per plate pixel
            self.z = meta['z']
            self.origin = (EYE[0] - W / 2 * (EYE[2] - meta['z']) / F, EYE[1] - H / 2 * (EYE[2] - meta['z']) / F)
            self.size = (plate.shape[1] * unit, plate.shape[0] * unit)
            self.plate = cv2.resize(plate, None, fx=PLATE_SCALE, fy=PLATE_SCALE, interpolation=cv2.INTER_AREA)
            self.unit = unit / PLATE_SCALE
            self.cats = self.cut_cats(plate, full, meta['cats'], unit)
        else:  # a still at the friends' own depth, so their feet never slide on it
            place_ = SCENES[scene]
            self.plate = read(f'{scene}.png', 1, 'scenes')
            self.z, self.unit = HZ, place_['width'] / self.plate.shape[1]
            self.size = (place_['width'], self.plate.shape[0] * self.unit)
            self.origin = (EYE[0] - self.size[0] / 2, HY + 8 - place_['ground'] * self.size[1])
            self.cats = []
        self.clock = premultiply(read('clock.png'))
        ys, xs = np.nonzero(self.clock[:, :, 3] > 100)
        self.clock_box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
        self.smoke = premultiply(read('smoke.png'))
        self.sparks = [premultiply(read(f'spark{i}.png')) for i in range(4)]
        y, x = np.mgrid[0:128, 0:128].astype(np.float32)
        a = .55 * np.clip((62 - np.hypot(x - 63.5, y - 63.5)) / 52, 0, 1)
        self.shade = premultiply((np.dstack([np.full_like(a, 4), np.full_like(a, 12), np.full_like(a, 40), a * 255]) + .5).astype(np.uint8))

    def cut_cats(self, plate, full, cats, unit):
        """Each cat on the board as its own picture: what the photograph with cats has and the empty one lacks."""
        diff = (cv2.absdiff(full, plate).max(2) > 10).astype(np.uint8)
        diff = cv2.morphologyEx(diff, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
        filled = np.zeros_like(diff)
        cv2.drawContours(filled, cv2.findContours(diff, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], -1, 1, -1)
        owner = np.zeros(diff.shape, np.int16)

        def rect(x0, y0, x1, y1):
            px0, px1 = (int(round((v - self.origin[0]) / unit)) for v in (x0, x1))
            py0, py1 = (int(round((v - self.origin[1]) / unit)) for v in (y0, y1))
            return slice(max(0, py0), max(0, py1)), slice(max(0, px0), max(0, px1))

        shown = [c for c in cats if not c['waiting']]
        for i, c in enumerate(shown, 1):
            owner[rect(c['x'], c['y'], c['x'] + c['w'], c['y'] + c['h'])] = i
        for i, c in enumerate(shown, 1):  # ears reach above their row: they take only what no cat holds
            area = owner[rect(c['x'] - 3, c['y'] - 18, c['x'] + c['w'] + 3, c['y'] + c['h'] + 2)]
            area[area == 0] = i
        out = []
        for i, c in enumerate(shown, 1):
            ys, xs = np.nonzero((owner == i) & (filled > 0))
            if not len(xs):
                continue
            x0, y0, x1, y1 = xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3
            alpha = cv2.GaussianBlur(((owner == i) & (filled > 0)).astype(np.float32), (0, 0), .8)[y0:y1, x0:x1]
            sprite = premultiply(np.dstack([full[y0:y1, x0:x1], (alpha * 255 + .5).astype(np.uint8)]))
            out.append(dict(c, sprite=sprite, left=self.origin[0] + x0 * unit, top=self.origin[1] + y0 * unit, unit=unit))
        return out


class Puppets:
    """The drawings of the cast, loaded once, and the pictures made from them."""

    def __init__(self, art):
        self.art, self.cache, self.rest = art, {}, {}

    def get(self, who, name):
        if (who, name) not in self.cache:
            pose = CHARACTERS[who].DRAWINGS[name]
            self.cache[who, name] = Rigid(pose, self.art / who) if 'parts' in pose else Drawing(pose, self.art / who / f'{name}.png')
        return self.cache[who, name]

    def still(self, who, name):
        if (who, name) not in self.rest:
            self.rest[who, name] = pieces(self.get(who, name).draw({}))
        return self.rest[who, name]

    def picture(self, track, t):
        """The character at time t on its canvas, and what was measured on the way."""
        now = track.at(t)
        if not now:
            return None
        name, p = now
        o = self.get(track.name, name).draw(p)
        limit, change, grow = self.still(track.name, name), track.change(t), 0.
        if change:
            c, h, m = change
            other = track.at(c + .0001) if t < c - 1e-6 else track.at(c - .001)
            if other:
                k = m * (1 - abs(t - c) / h) ** 1.6
                a = marks(track.drawings[name], p)
                limit = max(limit, self.still(track.name, other[0]))
                o, grow = bend_within(o, a, marks(track.drawings[other[0]], other[1]), k, BETWEEN, limit)
        return o, dict(who=track.name, draw=name, sq=abs(p['sq']), between=grow, torn=pieces(o) > limit or cut_off(o), p=p)


class Notes:
    """The whistled tune, in the drawings' black ink with a light edge."""

    def __init__(self):
        self.cache = {}

    def sprite(self, glyph):
        if glyph not in self.cache:
            from PIL import Image, ImageDraw, ImageFont
            font = ImageFont.truetype('/System/Library/Fonts/Apple Symbols.ttf', 120)
            img = Image.new('RGBA', (240, 240))
            d = ImageDraw.Draw(img)
            d.text((120, 160), glyph, font=font, anchor='ms', fill=(255, 246, 226), stroke_width=11, stroke_fill=(255, 246, 226))
            d.text((120, 160), glyph, font=font, anchor='ms', fill=(18, 10, 6), stroke_width=2, stroke_fill=(18, 10, 6))
            self.cache[glyph] = premultiply(cv2.cvtColor(np.array(img), cv2.COLOR_RGBA2BGRA))
        return self.cache[glyph]

    def draw(self, canvas, track, t):
        """canvas: premultiplied; notes are laid on it while the character whistles."""
        i = track.index(t)
        start, action, speed, act = track.rows[i]
        for at_, side, glyph in act.get('notes', []):
            a = (t - start) * speed - at_
            if not 0 <= a <= .8:
                continue
            k = min(1, a / .1) * (1 - max(0, (a - .62) / .18))
            M = place(120, 160, 660 + side * (300 + 70 * a), 560 - 190 * a, k, k, side * .16 + .12 * math.sin(a * 9))[:2]
            q = cv2.warpAffine(self.sprite(glyph), M, (canvas.shape[1], canvas.shape[0])).astype(np.float32)
            canvas[:] = np.clip(q + canvas * (1 - q[:, :, 3:] / 255) + .5, 0, 255).astype(np.uint8)


class Scene:
    def __init__(self, show, art):
        self.show, self.stage, self.puppets, self.notes = show, Stage(art, show.scene), Puppets(art), Notes()

    def camera(self, t):
        cx, cy, d = self.show.camera(t)
        ox = oy = 0.
        for e in self.show.events:
            strength = dict(shove=.35, crash=1.1, land=.4).get(e['type'])
            if strength and e['t'] < t < e['t'] + .5:
                a = strength * math.exp(-9 * (t - e['t']))
                ox += noise1(26 * t, 1) * 15 * a
                oy += noise1(26 * t, 2) * 13 * a - 6 * a
        # never look past the picture behind
        st = self.stage

        def inside(c, axis, view):
            half = (view / 2) * (d - st.z) / F
            low, high = st.origin[axis] + half, st.origin[axis] + st.size[axis] - half
            return min(max(c, low), high) if low < high else st.origin[axis] + st.size[axis] / 2

        cx, cy = inside(cx + ox, 0, W), cy - oy
        return cx, cy if st.board else inside(cy, 1, H), d

    def frame(self, t, push):
        """The picture at time t (BGR) and the measurements of each friend in it."""
        cx, cy, d = self.camera(t)

        def lens(z):
            s = F / (d - z)
            return np.array([[s, 0, W / 2 - s * cx], [0, s, H / 2 - s * cy], [0, 0, 1]])

        def lay(img, M, z, alpha=1.0):  # M: picture pixels to scene units
            over(dst, img, (lens(z) @ M)[:2], alpha)

        def billboard(img, x, y, z, w, h, alpha=1.0, r=0.):
            lay(img, place(img.shape[1] / 2, img.shape[0] / 2, x, y, w / img.shape[1], h / img.shape[0], r), z, alpha)

        st, show = self.stage, self.show
        plate = lens(st.z) @ np.array([[st.unit, 0, st.origin[0]], [0, st.unit, st.origin[1]], [0, 0, 1]])
        dst = cv2.warpAffine(st.plate, plate[:2], (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        for c in st.cats:
            self.cat(lay, c, t)

        self.falling_shadow(lay, t, push)
        cast, measured = [], []
        for name, tr in show.tracks.items():
            got = self.puppets.picture(tr, t)
            if not got:
                continue
            canvas, m = got
            p = m.pop('p')
            measured.append(m)
            canvas = premultiply(canvas)
            self.notes.draw(canvas, tr, t)
            cast.append((tr, canvas, p))

        for tr, _, p in cast:  # shadows on the ledge, smaller the higher the jump
            k = 1 - .55 * min(1, max(0, (p.get('up', 0) + p.get('lift', 0)) * K / 420))
            billboard(st.shade, tr.x + (p.get('x', 0) + p.get('travel', 0)) * K, HY - 4, HZ - 4, (400 if tr.name == 'haru' else 320) * 1.05 * k, 60 * k, .9 * k)
        if show.clock is not None and (show.go is None or t < show.go):
            billboard(st.shade, show.clock + push * K, HY - 4, HZ - 4, 190 * 1.05, 60, .9)
        def stand(tr, canvas, p):
            left, top = tr.x - CW * S / 2 * PX + p.get('travel', 0) * K, HY + 8 - 1860 * K - p.get('lift', 0) * K
            lay(canvas, np.array([[PX, 0, left], [0, PX, top], [0, 0, 1]]), HZ)

        # Haru is behind the clock and Kuku in front of it, until it falls towards the viewer
        falling = show.go is not None and t >= show.go
        for c in cast:
            if falling or c[0].name == 'haru':
                stand(*c)
        self.clock(lay, t, push)
        for c in cast:
            if not falling and c[0].name != 'haru':
                stand(*c)
        self.effects(billboard, t)
        return dst, measured

    def cat(self, lay, c, t):
        """Cats breathe, now and then wriggle, and hop when the clock hits the floor below them."""
        sy = 1 + .018 * math.sin(t * 2.4 + c['id'] * 1.7)
        r = dy = dx = z = 0.
        a = (t * .37 + c['id'] * .618) % 1
        if a < .09:
            r += .03 * math.sin(a / .09 * 2 * math.pi)
        mid = c['x'] + c['w'] / 2
        if self.show.hit is not None:
            a = t - self.show.hit - abs(mid - (self.show.clock - 26)) * .00016
            if 0 < a < .42:
                u = a / .42
                hop = -95 * 4 * u * (1 - u)
                turn = .16 * math.sin(u * 2 * math.pi) * (1 if c['id'] % 2 else -1)
                r += turn
                dx = -math.sin(turn) * 106 / 2
                dy = hop - 106 / 2 + math.cos(turn) * 106 / 2
                z = -hop * .5
        foot = c['y'] + c['h']
        to_scene = np.array([[c['unit'], 0, c['left']], [0, c['unit'], c['top']], [0, 0, 1]])
        move = place(mid, foot, mid + dx, foot + dy, 1, sy, r)
        lay(c['sprite'], move @ to_scene, self.stage.z + z)

    def fall(self, t, push):
        """Where the shoved clock is while it drops towards the viewer: (x, y of its middle, z, turn)."""
        show = self.show
        a, side = t - show.go, show.side
        x0, y0, x1, y1 = self.stage.clock_box
        x = show.clock + push * K + side * 20 * ss(a / .08) + side * 50 * a
        y = HY - 260 * a + 2300 * a * a - (y1 - y0) / 2 * 215 / (x1 - x0)
        return x, y, 180 + 340 * min(1, a * 2), side * 4.5 * a

    def falling_shadow(self, lay, t, push):
        """The falling clock's shadow on the board, lit from the upper left like the ledge."""
        show, st = self.show, self.stage
        if show.go is None or not show.go <= t < show.go + 1.1:
            return
        x, y, z, r = self.fall(t, push)
        x0, y0, x1, y1 = st.clock_box
        h, w = st.clock.shape[:2]
        dark = cv2.GaussianBlur(st.clock, (0, 0), w * .02)
        dark[:, :, :3] = 0
        s = 215 / (x1 - x0)
        lay(dark, place(w / 2, h / 2, x + .3 * z, y + .44 * z, s, s, r), st.z, .28)

    def clock(self, lay, t, push):
        show, st = self.show, self.stage
        if show.clock is None:
            return
        x0, y0, x1, y1 = st.clock_box
        s, ck = 215 / (x1 - x0), show.clock + push * K
        if show.go is None or t < show.go:
            ringing = .06 * math.sin(t * 70) if .44 < t < .8 else 0
            r = .012 * np.sign(math.sin(t * 4 * math.pi)) + ringing
            for p in show.pokes:
                if t > p:
                    r -= .1 * math.exp(-7 * (t - p)) * math.cos(2 * math.pi * 5 * (t - p))
            lay(st.clock, place((x0 + x1) / 2, y1, ck, HY, s, s, r), HZ)
        elif t < show.go + 1.1:  # pushed off the ledge: it falls and tumbles
            x, y, z, r = self.fall(t, push)
            h, w = st.clock.shape[:2]
            lay(st.clock, place(w / 2, h / 2, x, y, s, s, r), z)

    def effects(self, billboard, t):
        show, st = self.show, self.stage
        for e in show.events:
            a = t - e['t']
            if e['type'] == 'singe' and 0 <= a <= 3:  # smoke curls up from both sides of where Haru lies
                R = rng(11)
                for i in range(10):
                    side, born, drift = (-1 if i % 2 else 1), i * .17 + R() * .06, R()
                    k = (a - born) / 1.2
                    if 0 < k < 1:
                        s = 120 + 220 * k
                        x = e['x'] + side * (210 + 50 * drift + 90 * k)
                        for turn in (side * .5 * k, -side * (.35 + k)):  # the game's puff is faint, so two make a cloud
                            billboard(st.smoke, x, HY - 20 - 430 * k, HZ + 20, s, s * .86, min(1, k * 5) * (1 - k), r=turn)
            if e['type'] == 'land' and 0 <= a <= .8:  # two puffs of dust along the ledge
                R = rng(5)
                for i in range(8):
                    an = (0 if i % 2 else math.pi) + (R() - .5) * .9
                    v = 260 + R() * 420
                    e6 = 1 - math.exp(-6 * a)
                    k = a / (.5 + .3 * R())
                    if k > 1:
                        continue
                    s = 110 * (.6 + .5 * R()) * (.6 + .5 * k)
                    x = e['x'] + math.cos(an) * v * e6
                    y = HY - 4 + math.sin(an) * v * .35 * e6 - 50 * a
                    billboard(st.smoke, x, y, HZ + 40 + (R() - .3) * 60, s, s * .86, .5 * (1 - k))
        if show.hit is not None and 0 < t - show.hit < .5:
            a = t - show.hit
            for j in range(14):
                r = rng(j + 7)
                x = show.clock - 206 + r() * 300
                v = 500 + 900 * r()
                s = 70 * (1 - a * 2)
                if s > 1:
                    billboard(st.sparks[j % 4], x + (r() - .5) * 700 * a, 1250 - v * a + 1500 * a * a, 200, s * .8, s)
