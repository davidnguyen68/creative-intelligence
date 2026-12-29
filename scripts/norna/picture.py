"""Shared drawing helpers. Pictures are BGR float32 unless a function says otherwise."""

import functools
from pathlib import Path

import cv2
import numpy as np
from PIL import ImageFont

WIDTH, HEIGHT, FPS = 1080, 1920, 30
inputs = Path()


def use(folder):
    global inputs
    inputs = Path(folder)


def read(name, flags=cv2.IMREAD_COLOR):
    picture = cv2.imread(str(inputs / name), flags)
    if picture is None:
        raise FileNotFoundError(inputs / name)
    return picture


@functools.lru_cache(None)
def font(family, size, weight):
    face = ImageFont.truetype(str(inputs / 'fonts' / f'{family}.ttf'), size)
    face.set_variation_by_axes([weight])
    return face


def smooth(x):
    x = float(np.clip(x, 0, 1))
    return x * x * (3 - 2 * x)


def ease_out(x):
    return 1 - (1 - float(np.clip(x, 0, 1))) ** 3


def over(frame, layer, seen=1., down=0):
    """Lay a transparent PIL picture over a frame."""
    picture = np.array(layer).astype(np.float32)[:, :, [2, 1, 0, 3]]
    if down:
        picture = cv2.warpAffine(picture, np.float32([[1, 0, 0], [0, 1, down]]), (WIDTH, HEIGHT))
    alpha = picture[..., 3:] / 255 * seen
    return frame * (1 - alpha) + picture[..., :3] * alpha


def shade(frame, top, bottom, strength):
    """Darken a soft band so words stay readable over any footage."""
    y = np.arange(HEIGHT, dtype=np.float32)
    band = np.clip((y - top) / 220, 0, 1) * np.clip((bottom - y) / 220, 0, 1)
    return frame * (1 - strength * band[:, None, None])


def clip(name, n, zoom, y=.45, x=.5, height=HEIGHT, grade=(1, 1, 1)):
    """Frame n of a stock clip, filling the width; (x, y) is the point kept in the middle."""
    picture = read(f'clips/{name}/{n + 1:04d}.jpg')
    h, w = picture.shape[:2]
    scale = max(WIDTH / w, height / h) * zoom
    left = float(np.clip(WIDTH / 2 - scale * w * x, WIDTH - scale * w, 0))
    top = float(np.clip(height / 2 - scale * h * y, height - scale * h, 0))
    filled = cv2.warpAffine(picture, np.float32([[scale, 0, left], [0, scale, top]]), (WIDTH, height),
                            flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    return filled.astype(np.float32) * np.float32(grade)
