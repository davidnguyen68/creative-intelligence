"""The other hand: a real index finger from a second clip, laid so its tip lands on each button."""

import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator

from shot import FPS, UNIT, blur, grow, shrink, smooth, spread, to_light
from track import SIZE

# In these clip frames the finger touches (REST) and curls back in; played backwards it reaches out.
REST, CURLED = 220, 231
# Pixels of the tap clip: the middle of the fingertip in frame REST, and the height of its phone's screen.
TIP, SCREEN = (822, 418), 473
# (film second, across and down the app screen, how far the arm is drawn back out of the picture).
# Each point is inside its button. On the two wide enough for it, the finger stays beside the label.
NEXT, CREATE, SHARE = (0.825, 0.096), (0.27, 0.930), (0.415, 0.745)
PATH = [(4.85, *NEXT, 1), (5.44, *NEXT, 0.03), (5.56, *NEXT, 0), (5.68, *NEXT, 0), (6.18, 0.30, 0.98, 0.16),
        (6.42, *CREATE, 0.02), (6.50, *CREATE, 0), (6.62, *CREATE, 0), (7.20, *CREATE, 1), (8.45, *SHARE, 1),
        (9.02, *SHARE, 0.03), (9.12, *SHARE, 0), (9.26, *SHARE, 0), (9.85, *SHARE, 1)]
TAPS = (5.60, 6.52, 9.16)
AWAY = np.array([-760, 1240.0])
# The two clips differ slightly in exposure; this brings the skin of both hands together.
GAIN = np.array([0.93, 0.93, 0.92], np.float32)
Y, X = np.mgrid[0:1080, 0:1920].astype(np.float32)
# Pixels below the arm's axis: the desk is in warm shadow on that side.
BELOW = ((Y - 1000) * 550 + (X - 250) * 400) / 680


def largest(mask):
    _, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8))
    return labels == 1 + stats[1:, 4].argmax()


def first_guess(light, a, b):
    side = smooth(BELOW, -60, 40)
    skin = smooth(a + 0.12 * np.clip(b, 0, 20), 6.8 + 3 * side, 9.8 + 3 * side)
    cloth = (smooth(b, 2.5 + 4.5 * side, 5.5 + 4.5 * side) * smooth(74 - light, 0, 7)
             * smooth(Y + 0.72 * X, 899, 904) * (X < 640) * (a > 1))
    mask = np.maximum(skin, cloth)
    core = largest(cv2.morphologyEx((mask > 0.5).astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3))))
    return mask * grow(core.astype(np.uint8), 9)


def cut(frame):
    """Outline of hand and sleeve: colour rules settle what is sure, GrabCut the pixels between."""
    light, a, b = [blur(c, 1) for c in cv2.split(cv2.cvtColor(frame.astype(np.float32) / 255,
                                                              cv2.COLOR_BGR2LAB))]
    guess = first_guess(light, a, b)
    marks = np.full(guess.shape, cv2.GC_BGD, np.uint8)
    marks[grow((guess > 0.3).astype(np.uint8), 13) > 0] = cv2.GC_PR_BGD
    marks[guess > 0.5] = cv2.GC_PR_FGD
    sure = (((a > 11.5) & (light < 68)) | (BELOW < -40)
            | ((b > 9.5) & (a > 6.5) & (X < 520) & (light < 60) & (BELOW < 130)))
    marks[(shrink((guess > 0.9).astype(np.uint8), 9) > 0) & sure] = cv2.GC_FGD
    gap = (a < 12.4) & (a - 0.8 * b < 1.8) & (Y > 545) & (X > 600)
    cuff_shadow = (a < 7.6) & (b < 9.2) & (BELOW > 60) & (X > 430)
    desk, bezel = (a < 7) & (light > 62) & (b < 5), (light < 34) & (a < 8) & (b < 8)
    marks[gap | cuff_shadow | desk | bezel] = cv2.GC_BGD
    area = np.s_[250:1080, 0:1000]
    colours = np.clip(np.dstack([light * 2, a * 7 + 60, b * 6 + 60]), 0, 255).astype(np.uint8)
    part = marks[area].copy()
    cv2.setRNGSeed(1)
    cv2.grabCut(colours[area], part, None, np.zeros((1, 65)), np.zeros((1, 65)), 3, cv2.GC_INIT_WITH_MASK)
    hand = np.zeros(guess.shape, bool)
    hand[area] = largest((part == cv2.GC_FGD) | (part == cv2.GC_PR_FGD))
    _, labels, stats, _ = cv2.connectedComponentsWithStats((~hand).astype(np.uint8))
    for j in range(1, len(stats)):
        if stats[j, 4] < 4000 and stats[j, 0] + stats[j, 2] < 600:
            hand[labels == j] = True
    hand = cv2.morphologyEx(hand.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5)))
    return cv2.medianBlur(hand * 255, 9)


def read_taps(path):
    """The used frames as colour and mask, with skin colour carried out over the edge."""
    clip, taps = cv2.VideoCapture(str(path)), []
    clip.set(cv2.CAP_PROP_POS_FRAMES, REST)
    for _ in range(REST, CURLED + 1):
        ok, frame = clip.read()
        if not ok:
            raise SystemExit(f'{path} is too short')
        mask = cut(frame)
        inner = shrink(mask, 9).astype(np.float32) / 255
        soft = blur(shrink(mask, 5).astype(np.float32) / 255, 1.2)[..., None]
        colour = frame * soft + spread(frame.astype(np.float32), inner) * (1 - soft)
        edge = smooth(blur(mask.astype(np.float32) / 255, 1.3), 0.25, 0.95)
        taps.append(np.dstack([np.clip(colour, 0, 255), edge * 255]).astype(np.uint8))
    return np.array(taps)


class Finger:
    def __init__(self, taps):
        self.taps = taps
        seconds, *track = zip(*PATH)
        self.path = PchipInterpolator(seconds, np.array(track).T)

    def place(self, t, quad):
        """Clip pixels to film pixels, tied to the phone so the fingertip stays on the button."""
        across, down, back = self.path(np.clip(t, PATH[0][0], PATH[-1][0]))
        to_film = cv2.getPerspectiveTransform(UNIT, quad.astype(np.float32))
        tip = cv2.perspectiveTransform(np.float32([[[across, down]]]), to_film)[0, 0] + AWAY * back
        size = np.hypot(*(quad[3] + quad[2] - quad[0] - quad[1])) / 2 / SCREEN * (1 + 0.05 * min(back * 4, 1))
        return np.float32([[size, 0, tip[0] - TIP[0] * size], [0, size, tip[1] - TIP[1] * size]]), back

    def pose(self, t):
        apart = min(abs(t - tap) for tap in TAPS)
        return int(round((CURLED - REST) * float(smooth(apart, 0.07, 0.36))))

    def over(self, picture, t, quad, phone):
        """The hand over the picture (light), its shadow close on the phone and wide on the desk."""
        if not PATH[0][0] < t < PATH[-1][0]:
            return picture
        tap = self.taps[self.pose(t)]
        mask = tap[..., 3:].astype(np.float32) / 255
        layer = np.dstack([to_light(tap[..., :3].astype(np.float32)) * mask, mask])
        total, count = 0, 9
        for j in range(count):
            move, back = self.place(t + (j / (count - 1) - 0.5) * 0.5 / FPS, quad)
            total = total + cv2.warpAffine(layer, move, SIZE, flags=cv2.INTER_CUBIC)
        layer = np.clip(total / count, 0, 1)
        mask = layer[..., 3]

        def shadow(dx, dy, soft):
            return blur(cv2.warpAffine(mask, np.float32([[1, 0, dx], [0, 1, dy]]), SIZE), soft)

        height = 1 + 3 * min(back * 4, 1)
        near, far = shadow(8 * height, 13 * height, 8 * height), shadow(24, 58, 26)
        shade = 0.34 * near * phone + 0.50 * far * (1 - phone)
        skin = layer[..., :3] * GAIN
        return picture * (1 - shade)[..., None] * (1 - mask[..., None]) + skin
