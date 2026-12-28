"""The clip of a hand and phone: its timing, the camera move, and our screen placed under the finger."""

import cv2
import numpy as np

from picture import HEIGHT, WIDTH, smooth

SCREEN_W, SCREEN_H = 989, 2148
SCREEN = np.float32([[0, 0], [SCREEN_W, 0], [SCREEN_W, SCREEN_H], [0, SCREEN_H]])
SHOTS = [(0, 160), (160, 222), (222, 300), (300, 353), (353, 384), (384, 500)]
TAP_SHOTS = (1, 2, 4)
FULL_FRAME = 46  # until here the animal fills the picture and the phone is not seen
LAST = 500
BLANK_FRAMES = (600, 615, 630, 645, 660)  # clip frames with no finger on the screen


def clip_frame(f):
    """Film frame -> clip frame. The finger presses at clip frame 94 (share), 40 (save) and 464 (watch)."""
    if f < 160:
        return 558 + round(max(0, f - FULL_FRAME) * .94)
    if f < 222:
        n = f - 160
        if n < 28:
            return min(66 + n, 94)
        return 94 if n < 33 else min(94 + round((n - 32) * 1.05), 126)
    if f < 300:
        n = f - 215
        if n < 27:
            return 1 + n
        return round(28 + (n - 27) * 12 / 18) if n < 45 else min(40 + n - 45, 66)
    if f < 353:
        return 612 + f - 300
    if f < 384:
        n = f - 353
        if n < 15:
            return 449 + n
        return 464 if n < 20 else round(464 - (n - 20) * 1.6)
    return max(561, 664 - (f - 384))  # before 561 the tapping finger comes back into the clip


def camera(f):
    """Zoom and vertical shift."""
    if f < 160:
        k = smooth((f - FULL_FRAME) / 32)
        return np.exp(np.log(2.46) * (1 - k) + np.log(1.34) * k) + .03 * smooth((f - 80) / 100), 158 * k
    if f < 222:
        return 1.38 + .05 * smooth((f - 160) / 62), 150
    if f < 300:
        return 1.38 + .05 * smooth((f - 222) / 60), 140
    if f < 353:
        return 1.50 + .04 * (f - 300) / 53, 190
    if f < 384:
        return 1.40 + .03 * (f - 353) / 31, 140
    return 1.50 + .05 * (f - 384) / 110, 190


def steady(path, spread=8):
    reach = np.arange(-3 * spread, 3 * spread + 1)
    weights = np.exp(-.5 * (reach / spread) ** 2)
    padded = np.pad(path, ((3 * spread,) * 2, (0, 0)), 'edge')
    return np.stack([np.convolve(padded[:, i], weights / weights.sum(), 'valid') for i in (0, 1)], 1)


def ellipse(size):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))


def finger(photo, mask, to_film):
    """Opacity and colour of the finger over the clip's white screen."""
    white = np.median(photo[mask > .99].reshape(-1, 3)[::37], 0)
    darker = (white - photo).max(2) * (mask > .6)
    alpha = np.zeros((HEIGHT, WIDTH), np.float32)
    skin = ((darker > 16) & (cv2.erode(mask, np.ones((9, 9))) > .95)).astype(np.uint8)
    skin = cv2.morphologyEx(skin, cv2.MORPH_OPEN, np.ones((3, 3)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(skin)
    to_screen = np.linalg.inv(to_film)
    keep = np.zeros_like(skin)
    for i in range(1, count):
        x, y, w, h, area = stats[i]
        if area < 250:
            continue
        # The finger always reaches in over the right edge; anything else is a reflection.
        side = to_screen @ np.array([x + w, y + h / 2, 1])
        side = side[:2] / side[2]
        if side[0] > SCREEN_W * .93 and SCREEN_H * .12 < side[1] < SCREEN_H * .99:
            keep[labels == i] = 1
    if not keep.any():
        return alpha, photo
    # The nail is as pale as the screen, so the outline is filled instead of trusting the colour inside it.
    outline, _ = cv2.findContours(cv2.morphologyEx(keep, cv2.MORPH_CLOSE, ellipse(31)),
                                  cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    filled = np.zeros_like(keep)
    cv2.drawContours(filled, outline, -1, 1, -1)
    core = cv2.GaussianBlur(cv2.erode(filled, ellipse(9)).astype(np.float32), (0, 0), 1.6)
    alpha = np.maximum(core, np.clip((darker - 5) / 42, 0, 1) * cv2.dilate(filled, np.ones((7, 7))))
    # Along the phone's edge the screen's own shade hides the skin, so the shape is carried across it.
    past = cv2.erode(filled, np.ones((5, 1), np.uint8))
    past = np.maximum.reduce([np.roll(past, k, 1) for k in range(0, 41, 4)])
    past = cv2.morphologyEx(past, cv2.MORPH_CLOSE, np.ones((1, 9), np.uint8))
    edge = (cv2.erode(mask, np.ones((25, 25))) < .99) & (mask > 0)
    edge &= np.arange(WIDTH)[None] > np.where(filled)[1].min() + 40
    alpha = np.maximum(alpha, cv2.GaussianBlur(past.astype(np.float32), (0, 0), 1.2) * edge)
    a = alpha[..., None]
    colour = np.where(a > .04, (photo - (1 - a) * white) / np.maximum(a, .04), photo)
    return alpha, np.minimum(np.clip(colour, 0, 255), photo * 1.02 + 2)


class Hand:
    def __init__(self, inputs):
        self.folder = inputs / 'hand'
        self.corners = np.load(inputs / 'corners.npy')
        self.frames = [clip_frame(f) for f in range(LAST)]
        middle = self.corners.mean(1)[[n - 1 for n in self.frames]]
        self.centre = np.concatenate([steady(middle[a:b]) for a, b in SHOTS])
        self.glass = self.screen_shape()

    def photo(self, n):
        return cv2.imread(str(self.folder / f'{n:04d}.jpg'))

    def screen_shape(self):
        """The visible part of the screen, without the rounded corners and the notch."""
        flat = []
        for n in BLANK_FRAMES:
            to_screen = cv2.getPerspectiveTransform(self.corners[n - 1].astype(np.float32), SCREEN)
            view = cv2.warpPerspective(self.photo(n), to_screen, (SCREEN_W, SCREEN_H), flags=cv2.INTER_CUBIC,
                                       borderMode=cv2.BORDER_REPLICATE)
            flat.append(view.astype(np.float32).min(2))
        light = np.median(flat, 0)
        light[SCREEN_H - 100:SCREEN_H - 20, 150:-150] = 220  # covers the clip's own navigation bar
        shape = np.clip((light - 60) / 120, 0, 1)
        shape[200:-200, 60:-60] = 1
        # Pale skin beyond a corner is as bright as the screen but not joined to its middle.
        _, labels = cv2.connectedComponents((shape > .03).astype(np.uint8))
        shape = np.where(labels == labels[SCREEN_H // 2, SCREEN_W // 2], shape, 0).astype(np.float32)
        return cv2.dilate(shape, np.ones((3, 3)))

    def view(self, f):
        """Matrix from the clip to the film, and from the flat screen to the film."""
        zoom, down = camera(f)
        x, y = self.centre[f]
        to_film = np.float64([[zoom, 0, WIDTH / 2 - zoom * x], [0, zoom, HEIGHT / 2 + down - zoom * y], [0, 0, 1]])
        corners = self.corners[self.frames[f] - 1].astype(np.float32)
        return to_film, to_film @ np.linalg.inv(cv2.getPerspectiveTransform(corners, SCREEN))

    def outline(self, f):
        """The screen's four corners in the film."""
        return cv2.perspectiveTransform(SCREEN[None], self.view(f)[1])[0]

    def frame(self, f, screen):
        size = (WIDTH, HEIGHT)
        from_clip, from_screen = self.view(f)
        photo = cv2.warpPerspective(self.photo(self.frames[f]).astype(np.float32), from_clip, size,
                                    flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        scale = np.linalg.norm(from_screen[:2, 0])
        if scale < .95:
            screen = cv2.GaussianBlur(screen, (0, 0), .38 / scale)
        content = cv2.warpPerspective(screen, from_screen, size, flags=cv2.INTER_LINEAR,
                                      borderMode=cv2.BORDER_REPLICATE) * .975 + 3
        mask = cv2.warpPerspective(self.glass, from_screen, size, flags=cv2.INTER_LINEAR)
        if f < FULL_FRAME + 14:  # the rounded corners and the notch fade in with the pull-back
            k = smooth((f - FULL_FRAME) / 10)
            whole = np.ones((SCREEN_H, SCREEN_W), np.float32)
            mask = mask * k + (1 - k) * cv2.warpPerspective(whole, from_screen, size, borderMode=cv2.BORDER_REPLICATE)
        if any(SHOTS[i][0] <= f < SHOTS[i][1] for i in TAP_SHOTS):
            alpha, colour = finger(photo, mask, from_screen)
            content = content * (1 - alpha[..., None]) + colour * alpha[..., None]
        return photo * (1 - mask[..., None]) + content * mask[..., None]
