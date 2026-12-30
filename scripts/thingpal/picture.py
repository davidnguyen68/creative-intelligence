"""Shared drawing helpers. Pictures are RGB float32."""

import bisect
import functools
import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from looks import LOOKS

WIDTH, HEIGHT, FPS = 1080, 1920, 30
PAGE = 1620                # pixels across the app recordings
PIECES = np.random.default_rng(5).random((400, 7))
inputs = Path()
paint = LOOKS['bright']


def use(folder, look='bright'):
    """Call it before anything is drawn: finished layers are kept in the colours of their look."""
    global inputs, paint
    inputs, paint = Path(folder), LOOKS[look]


def paints():
    return paint


def recording_path(name):
    """The making of a pet looks the same in every room; the rooms were recorded once for each look."""
    return f"{'app' if name.startswith('make-') else paint['rooms']}/{name}"


def inputs_file(name):
    return inputs / name


def read(name):
    picture = cv2.imread(str(inputs / name))
    if picture is None:
        raise FileNotFoundError(inputs / name)
    return picture


def ease(x):
    x = min(1, max(0, x))
    return x * x * (3 - 2 * x)


def spring(x):
    """0 to 1 with a bounce past the end."""
    return 1 - np.exp(-6.5 * x) * np.cos(9 * x) if x > 0 else 0


@functools.lru_cache(None)
def shown(folder):
    """The numbers and times of a recording's frames: the browser gives them at uneven moments."""
    with open(inputs / folder / 'times.json') as file:
        frames = json.load(file)
    return [n for n, _ in frames], [t for _, t in frames]


def frame_at(folder, second):
    numbers, times = shown(folder)
    return numbers[min(len(numbers) - 1, max(0, bisect.bisect_right(times, second) - 1))]


@functools.lru_cache(None)
def font(size):
    return ImageFont.truetype(str(inputs / 'fonts/Baloo2-800.ttf'), size)


@functools.lru_cache(None)
def polar():
    y, x = np.mgrid[0:HEIGHT // 2, 0:WIDTH // 2].astype(np.float32)
    return np.arctan2(y - 560, x - 270) / (2 * np.pi), np.hypot(x - 270, y - 560) / 700


def rays(light, dark, now):
    """Thirteen turning rays."""
    light, dark = (paint['rays'].get(colour, colour) for colour in (light, dark))
    turn, far = polar()
    mix = np.clip(np.sin(2 * np.pi * (turn * 13 + now * .16)) * (6 + 26 * far) * .5 + .5, 0, 1)[..., None]
    picture = (np.float32(light) * mix + np.float32(dark) * (1 - mix)) * (1.06 - paint['dim_edges'] * far)[..., None]
    return cv2.resize(np.clip(picture, 0, 255), (WIDTH, HEIGHT), interpolation=cv2.INTER_LINEAR)


def put(frame, layer, x, y, scale=1., seen=1., turn=0.):
    """Lay a transparent PIL picture over a frame, its middle at (x, y)."""
    if seen <= 0 or scale < .03:
        return
    if turn:
        layer = layer.rotate(turn, Image.BICUBIC, expand=True)
    if abs(scale - 1) > .004:
        layer = layer.resize((max(1, int(layer.width * scale)), max(1, int(layer.height * scale))), Image.LANCZOS)
    left, top = int(x - layer.width / 2), int(y - layer.height / 2)
    x0, y0, x1, y1 = max(0, left), max(0, top), min(WIDTH, left + layer.width), min(HEIGHT, top + layer.height)
    if x1 <= x0 or y1 <= y0:
        return
    part = np.asarray(layer, np.float32)[y0 - top:y1 - top, x0 - left:x1 - left]
    alpha = part[..., 3:] / 255 * seen
    frame[y0:y1, x0:x1] = frame[y0:y1, x0:x1] * (1 - alpha) + part[..., :3] * alpha


@functools.lru_cache(300)
def words(text, lit=-1, size=112):
    """A caption with an outline, its spoken word in another colour."""
    rows = [row.split(' ') for row in text.split('|')]
    while max(font(size).getlength(' '.join(row)) for row in rows) > 980:
        size -= 4
    face, height = font(size), size * len(rows) + 90

    def write(**outline):
        picture = Image.new('RGBA', (WIDTH, height), (0, 0, 0, 0))
        pen, i = ImageDraw.Draw(picture), 0
        for n, row in enumerate(rows):
            x, y = WIDTH / 2 - face.getlength(' '.join(row)) / 2, 45 + size * (n + .5)
            for word in row:
                pen.text((x, y), word, font=face, fill=paint['spoken'] if i == lit else paint['caption'], anchor='lm', **outline)
                x += face.getlength(word + ' ')
                i += 1
        return picture
    picture = write(stroke_width=round(size * .125), stroke_fill=paint['outline'])
    picture.alpha_composite(write())  # again on top, because an outline covers the letter before it
    return picture


@functools.lru_cache(20)
def tag(name, about, colour):
    picture = Image.new('RGBA', (900, 250), (0, 0, 0, 0))
    pen = ImageDraw.Draw(picture)
    width = max(font(104).getlength(name), font(52).getlength(about)) + 90
    pen.rounded_rectangle((450 - width / 2, 12, 450 + width / 2, 238), 44, fill=paint['badges'].get(colour, colour), outline=(255, 255, 255, 255), width=9)
    pen.text((450, 84), name, font=font(104), fill=paint['badge_text'], anchor='mm')
    pen.text((450, 182), about, font=font(52), fill=paint['badge_note'], anchor='mm')
    return picture


@functools.lru_cache(20)
def star(text, size, colour):
    picture = Image.new('RGBA', (520, 520), (0, 0, 0, 0))
    pen = ImageDraw.Draw(picture)
    for radius, fill in ((252, (255, 255, 255)), (226, paint['badges'].get(colour, colour))):
        points = [(i * np.pi / 14, radius * (1 if i % 2 else .76)) for i in range(28)]
        pen.polygon([(260 + np.cos(a) * r, 260 + np.sin(a) * r) for a, r in points], fill=fill)
    pen.text((260, 268), text, font=font(size), fill=(255, 255, 255), anchor='mm', stroke_width=8, stroke_fill=paint['ink'])
    return picture


@functools.lru_cache(20)
def dot(text, colour):
    picture = Image.new('RGBA', (230, 230), (0, 0, 0, 0))
    pen = ImageDraw.Draw(picture)
    pen.ellipse((5, 5, 225, 225), fill='white')
    pen.ellipse((20, 20, 210, 210), fill=paint['badges'].get(colour, colour))
    pen.text((115, 122), text, font=font(136), fill=paint['badge_text'], anchor='mm')
    return picture


@functools.lru_cache(None)
def logo():
    """The app's own logo with a white rim, to stand out on every colour."""
    mark = Image.open(inputs / 'logo.png').convert('RGBA')
    mark = mark.resize((470, int(470 * mark.height / mark.width)), Image.LANCZOS)
    wide = Image.new('RGBA', (mark.width + 40, mark.height + 40), (0, 0, 0, 0))
    wide.paste(mark, (20, 20))
    rim = np.full((wide.height, wide.width, 4), 255, np.uint8)
    grown = cv2.dilate(np.asarray(wide)[..., 3], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27)))
    rim[..., 3] = cv2.GaussianBlur(grown, (0, 0), 1.2)
    rim = Image.fromarray(rim)
    rim.alpha_composite(wide)
    return rim


@functools.lru_cache(None)
def button():
    picture = Image.new('RGBA', (700, 190), (0, 0, 0, 0))
    pen = ImageDraw.Draw(picture)
    pen.rounded_rectangle((20, 20, 680, 170), 75, fill=(255, 255, 255))
    pen.rounded_rectangle((32, 32, 668, 158), 63, fill=paint['button'])
    pen.text((350, 98), 'Try ThingPal', font=font(80), fill=paint['button_text'], anchor='mm')
    return picture


def burst(frame, age, x, y, count, kind):
    """Pieces thrown from a point. They fall and shrink away in 1.5 seconds."""
    if not 0 <= age < 1.5:
        return
    if kind == 'ring':
        width = int(90 * (1 - age / .45))
        if width > 1:
            cv2.circle(frame, (x, y), int(200 + 2600 * age), (255, 255, 255), width, cv2.LINE_AA)
        return
    for i in range(count):
        way, speed, size, hue, shade, spin, reach = PIECES[(i + int(x) % 7 * 37) % 400]
        gone = (110 + 230 * reach) * min(1, age * 9) + (520 + 900 * speed) * age * (1 - .28 * age)
        middle = np.array([x + np.cos(way * 2 * np.pi) * gone, y + np.sin(way * 2 * np.pi) * gone * .95 + 620 * age * age])
        size = (12 + 22 * size) * min(1, age * 9) * min(1, (1.5 - age) * 3)
        if size < 1:
            continue
        colour = np.float32(paint['confetti'][int(hue * 6) % 6])
        if kind == 'heart':
            colour = np.float32(paint['hearts'][0 if shade > .4 else 1])
            a = np.linspace(0, 2 * np.pi, 22)
            points = np.c_[16 * np.sin(a) ** 3, -(13 * np.cos(a) - 5 * np.cos(2 * a) - 2 * np.cos(3 * a) - np.cos(4 * a))] * size / 13
        elif kind == 'star' or i % 3 == 0:
            a, radius = np.arange(10) * np.pi / 5 + spin * 6 + age * 3, np.where(np.arange(10) % 2, .45, 1) * size
            points = np.c_[np.cos(a) * radius, np.sin(a) * radius]
            if kind == 'star':
                colour = np.float32(paint['stars'] if shade > .35 else (255, 255, 255))
        else:
            a = spin * 6 + age * 7 * (reach - .5) * 2
            points = np.array([[-1, -.55], [1, -.55], [1, .55], [-1, .55]]) * size * .75 \
                @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]])
        cv2.fillPoly(frame, [np.int32((points + middle) * 16)], colour.tolist(), cv2.LINE_AA, 4)
