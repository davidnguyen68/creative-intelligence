"""Keep the approved art intact around a video model.

The model only ever sees one character drawing on a flat key colour: never the
board, buttons or captions. Its frames say how the character moved; what is
shown is the drawing itself, laid over the untouched game screen.
Images are uint8 NumPy arrays.
"""

import numpy as np
from PIL import Image

# name: (backdrop colour, the channels that are high in it)
KEYS = {'green': ((0, 190, 0), (1,)), 'blue': ((0, 40, 220), (2,)), 'magenta': ((220, 0, 220), (0, 2))}
# How far a key channel must lead the others before a pixel stops being solid.
SOLID = 24


def trim(rgba):
    """Crop a drawing to its visible pixels."""
    ys, xs = np.nonzero(rgba[..., 3] > 8)
    if not len(ys):
        raise ValueError('the drawing is empty')
    if (rgba[..., 3] > 247).mean() > 0.995:
        raise ValueError('the drawing needs a transparent background')
    return rgba[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def excess(rgb, key):
    high = KEYS[key][1]
    low = [c for c in range(3) if c not in high]
    rgb = rgb.astype(np.int16)
    return rgb[..., list(high)].min(-1) - rgb[..., low].max(-1)


def pick_key(rgba):
    """The backdrop the drawing shares least with, so its outline is read most reliably."""
    own = rgba[rgba[..., 3] > 200][:, :3]
    return min(KEYS, key=lambda key: (excess(own, key) > SOLID).mean())


def canvas_size(width, height, long_side, fill=0.72):
    """A frame around the drawing with room to move; the model needs multiples of 32."""
    scale = long_side * fill / max(width, height)
    return tuple(min(long_side, max(384, int(round(side * scale / fill / 32)) * 32))
                 for side in (width, height))


def start_frame(rgba, size, key, fill=0.72):
    """Return the model's first picture, the drawing's layer in it and where it sits.

    The drawing stands low in the frame so that a jump has headroom.
    """
    width, height = size
    scale = min(width * fill / rgba.shape[1], height * fill / rgba.shape[0])
    w, h = max(1, round(rgba.shape[1] * scale)), max(1, round(rgba.shape[0] * scale))
    x, y = (width - w) // 2, round((height - h) * 0.7)
    layer = _paste(rgba, (w, h), size, (x, y))
    flat = Image.new('RGBA', size, KEYS[key][0] + (255,))
    flat.alpha_composite(Image.fromarray(layer, 'RGBA'))
    return np.asarray(flat.convert('RGB')).copy(), layer, (x, y, w, h)


def _paste(rgba, figure, size, corner):
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    layer.paste(Image.fromarray(rgba, 'RGBA').resize(figure, Image.LANCZOS), corner)
    return np.asarray(layer).copy()


def stage(rgba, size, box, height):
    """The model's frame redrawn so the drawing stands height pixels tall, from the original art.

    Returns the layer and where the drawing's top left corner is in it. size and
    box are the model frame's, as start_frame gave them.
    """
    scale = height / box[3]
    figure = (max(1, round(rgba.shape[1] * height / rgba.shape[0])), max(1, round(height)))
    canvas = (round(size[0] * scale), round(size[1] * scale))
    corner = (round(box[0] * scale), round(box[1] * scale))
    return _paste(rgba, figure, canvas, corner), corner


def cover(rgb, key):
    """How much of each pixel of a model frame is character, from 0 to 1."""
    lead = excess(rgb, key).astype(np.float32)
    edge = np.concatenate([lead[0], lead[-1], lead[:, 0], lead[:, -1]])
    # The model shades the backdrop a little; judge "backdrop" from this frame's border.
    backdrop = max(float(np.median(edge)) * 0.6, SOLID * 2)
    return np.clip((backdrop - lead) / (backdrop - SOLID), 0, 1)


def over(screen, layer, origin):
    """Lay a layer over a game screen with its top left corner at origin.

    Screen pixels the layer does not cover stay exactly as they were.
    """
    x, y = origin
    out = screen[..., :3].copy()
    left, top = max(x, 0), max(y, 0)
    right, bottom = min(x + layer.shape[1], out.shape[1]), min(y + layer.shape[0], out.shape[0])
    if right > left and bottom > top:
        part = layer[top - y:bottom - y, left - x:right - x].astype(np.float32)
        alpha = part[..., 3:] / 255
        under = out[top:bottom, left:right]
        out[top:bottom, left:right] = (part[..., :3] * alpha + under * (1 - alpha)).round().astype(np.uint8)
    return out


def cut_off(layer, origin, screen):
    """Whether any solid part of the character falls outside the screen."""
    ys, xs = np.nonzero(layer[..., 3] > 127)
    xs, ys = xs + origin[0], ys + origin[1]
    return bool(len(xs) and (xs.min() < 0 or ys.min() < 0
                             or xs.max() >= screen.shape[1] or ys.max() >= screen.shape[0]))


def even(frame):
    """The MP4 needs even sides: repeat the last row or column rather than lose one."""
    return np.pad(frame, ((0, frame.shape[0] % 2), (0, frame.shape[1] % 2), (0, 0)), mode='edge')


def look(bent, cover):
    """The numbers for one frame: bent is the moved drawing at the model's size, cover the model's."""
    solid, model = bent[..., 3] > 127, cover > 0.5
    return {'follows': round(float((solid & model).sum() / max(1, (solid | model).sum())), 3),
            'leavesFrame': bool(solid[0].any() or solid[-1].any() or solid[:, 0].any() or solid[:, -1].any())}


# These judge how the drawing moved, not whether it looks right: a person still has to watch.
FAULTS = (
    # A calm clip measured 0.0, one that dragged the tail down 0.11, two bounces 0.56 and 0.67.
    ('the movement stretches the drawing', lambda row: row['stretched'] > 0.1),
    # The calm and tail clips measured 0.92 and up; the bounces, 0.86 and under.
    ("the drawing could not follow all of the model's movement", lambda row: row['follows'] < 0.9),
    ('character leaves the frame', lambda row: row['leavesFrame']),
    ('the screen edge cuts the character off', lambda row: row['cutOff']),
)


def flags(rows):
    found = []
    for fault, bad in FAULTS:
        frames = [index for index, row in enumerate(rows) if bad(row)]
        if frames:
            found.append({'fault': fault, 'frames': frames})
    return found
