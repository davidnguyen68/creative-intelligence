"""A pose put together from whole parts of the studio's drawings. Parts only move and turn: nothing bends or
stretches while a clip plays, so a face stays exactly where the artist drew it.

haru.py says which drawings and where; nothing is saved, the parts are cut when the pose is loaded.
"""
import math

import cv2
import numpy as np

from draw import CH, CW, FX, FY, S
from face import _bare, _read


def _area(shape, outline):
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(outline, np.int32)], 1)
    return m


def _pre(a):
    out = a.astype(np.float32)
    out[:, :, :3] *= out[:, :, 3:] / 255
    return out


def _body(folder, part):
    """One drawing's body. main: without the loose marks beside it. fill: plain fur there. drop: cut away there."""
    a = _read(folder / f'{part["body"]}.png')
    if part.get('main'):
        _, labels, stats, _ = cv2.connectedComponentsWithStats((a[:, :, 3] > 20).astype(np.uint8))
        a[labels != 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])] = 0
    if 'fill' in part:
        a = np.clip(_bare(a, _area(a.shape, part['fill']), 9)[0], 0, 255).astype(np.uint8)
    if 'drop' in part:
        a[_area(a.shape, part['drop']) > 0, 3] = 0
    return _pre(a), (0, 0)


def _limb(folder, part):
    """What a drawing has inside `out`, with plain fur reaching in under the body, placed to leave `to` at `angle`."""
    a = _read(folder / f'{part["of"]}.png')
    out = _area(a.shape, part['out']) > 0
    cut = np.zeros_like(a)
    cut[out] = a[out]
    if 'ink' in part:  # only the drawn strokes
        cut[cut[:, :, :3].max(2) > part['ink'], 3] = 0
    if 'root' in part:
        under = (_area(a.shape, part['root']) > 0) & ~out
        fx, fy = part['fur']
        cut[under] = (*a[fy, fx][:3], 255)
    (jx, jy), (tx, ty), (x, y) = part['joint'], part['tip'], part['to']
    size = part['length'] / math.hypot(tx - jx, ty - jy)
    now = math.degrees(math.atan2(jy - ty, tx - jx))
    flip = np.eye(3)
    if part.get('mirror'):
        flip[0, 0], now = -1, 180 - now
    turn = np.eye(3)
    turn[:2] = cv2.getRotationMatrix2D((0, 0), part['angle'] - now, size)
    M = _shift(x, y) @ turn @ flip @ _shift(-jx, -jy)
    h, w = a.shape[:2]
    corners = (M @ np.array([[0, w, 0, w], [0, 0, h, h], [1, 1, 1, 1]], float))[:2]
    x0, y0 = np.floor(corners.min(1)).astype(int) - 2
    x1, y1 = np.ceil(corners.max(1)).astype(int) + 2
    q = cv2.warpAffine(_pre(cut), (_shift(-x0, -y0) @ M)[:2], (int(x1 - x0), int(y1 - y0)), flags=cv2.INTER_CUBIC)
    return np.clip(q, 0, 255), (x0, y0)


def _shift(x, y):
    return np.array([[1, 0, x], [0, 1, y], [0, 0, 1]], float)


def _spin(at, angle):
    """3x3: turn about `at`, counterclockwise as seen, by angle in radians."""
    M = np.eye(3)
    M[:2] = cv2.getRotationMatrix2D((float(at[0]), float(at[1])), math.degrees(angle), 1)
    return M


def _trim(img, corner):
    ys, xs = np.nonzero(img[:, :, 3] > 0)
    x0, y0 = max(0, xs.min() - 4), max(0, ys.min() - 4)
    return img[y0:ys.max() + 5, x0:xs.max() + 5], (corner[0] + x0, corner[1] + y0)


def load(folder, pose):
    """The parts of a pose, bottom first, as (description, premultiplied picture, its corner on the drawing)."""
    return [(part, *_trim(*(_body if 'body' in part else _limb)(folder, part))) for part in pose['parts']]


def motion(pose, part, p):
    """3x3: where the parts' shared drawing coordinates go for one part, before the pose is put on its canvas.

    p: the part's own name turns it about its joint (radians), name_jab slides it outwards (drawing pixels)."""
    M = np.eye(3)
    name = part.get('name')
    if 'to' in part:
        turned = p.get(name, 0)
        heading = math.radians(part['angle']) + turned
        slide = p.get(f'{name}_jab', 0)
        M = _shift(slide * math.cos(heading), -slide * math.sin(heading)) @ _spin(part['to'], turned)
    if 'tilt' in pose and name != 'marks':
        angle, at = pose['tilt']
        M = _spin(at, math.radians(angle)) @ M
    return M


def place(pose, p):
    """3x3: drawing coordinates to canvas pixels, as Drawing.draw places a drawing (lean turns about the feet)."""
    r, k = p.get('lean', 0), pose['k']
    stand = np.array([[math.cos(r), -math.sin(r), FX + p.get('x', 0)], [math.sin(r), math.cos(r), FY - p.get('up', 0)], [0, 0, 1]])
    return np.diag([S, S, 1]) @ stand @ np.diag([k, k, 1]) @ _shift(-pose['cx'], -pose['foot'])


class Rigid:
    """Drawn like a Drawing, from whole parts."""

    def __init__(self, pose, folder):
        self.P, self.parts = pose, []
        r = pose['k'] * S
        for part, img, (x, y) in load(folder, pose):
            small = cv2.resize(img, None, fx=r, fy=r, interpolation=cv2.INTER_AREA)
            self.parts.append((part, small, _shift(x, y) @ np.array([[1 / r, 0, .5 / r - .5], [0, 1 / r, .5 / r - .5], [0, 0, 1]])))

    def draw(self, p):
        W, H = int(CW * S), int(CH * S)
        o = np.zeros((H, W, 4), np.float32)
        stand = place(self.P, p)
        for part, img, unscale in self.parts:
            if part.get('name') == 'marks' and not p.get('marks', 1):
                continue
            M = stand @ motion(self.P, part, p) @ unscale
            q = np.clip(cv2.warpAffine(img, M[:2], (W, H), flags=cv2.INTER_CUBIC), 0, 255)
            o = q + o * (1 - q[:, :, 3:] / 255)
        al = np.clip(o[:, :, 3:], 0, 255)
        o = np.where(al > .5, np.clip(o[:, :, :3] * 255 / np.maximum(al, 1), 0, 255), 0)
        return np.concatenate([o, al], 2).astype(np.uint8)
