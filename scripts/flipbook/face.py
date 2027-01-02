"""A face on another body: one drawing's eyes, brows and mouth laid on another drawing, or its own brows turned.

Every feature is the studio's pixels; only the plain fur behind the old face is filled in. haru.py says which
drawings and where; nothing is saved, the picture is put together when the drawing is loaded.
"""
import math

import cv2
import numpy as np


def _disc(n):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))


def _read(path):
    img = cv2.imread(str(path), -1)
    if img is None:
        raise FileNotFoundError(path)
    return img


def _feature(a, outlines, cut, smallest):
    """The drawn parts that lie inside the outlines, filled. cut: take what the outline holds of a line that leaves it."""
    ink = ((a[:, :, :3].min(2) < 205) & (a[:, :, 3] > 128)).astype(np.uint8)
    m = np.zeros(ink.shape, np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(ink)
    total = stats[1:, cv2.CC_STAT_AREA]
    for outline in outlines:
        area = np.zeros_like(ink)
        cv2.fillPoly(area, [np.array(outline, np.int32)], 1)
        inside = np.bincount(labels[area > 0], minlength=n)[1:]
        whole = 1 + np.flatnonzero((inside > .6 * total) & (total > smallest))
        part = np.isin(labels, whole).astype(np.uint8)
        if cut or not len(whole):
            part = ink & area
        cv2.drawContours(m, cv2.findContours(part, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0], -1, 1, -1)
    return m


def _bare(a, m, grow=21):
    """The drawing with the marked parts gone, and the plain fur that was filled in everywhere a line was."""
    wide, c = cv2.dilate(m, _disc(grow)), a[:, :, :3]
    ink = cv2.dilate(((c.min(2) < 190) | (a[:, :, 3] < 250)).astype(np.uint8), _disc(9))
    hole = np.maximum(wide, ink)
    small = cv2.inpaint(cv2.resize(c, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA),
                        (cv2.resize(hole.astype(np.float32), None, fx=.25, fy=.25) > .01).astype(np.uint8), 5, cv2.INPAINT_TELEA)
    fur = cv2.GaussianBlur(cv2.resize(small, c.shape[1::-1], interpolation=cv2.INTER_CUBIC), (0, 0), 7).astype(np.float32)
    other = cv2.dilate((c.min(2) < 190).astype(np.uint8) & (1 - cv2.dilate(m, _disc(7))), _disc(7))
    w = np.clip(cv2.GaussianBlur((wide & (1 - other)).astype(np.float32), (0, 0), 2), 0, 1)[..., None]
    out = a.astype(np.float32)
    out[:, :, :3] = out[:, :, :3] * (1 - w) + fur * w
    return out, fur


def _lay(base, a, outlines, move, soft):
    """Lay the parts of drawing a inside the outlines on base, as how much darker or redder than its fur they are."""
    m = _feature(a, outlines, False, 300)
    round_ = np.zeros_like(m)  # blush: a soft patch with no line round it
    for x, y, rx, ry in soft:
        cv2.ellipse(round_, (x, y), (rx, ry), 0, 0, 360, 1, -1)
    both = np.maximum(m, round_)
    _, fur = _bare(a, both)
    w = cv2.GaussianBlur(cv2.dilate(m, _disc(13)).astype(np.float32), (0, 0), 2)
    other = cv2.dilate((a[:, :, :3].min(2) < 170).astype(np.uint8) & (1 - cv2.dilate(both, _disc(3))), _disc(5))  # not its neighbours
    w = w * (1 - np.clip(cv2.GaussianBlur(other.astype(np.float32), (0, 0), 1), 0, 1))
    if soft:
        w = np.maximum(w, cv2.GaussianBlur(round_.astype(np.float32), (0, 0), 9) * (1 - other))
    q = np.clip(a[:, :, :3].astype(np.float32) / np.maximum(fur, 1), 0, 1.25)
    q = cv2.warpAffine(1 + (q - 1) * w[..., None], move, base.shape[1::-1], flags=cv2.INTER_CUBIC, borderValue=(1, 1, 1))
    out = base.copy()
    out[:, :, :3] = np.clip(out[:, :, :3] * q, 0, 255)
    return out


def compose(folder, face):
    """The picture a recipe describes, from the drawings in folder (see face() and brows() in haru.py)."""
    base, donor = _read(folder / f'{face["on"]}.png'), _read(folder / f'{face["of"]}.png')
    o, _ = _bare(base, _feature(base, face['erase'], face['cut'], 40))
    for outlines, (ax, ay), (bx, by), size, angle in face['lay']:
        c, s = size * math.cos(angle), size * math.sin(angle)
        move = np.float32([[c, -s, bx - c * ax + s * ay], [s, c, by - s * ax - c * ay]])
        o = _lay(o, donor, outlines, move, face['soft'])
    return np.clip(o, 0, 255).astype(np.uint8)
