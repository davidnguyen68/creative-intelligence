"""The ending, in the app's own colours: its icon is scanned once, then the name, the question and the button arrive."""

import functools

import cv2
import numpy as np
from PIL import Image, ImageDraw

from picture import HEIGHT, INK, PAPER, WIDTH, ease_out, font, inputs_file, over, smooth, spring

NAME, QUESTION, BUTTON = 8, 30, 60  # frames after the ending starts
ICON, MIDDLE = 430, 560
GLOWS = ((.10, .08, (207, 221, 255)), (.92, .22, (230, 217, 255)), (.95, .74, (255, 217, 236)), (.12, .86, (255, 230, 216)))


def sky(f):
    y, x = np.mgrid[0:HEIGHT:4, 0:WIDTH:4].astype(np.float32)
    film = np.full((*x.shape, 3), (251, 246, 245), np.float32)
    for i, (gx, gy, colour) in enumerate(GLOWS):
        gx, gy = gx + .06 * np.sin(f / 34 + i * 2), gy + .04 * np.cos(f / 40 + i)
        near = np.exp(-(((x / WIDTH - gx) / .52) ** 2 + ((y / HEIGHT - gy) / .34) ** 2))[..., None]
        film = film * (1 - near) + np.float32(colour[::-1]) * near
    return cv2.resize(film, (WIDTH, HEIGHT), interpolation=cv2.INTER_LINEAR)


@functools.lru_cache(None)
def icon():
    """The icon with round corners and a soft shadow, on a layer the size of the film."""
    big = Image.open(inputs_file('app/app-icon.webp')).convert('RGB').resize((ICON, ICON), Image.LANCZOS)
    corners = Image.new('L', (ICON * 2, ICON * 2))
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, ICON * 2 - 1, ICON * 2 - 1), 200, fill=255)
    shade = np.zeros((HEIGHT, WIDTH), np.float32)
    left, top = (WIDTH - ICON) // 2, MIDDLE - ICON // 2
    shade[top + 34:top + ICON + 34, left:left + ICON] = 1
    shade = cv2.GaussianBlur(shade, (0, 0), 38) * 105
    layer = np.dstack([np.full_like(shade, 116), np.full_like(shade, 69), np.full_like(shade, 216), shade]).astype(np.uint8)
    layer = Image.fromarray(layer, 'RGBA')
    layer.paste(big, (left, top), corners.resize((ICON, ICON), Image.LANCZOS))
    return layer


def scan(film, t):
    """The app's scanning line passes over the icon once."""
    if not 0 < t < 1:
        return film
    left, top = (WIDTH - ICON) // 2, MIDDLE - ICON // 2
    part = film[top:top + ICON, left:left + ICON]
    y, x = np.mgrid[0:ICON, 0:ICON].astype(np.float32)
    behind = (y - ICON * smooth(t))
    light = np.exp(-(behind / 3.5) ** 2) + .45 * np.exp(behind / 60) * (behind < 0)
    light *= np.clip(np.minimum(x, ICON - x) / 40, 0, 1) * min(1, 6 * (1 - t))
    part += (255 - part) * light[..., None] * .85
    return film


def words(text, y, size, weight, colour, seen, rise=26):
    layer = Image.new('RGBA', (WIDTH, HEIGHT))
    ImageDraw.Draw(layer).multiline_text((WIDTH / 2, y + rise * (1 - ease_out(seen))), text, font=font(size, weight),
                                         fill=(*colour, 255), anchor='mm', align='center', spacing=size * .22)
    return layer


def frame(f, story):
    film = over(sky(f), icon(), (f + 1) / 4, .72 + .28 * spring((f + 1) / 11), (WIDTH / 2, MIDDLE))
    film = scan(film, (f - 14) / 26)
    for start, text, y, size, weight, colour in ((NAME, 'Face Reader', 880, 104, 700, INK),
                                                 (QUESTION, 'What does\nyour face say?', 1110, 116, 700, (116, 69, 216))):
        seen = (f - start + 1) / 8
        if seen > 0:
            film = over(film, words(text, y, size, weight, colour, min(1, seen)), seen)
    if f >= BUTTON:
        layer = Image.new('RGBA', (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(layer)
        draw.rounded_rectangle((WIDTH / 2 - 340, 1360, WIDTH / 2 + 340, 1510), 75, fill=(*INK, 255))
        draw.text((WIDTH / 2, 1435), 'Try Face Reader', font=font(62, 700), fill=(*PAPER, 255), anchor='mm')
        beat = .025 * max(0, np.sin((f - BUTTON - 10) / 20 * np.pi)) if f > BUTTON + 10 else 0
        film = over(film, layer, (f - BUTTON + 1) / 4, .8 + .2 * spring((f - BUTTON + 1) / 9) + beat, (WIDTH / 2, 1435))
        film = over(film, words('A playful story inspired by one selfie', 1585, 38, 500, (92, 88, 110), 1), (f - BUTTON - 6) / 8)
    return film
