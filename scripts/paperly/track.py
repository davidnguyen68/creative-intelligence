"""Follow the phone's green screen and the desk through the stock clip."""

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d

SIZE = (1080, 1920)


def read_clip(path):
    """The clip mirrored, so the arm enters from the right."""
    clip, frames = cv2.VideoCapture(str(path)), []
    while True:
        ok, frame = clip.read()
        if not ok:
            break
        frames.append(cv2.flip(frame, 1))
    if not frames:
        raise SystemExit(f'No frames in {path}')
    return np.array(frames)


def fit_line(points, horizontal):
    """Robust line y = m x + k, or x = m y + k for the upright edges."""
    a, b = points.T if horizontal else points.T[::-1]
    rng, best = np.random.default_rng(0), None
    for _ in range(300):
        i, j = rng.integers(0, len(a), 2)
        if abs(a[i] - a[j]) < 30:
            continue
        m = (b[j] - b[i]) / (a[j] - a[i])
        k = b[i] - m * a[i]
        score = (abs(b - m * a - k) < 1.0).sum()
        if best is None or score > best[0]:
            best = (score, m, k)
    _, m, k = best
    close = abs(b - m * a - k) < 1.2
    return np.polyfit(a[close], b[close], 1)


def crossing(line, backwards, level=60):
    values = line[::-1] if backwards else line
    k = np.argmax(values > level)
    if values[k] <= level or k == 0:
        return None
    at = k - 1 + (level - values[k - 1]) / (values[k] - values[k - 1])
    return len(line) - 1 - at if backwards else at


def screen_corners(frames):
    """Corners of the green screen in every frame: top left, top right, bottom right, bottom left."""
    quads = []
    for frame in frames:
        b, g, r = [frame[..., i].astype(np.float32) for i in range(3)]
        green = g - np.maximum(r, b)
        mask = cv2.morphologyEx((green > 45).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5)))
        _, labels, stats, _ = cv2.connectedComponentsWithStats(mask)
        inside = labels == 1 + stats[1:, 4].argmax()
        if quads:
            # The thumb changes the outline's bounding box, so later frames start from the last one.
            last = quads[-1]
            centre, down = last.mean(0), last[3] + last[2] - last[0] - last[1]
            sides = [np.hypot(*down) / 2,
                     np.hypot(*(last[1] - last[0])) / 2 + np.hypot(*(last[2] - last[3])) / 2]
        else:
            box = cv2.boxPoints(cv2.minAreaRect(np.argwhere(inside)[:, ::-1].astype(np.float32)))
            centre, edges = box.mean(0), [box[(t + 1) % 4] - box[t] for t in range(4)]
            sides = [np.hypot(*e) for e in edges]
            down = edges[int(np.argmax(sides))]
            down = down if down[1] > 0 else -down
        down = down / np.hypot(*down)
        turn = cv2.getRotationMatrix2D(tuple(map(float, centre)),
                                       -np.degrees(np.arctan2(down[0], down[1])), 1)
        turn[:, 2] += np.array([300, 500]) - centre
        upright = cv2.warpAffine(green, turn, (600, 1000), flags=cv2.INTER_CUBIC)
        w, h = min(sides), max(sides)
        x0, x1, y0, y1 = 300 - w / 2, 300 + w / 2, 500 - h / 2, 500 + h / 2

        def edge(steps, horizontal, low, high, backwards):
            points = []
            for t in map(int, steps):
                at = crossing(upright[low:high, t] if horizontal else upright[t, low:high], backwards)
                if at is not None:
                    points.append((t, low + at) if horizontal else (low + at, t))
            return fit_line(np.array(points, float), horizontal)

        rows = np.arange(y0 + 60, y1 - 60)
        # The notch interrupts the top edge, so only its two outer parts count.
        ears = np.r_[np.arange(x0 + 30, x0 + w * 0.17), np.arange(x1 - w * 0.17, x1 - 30)]
        left = edge(rows, False, int(x0 - 26), int(x0 + 30), False)
        right = edge(rows, False, int(x1 - 30), int(x1 + 26), True)
        bottom = edge(np.arange(x0 + 50, x1 - 50), True, int(y1 - 30), int(y1 + 26), True)
        top = edge(ears, True, int(y0 - 26), int(y0 + 30), False)

        def meet(upright_line, level_line):
            y = (level_line[0] * upright_line[1] + level_line[1]) / (1 - level_line[0] * upright_line[0])
            return upright_line[0] * y + upright_line[1], y

        quad = np.array([meet(left, top), meet(right, top), meet(right, bottom), meet(left, bottom)])
        back = cv2.invertAffineTransform(turn)
        quads.append(quad @ back[:, :2].T + back[:, 2])
    return np.array(quads)


def flow(a, b, points, window, levels):
    """Points that travel from a to b and come back to where they started."""
    options = dict(winSize=(window, window), maxLevel=levels)
    there, s1, _ = cv2.calcOpticalFlowPyrLK(a, b, points, None, **options)
    back, s2, _ = cv2.calcOpticalFlowPyrLK(b, a, there, None, **options)
    good = (s1[:, 0] > 0) & (s2[:, 0] > 0) & (np.hypot(*(back - points)[:, 0].T) < 0.4)
    return there, good


def hand_motion(frames):
    """First estimate of the camera's motion, from the hand resting on the desk."""
    contrast = cv2.createCLAHE(6, (12, 12))
    grey = [contrast.apply(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY)) for f in frames]
    mask = np.zeros(SIZE[::-1], np.uint8)
    mask[830:1500, 0:330] = 255
    mask[1000:1650, 330:560] = 255
    motion = [np.eye(3)]
    for a, b in zip(grey, grey[1:]):
        points = cv2.goodFeaturesToTrack(a, 500, 0.005, 7, mask=mask)
        moved, good = flow(a, b, points, 31, 3)
        step, _ = cv2.estimateAffinePartial2D(points[good], moved[good], ransacReprojThreshold=0.8)
        motion.append(np.vstack([step, [0, 0, 1]]) @ motion[-1])
    return np.array(motion)


def desk_motion(frames):
    """Desk position in every frame relative to the first, locked to specks in the white desk."""
    start, count = hand_motion(frames), len(frames)

    def specks(i, position):
        grey = cv2.cvtColor(frames[i], cv2.COLOR_BGR2GRAY).astype(np.float32)
        grey = grey - cv2.GaussianBlur(grey, (0, 0), 10)
        grey = cv2.GaussianBlur(np.clip(grey, -10, 10), (0, 0), 1.6)
        flat = cv2.warpPerspective(grey, np.linalg.inv(position), SIZE)
        return np.clip(flat * 14 + 128, 0, 255).astype(np.uint8)

    mask = np.zeros(SIZE[::-1], np.uint8)
    for area in ([[330, 880], [1040, 860], [1040, 1150], [700, 1350], [520, 1560], [230, 1650],
                  [215, 1450], [330, 1200]],
                 [[20, 400], [180, 520], [200, 800], [20, 830]]):
        cv2.fillPoly(mask, [np.array(area)], 255)
    mask[20:230, 60:760] = 255
    reference = np.mean([specks(i, start[i]).astype(np.float32) for i in range(12)], 0).astype(np.uint8)
    points = cv2.goodFeaturesToTrack(reference, 120, 0.06, 14, mask=mask)
    fix = np.repeat(np.eye(3)[None], count, 0)
    for reach, error in ((30, 2.5), (8, 1.5), (4, 1)):
        found = []
        for i in range(count):
            moved, good = flow(reference, specks(i, start[i] @ fix[i]), points, 27, 2)
            good &= np.hypot(*(moved - points)[:, 0].T) < reach
            found.append((points[good, 0], moved[good, 0]))
        better = []
        for i in range(count):
            # One frame shows too few specks for a steady fit; thirteen neighbours do.
            near = found[max(0, i - 6):min(count, i + 7)]
            step, _ = cv2.estimateAffinePartial2D(np.concatenate([a for a, _ in near]),
                                                  np.concatenate([b for _, b in near]),
                                                  ransacReprojThreshold=error)
            better.append(fix[i] @ np.vstack([step, [0, 0, 1]]))
        fix = gaussian_filter1d(np.array(better), 4, axis=0, mode='nearest')
    return gaussian_filter1d(start @ fix, 0.8, axis=0, mode='nearest')
