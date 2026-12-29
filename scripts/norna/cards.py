"""The three cards on the app's page, drawn large and sharp.

A browser draws a turning card coarsely, which shows in close-up. So the turn is redrawn here from the app's own
pictures with the app's own movement: 0.9 seconds, cubic-bezier(.3, .7, .2, 1), seen from 900 page units away.
"""

import functools

import cv2
import numpy as np
from scipy.ndimage import median_filter

from picture import HEIGHT, WIDTH, read

K = 7                                      # pixels per page unit in the two large captures
LEFT, STEP, TOP, WIDE, TALL = 39., 112., 90., 92., 157.
TURN = 27                                  # film frames
MIDDLES = [(LEFT + STEP * i + WIDE / 2, TOP + TALL / 2) for i in range(3)]


def app_ease(x):
    low, high = 0., 1.
    for _ in range(24):
        t = (low + high) / 2
        low, high = (t, high) if 3 * (1 - t) ** 2 * t * .3 + 3 * (1 - t) * t * t * .2 + t ** 3 < x else (low, t)
    return 3 * (1 - t) ** 2 * t * .7 + 3 * (1 - t) * t * t + t ** 3


@functools.lru_cache(None)
def parts():
    """Backs and faces of the three cards, their rounded shape, and the page without cards before and after."""
    captures = read('app/backs.jpg'), read('app/faces.jpg')
    w, h, r = int(WIDE * K), int(TALL * K), 10 * K * 4
    shape = np.zeros((h * 4, w * 4), np.uint8)
    cv2.rectangle(shape, (r, 4), (w * 4 - r - 1, h * 4 - 5), 255, -1)
    cv2.rectangle(shape, (4, r), (w * 4 - 5, h * 4 - r - 1), 255, -1)
    for x in (r, w * 4 - r - 1):
        for y in (r, h * 4 - r - 1):
            cv2.circle(shape, (x, y), r - 4, 255, -1)
    shape = cv2.resize(shape, (w, h), interpolation=cv2.INTER_AREA)
    y = int(TOP * K)
    pictures = [[c[y:y + h, x:x + w].copy() for c in captures] for x in (int(round((LEFT + STEP * i) * K)) for i in range(3))]
    pages = []
    for capture in captures:
        page = capture.copy()
        y0, y1, y2 = (int((TOP + y) * K) for y in (-14, TALL + 1, TALL + 34))
        # The median drops any star in the sampled columns, which would otherwise smear into a line.
        a, b = (median_filter(page[y0:y2, x * K:(x + 2) * K].mean(1, keepdims=True), size=(281, 1, 1), mode='nearest')
                for x in (18, 370))
        across = np.linspace(0, 1, page.shape[1])[None, :, None]
        clean = cv2.GaussianBlur(a * (1 - across) + b * across, (0, 0), 30)
        page[y0:y1] = clean[:y1 - y0]
        # Below the cards the names stay and the captured shadow goes, because draw() adds the shadow of a moving card.
        below, fade = page[y1:y2].astype(np.float32), np.clip(np.linspace(4, 0, y2 - y1), 0, 1)[:, None, None]
        page[y1:y2] = below + np.maximum(clean[y1 - y0:] - below, 0) * fade
        pages.append(page)
    return pictures, shape, pages


def turned(w, h, angle, x, y, size, distance, tilt):
    a, r, points = np.deg2rad(angle), np.deg2rad(tilt), []
    for px, py in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)):
        k = distance / (distance - px * np.sin(a)) * size
        u, v = px * np.cos(a) * k, py * k
        points.append((x + u * np.cos(r) - v * np.sin(r), y + u * np.sin(r) + v * np.cos(r)))
    return cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), np.float32(points)).astype(np.float64)


def draw(frame, i, up, x, y, size=1., distance=900 * K, tilt=0., shadow=.55):
    """Draw card i into frame, centred on (x, y). up runs from 0, face down, to 1, face up."""
    pictures, shape, _ = parts()
    h, w = shape.shape
    face = up > .5
    warp = turned(w, h, (180 if face else 0) - 180 * up, x, y, size, distance, tilt)
    g = int(9 * K * size) + 1
    x0, y0 = max(0, int(x - w * size / 2 - 3 * g)), max(0, int(y - h * size / 2 - 2 * g))
    x1, y1 = min(frame.shape[1], int(x + w * size / 2 + 3 * g)), min(frame.shape[0], int(y + h * size / 2 + 4 * g))
    if x1 <= x0 or y1 <= y0:
        return
    f = .2  # the soft shadow does not need full size
    small = np.diag([f, f, 1.]) @ np.float64([[1, 0, -x0], [0, 1, g * .7 - y0], [0, 0, 1]]) @ warp
    dark = cv2.warpPerspective(shape, small, (int((x1 - x0) * f) + 1, int((y1 - y0) * f) + 1))
    dark = cv2.resize(cv2.GaussianBlur(dark, (0, 0), g * f * .75), (x1 - x0, y1 - y0)).astype(np.float32)[..., None] / 255
    part = frame[y0:y1, x0:x1]
    part[:] = (part * (1 - shadow * dark)).astype(part.dtype)

    here = np.float64([[1, 0, -x0], [0, 1, -y0], [0, 0, 1]]) @ warp
    card = pictures[i][int(face)]
    if size < .8:
        card = cv2.GaussianBlur(card, (0, 0), .45 / size)
    card = cv2.warpPerspective(card, here, (x1 - x0, y1 - y0), borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    light = 1 + .22 * np.sin(np.pi * np.clip(up, 0, 1)) * (1 if face else -1)
    alpha = cv2.warpPerspective(shape, here, (x1 - x0, y1 - y0)).astype(np.float32)[..., None] / 255
    part[:] = np.clip(part * (1 - alpha) + card * light * alpha, 0, 255).astype(part.dtype)


def page(up, glow):
    """The whole app page with each card turned by `up` and lit from behind by `glow`."""
    _, _, (before, after) = parts()
    done = float(np.mean(up))
    whole = cv2.addWeighted(before, 1 - done, after, done, 0)
    for i, (x, y) in enumerate(MIDDLES):
        x, y = x * K, y * K
        if glow[i] > .01:
            x0, x1, y0, y1 = max(0, int(x - 95 * K)), min(whole.shape[1], int(x + 95 * K)), max(0, int(y - 130 * K)), int(y + 130 * K)
            yy, xx = np.mgrid[y0:y1:10, x0:x1:10].astype(np.float32)
            d = ((xx - x) / (62 * K)) ** 2 + ((yy - y) / (92 * K)) ** 2
            light = cv2.resize(np.exp(-d ** 1.15) * np.clip(3.2 - 1.9 * d, 0, 1), (x1 - x0, y1 - y0))[..., None] * glow[i]
            part = whole[y0:y1, x0:x1]
            part[:] = np.clip(part + light * np.float32([52, 92, 140]), 0, 255)
        draw(whole, i, up[i], x, y, 1 + .05 * np.sin(np.pi * np.clip(up[i], 0, 1)))
    return whole


def turns(f, starts):
    return [app_ease(np.clip((f - s) / TURN, 0, 1)) if f > s else 0. for s in starts]


def glows(f, starts):
    def fade(x):
        x = float(np.clip(x, 0, 1))
        return x * x * (3 - 2 * x)
    return [fade((f - s) / 6) * (1 - .72 * fade((f - s - 14) / 26)) if f > s else 0. for s in starts]


def specks(frame, f, starts, middle, spread):
    """Gold dust leaves a card as it turns. middle(i) is card i's place in the frame."""
    for i, start in enumerate(starts):
        t = f - start
        if not 3 < t < 44:
            continue
        rng, (cx, cy) = np.random.default_rng(i + 7), middle(i)
        for _ in range(46):
            angle, far, size, life = rng.uniform(0, 6.283), rng.uniform(.55, 1.2), rng.uniform(1.5, 4.5), rng.uniform(.5, 1.)
            u = (t - 3) / (41 * life)
            if u >= 1:
                continue
            out = 1 - (1 - u) ** 2.4
            x = cx + np.cos(angle) * spread[0] * far * (.75 + .5 * out)
            y = cy + np.sin(angle) * spread[1] * far * (.75 + .4 * out) - 30 * u
            if not (0 < x < WIDTH and 0 < y < min(HEIGHT, frame.shape[0])):
                continue
            r = int(size * 3) + 2
            x0, y0 = max(0, int(x) - r), max(0, int(y) - r)
            part = frame[y0:int(y) + r + 1, x0:int(x) + r + 1]
            yy, xx = np.mgrid[y0:y0 + part.shape[0], x0:x0 + part.shape[1]]
            part += np.exp(-((xx - x) ** 2 + (yy - y) ** 2) / (size * size * 1.3))[..., None] * (1 - u) * .9 * np.float32([120, 205, 255])
    return frame
