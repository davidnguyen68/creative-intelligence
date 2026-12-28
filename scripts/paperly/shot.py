"""One frame of the desk shot: the real clip, a letter laid on its desk, app screens on its phone."""

import cv2
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter1d

from track import SIZE

FPS = 25
UNIT = np.float32([[0, 0], [1, 0], [1, 1], [0, 1]])
# From pixels of the straight-on screen picture to screen units, with a margin of 30 pixels.
RASTER = np.array([[1 / 600, 0, -0.05], [0, 1 / 1280, -30 / 1280], [0, 0, 1]])
LUMA = np.array([0.0722, 0.7152, 0.2126], np.float32)
# (film second, clip frame). Only this end of the clip keeps the thumb off the screen, so it plays
# slowly backwards and then forwards again, until just before the thumb lifts.
TIMES = [(0, 199), (5.3, 135), (10.6, 181), (11.2, 183)]
ENTER, SETTLED = 1.08, 1.62
FIRST_SCREEN, LAST_SCREEN = 26, 275
# Where the letter lies on the first clip frame's desk: under the phone, as when somebody scans it.
CENTRE, WIDTH, HEIGHT, ANGLE = (530, 610), 600, 735, -17.5
# The arm is drawn larger than the desk around it, as if the phone were held up over the letter.
LIFT = 1.10


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(image, sigma):
    out = cv2.GaussianBlur(image, (0, 0), sigma)
    return out if out.ndim == image.ndim else out[..., None]


def grow(mask, size):
    return cv2.dilate(mask, np.ones((size, size)))


def shrink(mask, size):
    return cv2.erode(mask, np.ones((size, size)))


def to_light(image):
    return np.power(image / 255.0, 2.2)


def to_screen(light):
    return np.power(np.clip(light, 0, 1), 1 / 2.2) * 255


def rounded(left, top, right, bottom, radius, aspect=2.165, steps=14):
    points, tall = [], radius / aspect
    for cx, cy, start in ((right - radius, top + tall, -90), (right - radius, bottom - tall, 0),
                          (left + radius, bottom - tall, 90), (left + radius, top + tall, 180)):
        for k in range(steps + 1):
            w = np.radians(start + 90 * k / steps)
            points.append((cx + radius * np.cos(w), cy + tall * np.sin(w)))
    return np.array(points, np.float32)


def fill(quad, outline):
    """Soft mask of an outline given in screen units, on the phone's tracked quad."""
    place = cv2.getPerspectiveTransform(UNIT, quad.astype(np.float32))
    points = cv2.perspectiveTransform(outline[None], place)[0]
    mask = np.zeros(SIZE[::-1], np.uint8)
    cv2.fillPoly(mask, [np.round(points * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return mask / 255.0


def screen_mask(quad, pad=0.0):
    return fill(quad, rounded(-pad, -pad / 2, 1 + pad, 1 + pad / 2, 0.135))


def spread(colour, core):
    """The colour of the core carried outwards, for edges whose own colour is mixed with the background."""
    carried = total = 0
    for sigma in (3, 7, 16):
        carried = carried + blur(colour * core[..., None], sigma) * 10.0 ** (3 - sigma)
        total = total + blur(core, sigma)[..., None] * 10.0 ** (3 - sigma)
    return carried / np.maximum(total, 1e-30)


def drop_small(mask, area, value):
    _, labels, stats, _ = cv2.connectedComponentsWithStats(((mask > 0.5) == (value == 0)).astype(np.uint8))
    for j in range(1, len(stats)):
        if stats[j, 4] < area:
            mask[labels == j] = value


def matte(frame, quad):
    """Hands, sleeves and phone against the white desk, found by colour."""
    light, a, b = [blur(c, 1.2) for c in cv2.split(cv2.cvtColor(frame.astype(np.float32) / 255,
                                                                cv2.COLOR_BGR2LAB))]
    y, x = np.arange(1920)[:, None], np.arange(1080)[None]
    # Under the palm the desk is in warm shadow, so skin needs a stricter rule there.
    palm = (y > quad[2, 1] - 12) & (y < 930)
    skin = np.where(palm, smooth(a, 10.5, 13),
                    np.where(y < 930, smooth(a + 0.35 * b, 7.2, 11.5), smooth(a, 7.8, 10.5)))
    cloth = np.maximum(smooth(b, 9.3, 11) * smooth(72 - light, 0, 5) * (x > 860) * (y > 530),
                       smooth(b, 10, 13) * smooth(72 - light, 0, 8) * (y > 1150))
    dark = smooth(46 - light, 0, 10) * (1 - palm)
    mask = np.maximum(np.maximum(skin, cloth), dark)
    drop_small(mask, 900, 0)
    drop_small(mask, 700, 1)
    mask = np.maximum(mask, fill(quad, rounded(-0.066, -0.022, 1.05, 1.036, 0.2)))
    return np.clip(blur(mask, 0.9) * 1.15 - 0.075, 0, 1)


def split(frame, quad):
    """Two mattes: the arm with the phone, and the hand resting on the desk."""
    mask = matte(frame, quad)
    _, labels = cv2.connectedComponents((mask > 0.35).astype(np.uint8))
    cx, cy = quad.mean(0).astype(int)
    arm = grow((labels == labels[cy, cx]).astype(np.uint8), 9)
    arm[:870, 400:] = 1
    arm[870:930, 700:] = 1
    return (mask * arm).astype(np.float32), (mask * (1 - arm)).astype(np.float32)


def close_wrist(arm, frame, quad):
    """Colour alone leaves holes in wrist and sleeve and a ragged lower side: draw that side as a curve."""
    red = blur(cv2.cvtColor(frame.astype(np.float32) / 255, cv2.COLOR_BGR2LAB)[..., 1], 1.2)
    corner = quad[2]
    columns = np.arange(int(corner[0]) - 95, int(corner[0]) + 90, 3)
    low = np.array([700 + np.nonzero(red[700:900, x] > 12)[0].max(initial=0) for x in columns], float)
    keep = np.ones(len(columns), bool)
    for _ in range(5):
        fit = np.polyfit((columns[keep] - corner[0]) / 100, low[keep], 3)
        error = abs(np.polyval(fit, (columns - corner[0]) / 100) - low)
        keep = error < max(2.5, np.percentile(error, 50))
    y, x = np.arange(1920, dtype=np.float32)[:, None], np.arange(1080, dtype=np.float32)[None]
    side = np.polyval(fit, np.minimum(x - corner[0], 95) / 100)
    slope = (quad[2, 1] - quad[3, 1]) / (quad[2, 0] - quad[3, 0])
    under = smooth(x, corner[0] - 125, corner[0] - 105) * (y > corner[1] + slope * (x - corner[0]) + 4)
    arm = arm * (1 - under) + smooth(side - y, -1.0, 1.6) * under
    arm = np.maximum(arm, fill(quad, rounded(-0.066, -0.022, 1.05, 1.036, 0.2)))
    _, labels, stats, _ = cv2.connectedComponentsWithStats((arm < 0.5).astype(np.uint8))
    for j in range(1, len(stats)):
        if stats[j, 1] > 5 and stats[j, 1] + stats[j, 3] < 1900 and stats[j, 0] > corner[0]:
            arm[labels == j] = 1
    inner = shrink((cv2.morphologyEx((arm > 0.5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((15, 15)))), 17)
    return np.maximum(arm, inner * (x > corner[0] + 20)).astype(np.float32)


def surface(x, y):
    x, y = x / 1000 - 0.5, y / 1000 - 0.9
    return np.stack([np.ones_like(x), x, y, x * x, x * y, y * y, x**3, x * x * y, x * y * y, y**3], -1)


def grade(light):
    light = light * 1.36
    light = light / (1 + 0.20 * light * light) ** 0.5
    grey = (light @ LUMA)[..., None]
    return np.maximum(grey + (light - grey) * 1.10, 0) * np.array([0.985, 1, 1.012], np.float32)


class Desk:
    def __init__(self, frames, quads, desk, letter, screens, finger):
        self.frames, self.desk, self.screens, self.finger = frames, desk, screens, finger
        self.quads = gaussian_filter1d(quads, 0.7, axis=0, mode='nearest')
        self.clip_time = PchipInterpolator(*zip(*TIMES))
        self.set_letter(letter)
        self.clean = self.fit_clean_desk()
        self.outline = self.trace_screen()

    def trace_screen(self):
        """Soft mask of the phone's screen seen straight on, notch included, averaged over the used frames."""
        total = 0
        for i in range(TIMES[1][1], TIMES[0][1], 3):
            b, g, r = cv2.split(np.array(self.frames[i]).astype(np.float32))
            place = cv2.getPerspectiveTransform(UNIT, self.quads[i].astype(np.float32)) @ RASTER
            total = total + cv2.warpPerspective(g - np.maximum(r, b), place, (660, 1340),
                                                flags=cv2.INTER_CUBIC | cv2.WARP_INVERSE_MAP)
        share = blur(total / np.median(total[300:1000, 100:560]), 1.5)
        return smooth(share, 0.34, 0.66).astype(np.float32)

    def set_letter(self, image):
        """The letter as how much light it returns: 1 for paper, less for ink, with two soft folds."""
        image = image[:3120]
        h, w = image.shape[:2]
        paper = to_light(image.astype(np.float32))
        paper = paper / np.percentile(paper.reshape(-1, 3), 80, axis=0)
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        folds = np.ones((h, w), np.float32)
        for at, side in ((h * 0.335, 1), (h * 0.668, -1)):
            d = yy - at - 6 * np.sin(xx / 420)
            folds *= (1 + side * 0.035 * np.tanh(d / 60) * np.exp(-((d / 420) ** 2))
                      - 0.05 * np.exp(-((d / 7) ** 2)))
        folds *= 1 + 0.012 * np.sin(xx / 610 + yy / 900)
        paper = np.clip(paper * folds[..., None] * np.array([1.085, 1.125, 1.15], np.float32), 0, 1.2)
        self.letters = [paper] + [cv2.resize(paper, (w // k, h // k), interpolation=cv2.INTER_AREA)
                                  for k in (2, 3, 4)]
        turn = np.radians(ANGLE)
        across = np.array([np.cos(turn), np.sin(turn)]) * WIDTH / 2
        down = np.array([-np.sin(turn), np.cos(turn)]) * HEIGHT / 2
        c, far, near = np.array(CENTRE, float), 0.955, 1.045
        self.corners = np.array([c - across * far - down, c + across * far - down,
                                 c + across * near + down, c - across * near + down], np.float32)
        self.place = cv2.getPerspectiveTransform(np.float32([[0, 0], [w, 0], [w, h], [0, h]]), self.corners)

    def fit_clean_desk(self):
        """A smooth surface through the unshadowed desk, in the first frame's desk position."""
        at, colour = [], []
        for k in range(0, len(self.frames), 12):
            frame = np.array(self.frames[k])
            free = grow((matte(frame, self.quads[k]) > 0.03).astype(np.uint8), 41) == 0
            lab = blur(cv2.cvtColor(frame.astype(np.float32) / 255, cv2.COLOR_BGR2LAB), 6)
            free &= (lab[..., 2] < 0.9) & (lab[..., 0] > 73.5)
            free[1450:] = False
            free[:, 1000:] = False
            ys, xs = [9 * v for v in np.nonzero(free[::9, ::9])]
            p = np.linalg.inv(self.desk[k]) @ np.stack([xs, ys, np.ones(len(xs))])
            at.append(surface(p[0], p[1]))
            seen = to_light(blur(frame, 3).astype(np.float32))[ys, xs]
            colour.append(np.log(np.maximum(seen, 1e-3)))
        return np.linalg.lstsq(np.concatenate(at), np.concatenate(colour), rcond=None)[0]

    def clean_desk(self, position, n):
        """The empty desk in light, for a desk position given in film pixels."""
        gy, gx = np.mgrid[0:1920:8, 0:1080:8].astype(np.float64)
        p = np.linalg.inv(position) @ np.stack([gx.ravel(), gy.ravel(), np.ones(gx.size)])
        light = np.exp(surface(p[0], p[1]) @ self.clean).reshape(*gx.shape, 3)
        light = cv2.resize(light.astype(np.float32), SIZE, interpolation=cv2.INTER_LINEAR)
        grain = np.random.default_rng(n * 7).normal(0, 1, (1920, 1080)).astype(np.float32)
        return light * (1 + blur(grain, 1.2) * 0.018)[..., None]

    def clip_frame(self, n):
        """The nearest clip frame, moved to the in-between camera position so slow parts do not step."""
        at = float(self.clip_time(n / FPS))
        k, j = int(round(at)), int(np.floor(at))
        position = self.desk[j] * (1 - at + j) + self.desk[min(j + 1, len(self.desk) - 1)] * (at - j)
        move = position @ np.linalg.inv(self.desk[k])
        frame = np.array(self.frames[k])
        if abs(at - k) > 0.02:
            frame = cv2.warpAffine(frame, move[:2], SIZE, flags=cv2.INTER_LANCZOS4,
                                   borderMode=cv2.BORDER_REPLICATE)
        return frame, (np.c_[self.quads[k], np.ones(4)] @ move.T)[:, :2], position

    def reflect(self, position, view):
        """What the desk returns once the letter lies on it, its own soft shadow included."""
        moved = view @ position
        scale = np.sqrt(abs(np.linalg.det(moved[:2, :2]))) * WIDTH / self.letters[0].shape[1]
        paper = self.letters[min(max(1, int(round(1 / scale))), 4) - 1]
        h, w = paper.shape[:2]
        full_h, full_w = self.letters[0].shape[:2]
        place = moved @ self.place @ np.diag([full_w / w, full_h / h, 1])
        drawn = cv2.warpPerspective(paper, place, SIZE, flags=cv2.INTER_LINEAR,
                                    borderMode=cv2.BORDER_REPLICATE)
        cover = cv2.warpPerspective(np.ones((h, w), np.float32), place, SIZE, flags=cv2.INTER_LINEAR)
        z = np.linalg.norm(view[:2, 0])

        def shadow(dx, dy, soft):
            return blur(cv2.warpAffine(cover, np.float32([[1, 0, dx * z], [0, 1, dy * z]]), SIZE), soft * z)

        bare = np.float32(0.80) * (1 - 0.20 * shadow(-3, 4, 3.2) - 0.14 * shadow(-8, 11, 13))[..., None]
        cover = cover[..., None]
        return blur(bare * (1 - cover) + drawn * cover, 0.55 * z)

    def arm(self, frame, quad, position):
        """The arm's matte and the shadow it throws, filled in where the arm itself hides it."""
        light = to_light(frame.astype(np.float32))
        arm, rest = split(frame, quad)
        arm = close_wrist(arm, frame, quad)
        plate = self.clean_desk(position, 0)
        rows = np.arange(1920, dtype=np.float32)[:, None] * np.ones((1, 1080), np.float32)
        use = (1 - smooth(rows, 885, 985)) * (1 - blur(grow((rest > 0.2).astype(np.float32), 25), 9))
        use = np.maximum(use, grow(arm, 7))[..., None]
        seen = (1 - grow(arm, 5))[..., None]
        grey = ((light / np.maximum(plate, 1e-4)) @ LUMA)[..., None]
        # A lifted hand leaves no dark contact line, so the shadow has a floor.
        grey = np.clip(grey, 0.52, 1.02)
        under = spread(np.repeat(grey, 3, 2), seen[..., 0])[..., :1]
        shade = blur(grey * seen + np.clip(under, 0.52, 1.02) * (1 - seen), 2.2)
        return arm, (shade * use + (1 - use)).astype(np.float32)

    def phone(self, frame, quad, n, view):
        """Arm and phone in light, the green screen replaced: pixel = k * green + (1 - k) * bezel."""
        f = enlarge(frame.astype(np.float32), view)
        quad = cv2.perspectiveTransform(quad[None].astype(np.float32), view)[0]
        b, g, r = cv2.split(f)
        excess = g - np.maximum(r, b)
        inside = screen_mask(quad, 0.02).astype(np.float32)
        gy, gx = np.mgrid[0:1920:12, 0:1080:12].astype(np.float64)

        def glow(x, y):
            return np.stack([np.ones_like(x), x / 1000, y / 1000, (y / 1000) ** 2], -1)

        ys, xs = [v[::97] for v in np.nonzero((excess > 75) & (screen_mask(quad, -0.05) > 0.9))]
        at, seen, keep = glow(xs * 1.0, ys * 1.0), f[ys, xs], np.ones(len(xs), bool)
        for limit in (30, 14, 8, 8):
            fit = np.linalg.lstsq(at[keep], seen[keep], rcond=None)[0]
            error = np.abs(at @ fit - seen).max(1)
            keep = error < max(limit, np.percentile(error, 40))
        green = cv2.resize((glow(gx, gy) @ fit).astype(np.float32), SIZE)
        k = blur(excess, 0.7) / (green[..., 1] - np.maximum(green[..., 0], green[..., 2]))
        k = np.clip((np.clip(k, 0, 1) - 0.05) / 0.80, 0, 1) * inside

        # Skin never carries this much green, nor a bezel this much magenta: take the spill out.
        b, g, r = cv2.split(np.maximum(f - k[..., None] * green, 0) * (1 - smooth(k, 0.9, 1))[..., None])
        near = np.clip(blur(grow(inside, 31), 4), 0, 1)
        disc = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19))
        rim = np.clip(blur(cv2.dilate((k > 0.3).astype(np.float32), disc), 2.5), 0, 1)
        rim = rim * smooth(r / np.maximum(1 - k, 0.15), 62, 95) * (1 - smooth(k, 0.9, 1))
        g = g * (1 - rim) + rim * np.minimum(g, 0.735 * r)
        b = b * (1 - rim) + rim * np.maximum(b, 0.60 * r)
        g = g * (1 - near) + near * np.minimum(g, 0.62 * r + 0.40 * b)
        magenta = near * np.clip(np.minimum(b, r) - g, 0, None)
        b, r = b - magenta, r - magenta

        # Soft edges take the colour from just inside the bezel: the camera's coarse
        # colour samples leave a dark rim there.
        band = grow((k > 0.02).astype(np.uint8), 5)
        body, soft = to_light(cv2.merge([b, g, r])), blur(band.astype(np.float32), 1.2)[..., None]
        body = body * (1 - soft) + spread(body, (1 - band).astype(np.float32)) * soft

        # In one frame the green steps along the border and the notch, so their averaged outline draws them.
        back = cv2.getPerspectiveTransform(quad.astype(np.float32), UNIT)
        height = cv2.perspectiveTransform(np.stack([gx, gy], -1).astype(np.float32).reshape(1, -1, 2), back)
        height = cv2.resize(height.reshape(*gx.shape, 2)[..., 1].astype(np.float32), SIZE)
        ring = np.clip(blur(grow(inside, 13) - shrink(inside, 19), 2) * 1.6, 0, 1)
        ring = np.maximum(ring, 1 - smooth(height, 0.06, 0.08))
        border = cv2.warpPerspective(self.outline, np.linalg.inv(back) @ RASTER, SIZE, flags=cv2.INTER_AREA)
        cover = (k * (1 - ring) + border * ring).astype(np.float32)[..., None]

        name = f'{min(max(n, FIRST_SCREEN), LAST_SCREEN):04d}.png'
        ui = cv2.imread(str(self.screens / name))
        if ui is None:
            raise SystemExit(f'Missing app screen {name}')
        # The browser blends the outermost pixels of a capture with the page behind it.
        ui = cv2.resize(ui[2:-3, 2:-4], (590, 1277), interpolation=cv2.INTER_AREA).astype(np.float32)
        place = cv2.getPerspectiveTransform(np.float32([[0, 0], [590, 0], [590, 1277], [0, 1277]]),
                                            quad.astype(np.float32))
        lit = cv2.warpPerspective(to_light(ui), place, SIZE, flags=cv2.INTER_LINEAR,
                                  borderMode=cv2.BORDER_REPLICATE)
        lit = blur(lit, 0.55) * np.array([0.80, 0.80, 0.82], np.float32) + 0.0035
        return np.where(cover > 0.98, 0, body) * (1 - cover) + lit * cover

    def frame(self, n):
        t = n / FPS
        view = camera(t)
        frame, quad, position = self.clip_frame(n)
        desk = self.clean_desk(view @ position, n) * self.reflect(position, view)
        if t >= ENTER:
            c = quad.mean(0)
            held = view @ np.array([[LIFT, 0, c[0] * (1 - LIFT)], [0, LIFT, c[1] * (1 - LIFT)], [0, 0, 1]])
            desk = self.add_phone(desk, frame, quad, position, n, held)
        out = np.clip(to_screen(grade(desk)), 0, 255)
        return np.clip(out + 0.35 * (out - blur(out, 1.6)), 0, 255).astype(np.uint8)

    def add_phone(self, desk, frame, quad, position, n, view):
        t = n / FPS
        arm, shade = self.arm(frame, quad, position)
        arm = np.clip(enlarge(arm, view), 0, 1)[..., None]
        # Held higher, the phone throws a wider and softer shadow a little further off.
        shade = enlarge(shade, view)
        off = cv2.warpAffine(shade, np.float32([[1, 0, -16], [0, 1, 26]]), SIZE, borderMode=cv2.BORDER_REPLICATE)
        shade = np.clip(blur(np.minimum(blur(shade, 4), blur(off, 9)), 3), 0, 1.02)[..., None]
        phone = self.phone(frame, quad, n, view) * arm

        def away(s):
            return (1 - np.clip((s - ENTER) / (SETTLED - ENTER), 0, 1)) ** 3

        if max(away(t + 0.5 / FPS), away(t - 0.5 / FPS)) <= 1e-4:
            quad = cv2.perspectiveTransform(quad[None].astype(np.float32), view)[0]
            return self.finger.over(desk * shade * (1 - arm) + phone, t, quad, arm[..., 0])
        # The clip's left border must not travel over the page as an edge in the shadow.
        edge = 1 - smooth(np.arange(1080, dtype=np.float32)[None, :, None], 40, 520)
        shade = 1 - (1 - shade) * (1 - min(away(t) * 8, 1) * edge)
        total, samples = 0, 33
        for j in range(samples):
            u = away(t + (j / (samples - 1) - 0.5) * 0.55 / FPS)
            move = cv2.getRotationMatrix2D((900, 900), -7 * u, 1)
            move[:, 2] += [1050 * u, 120 * u]

            def shift(image, outside):
                out = cv2.warpAffine(image, move, SIZE, flags=cv2.INTER_LINEAR,
                                     borderMode=cv2.BORDER_CONSTANT, borderValue=outside)
                return out if out.ndim == 3 else out[..., None]

            total = total + desk * shift(shade, (1, 1, 1)) * (1 - shift(arm, 0)) + shift(phone, 0)
        return total / samples


def camera(t):
    """Slow push towards the phone, then along with it as the hand moves left.

    Letter and screens are drawn at the final size, so they stay sharp.
    """
    p = float(smooth(t, 1.5, 8.2))
    z, x = 1.5 + 0.2 * p, 485 + 25 * p - 52 * float(smooth(t, 6.3, 9.6))
    return np.array([[z, 0, 540 - x * z], [0, z, 930 - 555 * z], [0, 0, 1.0]])


def enlarge(image, view):
    return cv2.warpAffine(image, view[:2], SIZE, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
