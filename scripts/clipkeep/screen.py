"""What the phone shows: the animal's video, the moment it is gone, the share menu, then the app."""

import cv2
import numpy as np

from animals import FEED, HOOK, REWIND
from hand import SCREEN_H, SCREEN_W
from picture import ease_out, over, ring, rounded, smooth

FIRST_APP, LAST_APP = 208, 491
GONE, BACK, PLAYING, SHARE, COPIED, OPEN = 75, 135, 150, 158, 196, 209
MENU_TOP = 1697
COPY_LINK = (720, 1932)
AIRPLANE = (851, 38)
BLUE = np.float32([255, 107, 47])  # the app's accent colour


def app_frame(f):
    """Film frame -> prototype screen."""
    if 260 <= f < 270:
        return 261  # the save sheet waits until the finger has left it, or the finger rests on Cancel
    if 270 <= f < 300:
        return round(262 + (f - 270) * 40 / 30)
    if 300 <= f < 353:
        return f + 2  # puts Saved on the beat at frame 315
    if f == 375:
        return 374  # the recording caught one white screen while the prototype opened the video
    return min(max(f, FIRST_APP), LAST_APP)


def torn(target, source, rng, count, heights, shift, bottom, gain, lift=0):
    """Copy random strips of `source` into `target`, moved sideways."""
    for _ in range(count):
        y = rng.integers(0, SCREEN_H - bottom)
        h = rng.integers(*heights)
        target[y:y + h] = np.roll(source[y:y + h], rng.integers(-shift, shift), 1) * gain + lift


class Screen:
    def __init__(self, inputs, name, animals, layers):
        self.folder, self.name, self.animals, self.layers = inputs / 'screens' / name, name, animals, layers

    def animal(self, n):
        return self.animals.frame(self.name, n, SCREEN_W, SCREEN_H)

    def player(self, n):
        return over(self.animal(n), self.layers['player'])

    def app(self, f):
        image = cv2.imread(str(self.folder / f'{app_frame(f):04d}.webp'))
        return cv2.resize(image, (SCREEN_W, SCREEN_H), interpolation=cv2.INTER_AREA).astype(np.float32)

    def gone(self, f):
        picture = over(np.zeros((SCREEN_H, SCREEN_W, 3), np.float32), self.layers['gone'])
        if f < GONE + 4:
            torn(picture, self.player(HOOK[self.name](GONE - 1)), np.random.default_rng(f), 14, (20, 150), 120, 160,
                 .9 - .2 * (f - GONE))
        return picture

    def rewind(self, f):
        first, last = REWIND[self.name]
        picture = self.animal(first + (last - first) * (f - BACK) / (PLAYING - BACK)) * .86 + 16
        torn(picture, picture, np.random.default_rng(f), 5, (8, 44), 70, 60, .6, 90)
        return over(picture, self.layers['rewind'])

    def share(self, f):
        picture = self.player(FEED[self.name](f - PLAYING))
        shown = ease_out((f - SHARE) / 9) * (1 - smooth((f - 195) / 6))
        if shown > 0:
            picture *= 1 - .42 * shown
            y = int(SCREEN_H - (SCREEN_H - MENU_TOP) * shown)
            menu = self.layers['share-menu'][:SCREEN_H - y]
            picture[y:y + len(menu)] = over(picture[y:y + len(menu)], menu)
            if 168 <= f < 188:  # shows where to tap before the finger lands
                p = (f - 168) / 20
                mark = ring(picture.shape[:2], COPY_LINK, 84 + 44 * p, p)
                picture = picture * (1 - mark) + BLUE * mark
            if 188 <= f < 195:
                pressed = rounded(picture.shape[:2], 641, 1853, 799, 2011, 45)
                picture = picture * (1 - .22 * pressed[..., None])
        if f >= COPIED:
            rise = -720 + int((1 - ease_out((f - COPIED) / 6)) * -60)
            picture = over(picture, np.roll(self.layers['copied'], rise, 0), smooth((f - COPIED) / 4))
        if f >= OPEN:
            grown = ease_out((f - OPEN + 1) / 9)
            w, h = int(SCREEN_W * (.3 + .7 * grown)), int(SCREEN_H * (.3 + .7 * grown))
            x, y = (SCREEN_W - w) // 2, (SCREEN_H - h) // 2
            app = cv2.resize(self.app(f), (w, h), interpolation=cv2.INTER_AREA)
            seen = float(smooth(grown * 2))
            picture[y:y + h, x:x + w] = picture[y:y + h, x:x + w] * (1 - seen) + app * seen
        return picture

    def frame(self, f):
        if f < GONE:
            return self.player(HOOK[self.name](f))
        if f < BACK:
            return self.gone(f)
        if f < PLAYING:
            return self.rewind(f)
        if f < 217:
            return self.share(f)
        picture = self.app(f)
        if 430 <= f < 480:  # rings around the airplane sign while the voice says "no internet"
            p = (f - 430) % 25 / 25
            mark = ring(picture.shape[:2], AIRPLANE, 34 + 34 * p, p)
            picture = picture * (1 - mark) + 255 * mark
        return picture
