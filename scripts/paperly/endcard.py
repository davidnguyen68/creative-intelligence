"""The white paint wipe and the end card, with the same real hand holding the finished PDF."""

import cv2
import numpy as np

from shot import (FPS, blur, enlarge, grade, grow, screen_mask, shrink, smooth, split, spread, to_screen)
from track import SIZE

COVER, UNCOVER, CLEAR = 10.30, 10.54, 10.78
RISE, BUTTON, PULSES = UNCOVER + 0.12, UNCOVER + 0.95, (12.10, 12.67)
DONE_SCREEN = 226
WARMTH = np.array([-0.10, -0.02, 0.16], np.float32)
YY, XX = np.mgrid[0:1920, 0:1080].astype(np.float32)


def spring(t, start, seconds):
    """0 to 1 with a small overshoot."""
    x = np.clip((t - start) / seconds, 0, 1)
    return 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2 if 0 < x < 1 else float(x >= 1)


def background():
    top, bottom = np.array([84, 104, 255.0]), np.array([58, 74, 232.0])
    out = top + (bottom - top) * (YY / 1920)[..., None]
    for at, width, lift in ((420, 330, 0.045), (1130, 420, -0.050), (1720, 300, 0.040)):
        d = np.abs(XX * 0.70 + YY * 0.71 - at) - width / 2
        shadow = np.exp(-np.maximum(d, 0) / 46) * (d > 0)
        out = out * (1 + lift * smooth(-d, -1, 1))[..., None] * (1 - 0.10 * shadow)[..., None]
    return out.astype(np.float32)


def lay(under, layer, strength=1.0, move=None):
    alpha = layer[..., 3:] / 255
    layer = np.dstack([layer[..., :3] * alpha, alpha])
    if move is not None:
        layer = cv2.warpAffine(layer, np.float32(move), SIZE, flags=cv2.INTER_LINEAR)
    return under * (1 - layer[..., 3:] * strength) + layer[..., :3] * strength


class Paint:
    def __init__(self):
        r = np.random.default_rng(11)

        def noise(shape):
            return r.normal(0, 1, shape).astype(np.float32)

        blobs = sum(a * cv2.resize(blur(noise((h, int(h * 0.5625) + 1)), 1.1), SIZE,
                                   interpolation=cv2.INTER_CUBIC)
                    for h, a in ((7, 1.0), (13, 0.62), (30, 0.22)))
        runs = cv2.GaussianBlur(noise(SIZE[::-1]), (0, 0), sigmaX=26, sigmaY=62)
        bristles = cv2.GaussianBlur(noise(SIZE[::-1]), (0, 0), sigmaX=7, sigmaY=70)
        self.bristles = bristles / bristles.std()
        self.front = ((XX / 1080 * 0.35 + (1 - YY / 1920) * 0.9) / 1.25
                      + 0.11 * blobs / blobs.std() + 0.045 * runs / runs.std())

    def reached(self, part):
        low, high = float(self.front.min()), float(self.front.max())
        return smooth(low + (high - low) * 1.02 * part - self.front, -0.004, 0.004)

    def over(self, picture, t):
        """White paint runs up over the picture, then off it the same way."""
        on = self.reached((t - COVER) / (UNCOVER - COVER)) if t < UNCOVER else np.ones_like(self.front)
        off = self.reached((t - UNCOVER) / (CLEAR - UNCOVER)) if t > UNCOVER else np.zeros_like(self.front)
        mask = (on * (1 - off)).astype(np.float32)
        thick = blur(mask, 14)
        lit = np.clip(thick - cv2.warpAffine(thick, np.float32([[1, 0, 8], [0, 1, 10]]), SIZE), -0.3, 0.3)
        white = np.clip(250 + 110 * lit + 2.2 * self.bristles, 205, 255)[..., None]
        shadow, mask = blur(mask, 16)[..., None], mask[..., None]
        return picture * (1 - 0.25 * shadow * (1 - mask)) * (1 - mask) + white * mask


class EndCard:
    def __init__(self, desk, layers):
        self.desk, self.back = desk, background()
        self.icon, self.words, self.button = layers

    def hand(self, t):
        """The arm cut out of the clip, with its light and a clean edge."""
        k = int(round(142 + (t - UNCOVER) * 15))
        frame, quad = np.array(self.desk.frames[k]), self.desk.quads[k]
        arm, _ = split(frame, quad)
        cx, cy = quad.mean(0)
        zoom, drop = 1.60, 1250 * (1 - spring(t, RISE, 0.55))
        view = np.array([[zoom, 0, 540 - cx * zoom], [0, zoom, 1035 - cy * zoom + drop], [0, 0, 1.0]])
        # The wrist's shadow breaks up the matte below the palm, so that part follows a smoothed outline.
        wrist = smooth(XX, cx + 60, cx + 120) * smooth(YY, cy + 60, cy + 120)
        solid = cv2.medianBlur((arm > 0.5).astype(np.uint8) * 255, 31).astype(np.float32) / 255
        solid = blur(cv2.copyMakeBorder(solid, 30, 30, 30, 30, cv2.BORDER_REPLICATE), 6)[30:-30, 30:-30]
        mask = (arm * (1 - wrist) + smooth(solid, 0.42, 0.72) * wrist).astype(np.float32)
        mask = smooth(blur(mask, 1.1), 0.50, 0.98).astype(np.float32)
        # The white desk leaves a pale rim, so skin colour from further in is carried out over it.
        sure = (arm > 0.97).astype(np.uint8)
        core, colour = shrink(sure, 9).astype(np.float32), frame.astype(np.float32)
        inside = np.maximum(blur(shrink(sure, 7).astype(np.float32), 1.5),
                            np.clip(grow(screen_mask(quad, 0.03).astype(np.float32), 5), 0, 1))[..., None]
        colour = colour * inside + spread(colour, core) * (1 - inside)
        # Beside the red card the clip's skin looks grey, so everything but the screen is warmed a little.
        warm = (1 - enlarge(screen_mask(quad).astype(np.float32), view))[..., None] * WARMTH
        return self.desk.phone(colour, quad, DONE_SCREEN, view) * (1 + warm), np.clip(enlarge(mask, view), 0, 1)

    def frame(self, n):
        t = n / FPS
        out = lay(self.back, self.icon, float(np.clip((t - UNCOVER) / 0.2, 0, 1)))
        e = spring(t, UNCOVER + 0.02, 0.4)
        out = lay(out, self.words, float(np.clip(e, 0, 1)), [[1, 0, 0], [0, 1, 70 * (1 - e)]])
        light, mask = self.hand(t)
        shadow = blur(cv2.warpAffine(mask, np.float32([[1, 0, -14], [0, 1, 46]]), SIZE), 30)[..., None]
        mask = mask[..., None]
        hand = np.clip(to_screen(grade(light / np.maximum(mask, 0.02))), 0, 255)
        out = out * (1 - 0.34 * shadow) * (1 - mask) + hand * mask
        size = max(spring(t, BUTTON, 0.38), 0)
        if size:
            size *= 1 + 0.035 * sum(np.exp(-(((t - at) / 0.09) ** 2)) for at in PULSES)
            out = lay(out, self.button, 1, [[size, 0, 540 - 540 * size], [0, size, 1690 - 115 * size]])
        return out
