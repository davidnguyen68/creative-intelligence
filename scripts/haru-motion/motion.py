"""Move the approved drawing the way the model's frames move.

No pixel of the model's picture is ever shown. Its frames only say where each
point of the character went, and the drawing itself is bent to follow, so the
face, outline and colours stay the approved ones. A blink or a new mouth shape
is lost with the model's picture; only movement carries over.
"""

import cv2
import numpy as np

# Model-frame pixels. At 5 a bounce that grew arms tore the drawing's sides;
# at 28 it stayed in one piece and only squashed and stretched.
SMOOTH = 28


def follow(frames, covers):
    """For each frame, how far every pixel is from where it was in the first one.

    A pixel p of frame i shows the first frame's point p + moves[i][p]. frames are
    the model's RGB pictures; covers say how much of each pixel is character. Each
    step is measured against the frame before, where the two look alike.
    """
    greys = [cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY) for frame in frames]
    grid = _grid(greys[0].shape)
    flow_of = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    moves = [np.zeros_like(grid)]
    for before, now, cover in zip(greys, greys[1:], covers[1:]):
        flow = flow_of.calc(now, before, None)
        # The flat backdrop has no movement of its own: pixels beside the character take the
        # character's, or an edge it has just left would be drawn a second time.
        weight = cover.astype(np.float32)
        spread = cv2.GaussianBlur(weight, (0, 0), SMOOTH)[..., None]
        flow = cv2.GaussianBlur(flow * weight[..., None], (0, 0), SMOOTH)
        flow = np.where(spread > 1e-3, flow / np.maximum(spread, 1e-3), 0).astype(np.float32)
        step = grid + flow
        moves.append(flow + cv2.remap(moves[-1], step[..., 0], step[..., 1], cv2.INTER_LINEAR,
                                      borderMode=cv2.BORDER_REPLICATE))
    return moves


def _grid(shape):
    return np.dstack(np.meshgrid(np.arange(shape[1], dtype=np.float32), np.arange(shape[0], dtype=np.float32)))


def scaled(move, size):
    """The same movement on a picture of another size, (width, height)."""
    height, width = move.shape[:2]
    factor = np.array((size[0] / width, size[1] / height), np.float32)
    return cv2.resize(move, size, interpolation=cv2.INTER_LINEAR) * factor


def bend(drawing, move):
    """The drawing as one frame shows it. An unmoved frame is the drawing, byte for byte."""
    if not move.any():
        return drawing.copy()
    alpha = drawing[..., 3:].astype(np.float32) / 255
    # Premultiplied, so transparent pixels cannot darken the outline.
    ink = np.dstack([drawing[..., :3] * alpha, alpha]).astype(np.float32)
    where = _grid(move.shape) + move
    ink = cv2.remap(ink, where[..., 0], where[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
    colour = ink[..., :3] / np.maximum(ink[..., 3:], 1e-3)
    return np.dstack([colour, ink[..., 3] * 255]).clip(0, 255).round().astype(np.uint8)


def stretched(move, cover):
    """Share of the character whose size or proportions change by about a third or more.

    Sliding and turning change neither.
    """
    across = np.gradient(move, axis=1)
    down = np.gradient(move, axis=0)
    a, b = 1 + across[..., 0], down[..., 0]
    c, d = across[..., 1], 1 + down[..., 1]
    area = a * d - b * c
    # The singular values of [[a, b], [c, d]]: the most and the least any direction is scaled.
    even, uneven = np.hypot(a + d, c - b) / 2, np.hypot(a - d, b + c) / 2
    bad = (area < 0.7) | (area > 1.4) | (even + uneven > 1.4 * (even - uneven))
    solid = cover > 0.5
    if not solid.any():
        return 1.0
    return float(bad[solid].mean())
