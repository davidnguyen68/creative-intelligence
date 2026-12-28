"""Small drawing helpers shared by the scenes. Pictures are float32 BGR from 0 to 255."""

import cv2
import numpy as np

WIDTH, HEIGHT, FPS = 1080, 1920, 25


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def ease_out(x):
    return 1 - (1 - np.clip(x, 0, 1)) ** 3


def overshoot(x):
    """Grow from 0 to 1, passing 1 a little before settling."""
    x = np.clip(x, 0, 1) - 1
    return 1 + 2.2 * x ** 3 + 1.2 * x ** 2


def over(picture, layer, opacity=1):
    alpha = layer[..., 3:] / 255 * opacity
    return picture * (1 - alpha) + layer[..., :3] * alpha


def scaled(layer, size, centre):
    turn = cv2.getRotationMatrix2D(centre, 0, max(.02, size))
    return cv2.warpAffine(layer, turn, (layer.shape[1], layer.shape[0]), flags=cv2.INTER_LINEAR)


def rounded(shape, left, top, right, bottom, radius):
    """A filled rounded rectangle, 0 to 1, with its edges included."""
    mask = np.zeros(shape, np.uint8)
    cv2.rectangle(mask, (left + radius, top), (right - radius, bottom), 255, -1)
    cv2.rectangle(mask, (left, top + radius), (right, bottom - radius), 255, -1)
    for x in (left + radius, right - radius):
        for y in (top + radius, bottom - radius):
            cv2.circle(mask, (x, y), radius, 255, -1, cv2.LINE_AA)
    return mask.astype(np.float32) / 255


def ring(shape, centre, radius, progress):
    """A thin circle that fades as `progress` goes from 0 to 1."""
    mask = np.zeros(shape, np.float32)
    cv2.circle(mask, centre, int(radius), 1, 7, cv2.LINE_AA)
    return (mask * (1 - progress))[..., None]
