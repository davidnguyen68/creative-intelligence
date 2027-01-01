"""The ending: the playing video lifts off the phone and becomes the app's call to action."""

import cv2
import numpy as np

from animals import ENDING, NAMES, SIDE
from picture import HEIGHT, WIDTH, ease_out, over, overshoot, rounded, scaled, smooth

START = 480
# One new thing per beat of 15 frames: icon and name near 510, the other animals 540, button 570, last chord 600.
ICON, NAME, LINE, OTHERS, BUTTON, PULSE = 28, 30, 52, 58, 88, 120
TILE = (220, 250, 860, 890)
SIDE_SIZE, BORDER = 430, 10


def captions(n):
    """The ending's lines `n` frames in: name, how visible, and how far below its place."""
    for name, first in (('name', NAME), ('line', LINE)):
        progress = (n - first) / 11
        if progress > 0:
            yield name, smooth(progress * 1.4), int((1 - ease_out(progress)) * 46)


def pop(picture, layer, progress, centre_y, pulse=1):
    if progress <= 0:
        return picture
    size = max(.02, overshoot(progress)) * pulse
    return over(picture, scaled(layer, size, (540, centre_y)), smooth(progress * 2.5))


class Ending:
    def __init__(self, name, animals, layers):
        self.name, self.animals, self.layers = name, animals, layers
        self.others = [other for other in NAMES if other != name]
        self.y, self.x = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)
        down = np.clip((self.y + self.x * .35) / 2300, 0, 1)[..., None]
        glow = np.exp(-(((self.x - 540) / 520) ** 2 + ((self.y - 600) / 520) ** 2))[..., None]
        self.blue = np.float32([255, 122, 66]) * (1 - down) + np.float32([214, 58, 28]) * down + 22 * glow

    def side_tile(self, picture, other, side, n):
        progress = (n - OTHERS) / 18
        if progress <= 0:
            return picture
        full = SIDE_SIZE + 2 * BORDER
        tile = np.full((full, full, 4), 255, np.float32)
        inside = slice(BORDER, -BORDER)
        tile[inside, inside, :3] = self.animals.frame(other, SIDE[other](n * .55), SIDE_SIZE, SIDE_SIZE)
        shown = rounded((full, full), BORDER, BORDER, full - 1 - BORDER, full - 1 - BORDER, 50)[..., None]
        tile[..., :3] = tile[..., :3] * shown + 255 * (1 - shown)
        tile[..., 3] = rounded((full, full), 0, 0, full - 1, full - 1, 60) * 255
        out = overshoot(progress)
        place = cv2.getRotationMatrix2D((full / 2, full / 2), -side * 7 * out, 1)
        place[:, 2] += (540 + side * 375 * out - full / 2, 585 - full / 2)
        return over(picture, cv2.warpAffine(tile, place, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR), smooth(progress * 3))

    def main_tile(self, picture, n, outline):
        k = smooth(n / 28)
        start = (*outline.min(0) + 10, *outline.max(0) - 10)
        left, top, right, bottom = [a * (1 - k) + b * k for a, b in zip(start, TILE)]
        breath = 1 + .012 * np.sin(max(0, n - 28) / 30 * np.pi) * k
        w, h = int((right - left) * breath), int((bottom - top) * breath)
        x, y = int((left + right) / 2 - w / 2), int((top + bottom) / 2 - h / 2)
        mask = rounded((HEIGHT, WIDTH), x, y, x + w, y + h, int(52 + 20 * k))
        shadow = cv2.GaussianBlur(np.roll(mask, 26, 0), (0, 0), 30) * .35 * k
        picture = picture * (1 - shadow[..., None])
        wide = cv2.dilate(mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (21, 21)))
        border = (np.clip(cv2.GaussianBlur(wide, (0, 0), .8), 0, 1) * k)[..., None]
        picture = picture * (1 - border) + 255 * border
        video = self.animals.frame(self.name, ENDING[self.name](n), w, h)
        canvas = np.zeros_like(picture)
        y0, y1, x0, x1 = max(0, y), min(HEIGHT, y + h), max(0, x), min(WIDTH, x + w)
        canvas[y0:y1, x0:x1] = video[y0 - y:y1 - y, x0 - x:x1 - x]
        mask = (mask * smooth((n + 1) / 5))[..., None]
        return picture * (1 - mask) + canvas * mask

    def frame(self, f, picture, outline):
        """`picture` is the phone scene that the blue spreads over, and `outline` its screen's corners."""
        n = f - START
        spread = np.clip((smooth((n - 5) / 21) * 1500 - np.hypot(self.x - 540, self.y - 1000)) / 3, 0, 1)[..., None]
        picture = picture * (1 - spread) + self.blue * spread
        for side, other in zip((-1, 1), self.others):
            picture = self.side_tile(picture, other, side, n)
        picture = self.main_tile(picture, n, outline)
        picture = pop(picture, self.layers['icon'], (n - ICON) / 11, 900)
        for name, seen, down in captions(n):
            picture = over(picture, np.roll(self.layers[name], down, 0), seen)
        pulse = 1 + .045 * np.exp(-((n - PULSE) % 30) / 7) if n >= PULSE else 1
        return pop(picture, self.layers['button'], (n - BUTTON) / 11, 1522, pulse)
