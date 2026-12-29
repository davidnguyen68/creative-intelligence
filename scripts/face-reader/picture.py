"""Shared drawing helpers. Pictures are BGR float32 unless a function says otherwise."""

import functools
from pathlib import Path

import cv2
import numpy as np
from PIL import ImageFont

WIDTH, HEIGHT, FPS = 1080, 1920, 30
INK = (21, 21, 28)          # the app's own black, white and lilac, as RGB
PAPER = (255, 255, 255)
LILAC = (205, 184, 255)
inputs = Path()


def use(folder):
    global inputs
    inputs = Path(folder)


def inputs_file(name):
    return inputs / name


def read(name, flags=cv2.IMREAD_COLOR):
    picture = cv2.imread(str(inputs / name), flags)
    if picture is None:
        raise FileNotFoundError(inputs / name)
    return picture


@functools.lru_cache(None)
def font(size, weight):
    face = ImageFont.truetype(str(inputs / 'fonts/InstrumentSans.ttf'), size)
    face.set_variation_by_axes([100, weight])
    return face


def smooth(x):
    x = float(np.clip(x, 0, 1))
    return x * x * (3 - 2 * x)


def ease_out(x):
    return 1 - (1 - float(np.clip(x, 0, 1))) ** 3


def spring(x):
    """0 to 1 with a small overshoot, for things that pop up."""
    x = float(np.clip(x, 0, 1))
    return 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2


def over(frame, layer, seen=1., scale=1., middle=(WIDTH / 2, HEIGHT / 2)):
    """Lay a transparent PIL picture over a frame, grown around a middle point."""
    picture = np.array(layer).astype(np.float32)[:, :, [2, 1, 0, 3]]
    if scale != 1:
        move = np.float32([[scale, 0, middle[0] * (1 - scale)], [0, scale, middle[1] * (1 - scale)]])
        picture = cv2.warpAffine(picture, move, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR)
    alpha = picture[..., 3:] / 255 * float(np.clip(seen, 0, 1))
    return frame * (1 - alpha) + picture[..., :3] * alpha


def clip(name, n, zoom, x=.5, y=.45, grade=(1, 1, 1)):
    """Frame n of a stock clip, filling the film; (x, y) is the point kept in the middle where the clip allows it."""
    picture = read(f'clips/{name}/{n + 1:04d}.jpg')
    h, w = picture.shape[:2]
    scale = max(WIDTH / w, HEIGHT / h) * zoom
    left = float(np.clip(WIDTH / 2 - scale * w * x, WIDTH - scale * w, 0))
    top = float(np.clip(HEIGHT / 2 - scale * h * y, HEIGHT - scale * h, 0))
    filled = cv2.warpAffine(picture, np.float32([[scale, 0, left], [0, scale, top]]), (WIDTH, HEIGHT),
                            flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return filled.astype(np.float32) * np.float32(grade)
