"""Keep the approved art intact around a video model.

The model only ever sees one character drawing on a flat key colour: never the
board, buttons or captions. Its frames are keyed back to a transparent layer,
measured against the drawing, and laid over the untouched game screen.
Images are uint8 NumPy arrays.
"""

import numpy as np
from PIL import Image, ImageFilter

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
    """The backdrop the drawing shares least with, so keying cannot eat it."""
    own = rgba[rgba[..., 3] > 200][:, :3]
    return min(KEYS, key=lambda key: (excess(own, key) > SOLID).mean())


def canvas_size(width, height, long_side, fill=0.72):
    """A frame around the drawing with room to move; the model needs multiples of 32."""
    scale = long_side * fill / max(width, height)
    return tuple(min(long_side, max(384, int(round(side * scale / fill / 32)) * 32))
                 for side in (width, height))


def start_frame(rgba, size, key, fill=0.72):
    """Return the model's first picture and where the drawing sits in it.

    The drawing stands low in the frame so that a jump has headroom.
    """
    width, height = size
    scale = min(width * fill / rgba.shape[1], height * fill / rgba.shape[0])
    w, h = max(1, round(rgba.shape[1] * scale)), max(1, round(rgba.shape[0] * scale))
    x, y = (width - w) // 2, round((height - h) * 0.7)
    art = Image.fromarray(rgba, 'RGBA').resize((w, h), Image.LANCZOS)
    layer = Image.new('RGBA', size, (0, 0, 0, 0))
    layer.paste(art, (x, y))
    flat = Image.new('RGBA', size, KEYS[key][0] + (255,))
    flat.alpha_composite(layer)
    return np.asarray(flat.convert('RGB')).copy(), np.asarray(layer).copy(), (x, y, w, h)


def cut_out(rgb, key):
    """Turn a frame on the key colour back into a transparent layer."""
    lead = excess(rgb, key).astype(np.float32)
    edge = np.concatenate([lead[0], lead[-1], lead[:, 0], lead[:, -1]])
    # The model shades the backdrop a little; judge "backdrop" from this frame's border.
    backdrop = max(float(np.median(edge)) * 0.6, SOLID * 2)
    alpha = np.clip((backdrop - lead) / (backdrop - SOLID), 0, 1)
    out = rgb.astype(np.float32)
    high = KEYS[key][1]
    # Only next to the removed backdrop: further in, a colour is the drawing's own.
    rim = Image.fromarray(((alpha < 1) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
    spill = np.clip(excess(rgb, key), 0, None).astype(np.float32) * (np.asarray(rim) > 0)
    for channel in high:
        out[..., channel] -= spill
    return np.dstack([out.clip(0, 255), alpha * 255]).round().astype(np.uint8)


def _core(alpha, pixels=2):
    """Solid pixels away from the edge, where anti-aliasing cannot skew a measure."""
    mask = Image.fromarray(((alpha > 250) * 255).astype(np.uint8))
    return np.asarray(mask.filter(ImageFilter.MinFilter(pixels * 2 + 1))) > 0


def colour_fit(first, art):
    """Per-channel gain and offset that bring the model's first frame back to the drawing."""
    mask = _core(art[..., 3]) & _core(first[..., 3])
    if mask.sum() < 100:
        return [(1.0, 0.0)] * 3
    fits = []
    for channel in range(3):
        seen, want = first[mask, channel].astype(np.float64), art[mask, channel].astype(np.float64)
        spread = seen.var()
        gain = ((seen - seen.mean()) * (want - want.mean())).mean() / spread if spread > 1 else 1.0
        gain = float(np.clip(gain, 0.85, 1.18))
        fits.append((gain, float(np.clip(want.mean() - gain * seen.mean(), -24, 24))))
    return fits


def apply_fit(layer, fits):
    out = layer.astype(np.float32)
    for channel, (gain, offset) in enumerate(fits):
        out[..., channel] = out[..., channel] * gain + offset
    return out.clip(0, 255).round().astype(np.uint8)


def palette(art, colours=32):
    """The drawing's own colours, its soft shading included."""
    own = art[art[..., 3] > 200][:, :3]
    strip = Image.fromarray(own[None], 'RGB').quantize(colours, method=Image.Quantize.MEDIANCUT)
    table = np.asarray(strip.getpalette()[:colours * 3], np.float32).reshape(-1, 3)
    return table[sorted({index for _, index in strip.getcolors()})]


def foreign(layer, table, distance=40):
    """Share of the character painted in a colour the drawing does not have."""
    own = layer[_core(layer[..., 3])][:, :3].astype(np.float32)
    if not len(own):
        return 1.0
    nearest = np.full(len(own), np.inf, np.float32)
    for colour in table:
        nearest = np.minimum(nearest, ((own - colour) ** 2).sum(1))
    return float((nearest > distance ** 2).mean())


def overlap(solid, base):
    """Share of two outlines that coincide with their centres together, so a move does not count."""
    if not solid.any():
        return 0.0
    offset = np.mean(np.nonzero(base), axis=1) - np.mean(np.nonzero(solid), axis=1)
    moved = np.roll(solid, tuple(np.round(offset).astype(int)), (0, 1))
    return float((moved & base).sum() / (moved | base).sum())


def measure(layers, art):
    """Compare every frame with the drawing. Returns the numbers and what to look at.

    These catch new colours, a figure that changes size or pose and one leaving
    the frame. They cannot judge a face or a paw: a person still has to watch.
    """
    table = palette(art)
    mask = _core(art[..., 3]) & _core(layers[0][..., 3])
    first_error = float(np.abs(layers[0][mask, :3].astype(int) - art[mask, :3]).mean()) if mask.any() else 255.0
    base_colour = foreign(layers[0], table)
    base_area = max(1, int((layers[0][..., 3] > 127).sum()))
    frames, flags = [], []
    for index, layer in enumerate(layers):
        solid = layer[..., 3] > 127
        row = {'frame': index,
               'newColour': round(max(0.0, foreign(layer, table) - base_colour), 4),
               'area': round(float(solid.sum()) / base_area, 3),
               'overlap': round(overlap(solid, art[..., 3] > 127), 3),
               'leavesFrame': bool(solid[0].any() or solid[-1].any() or solid[:, 0].any() or solid[:, -1].any())}
        frames.append(row)
    for name, bad in (('colours the drawing does not have', lambda r: r['newColour'] > 0.04),
                      ('shape grows or shrinks', lambda r: not 0.75 <= r['area'] <= 1.3),
                      # Clips that held their pose measured 0.85 and up; a cat that sprouted arms, 0.69.
                      ('pose differs from the drawing', lambda r: r['overlap'] < 0.8),
                      ('character leaves the frame', lambda r: r['leavesFrame'])):
        hits = [row['frame'] for row in frames if bad(row)]
        if hits:
            flags.append({'fault': name, 'frames': hits})
    if first_error > 14:
        flags.append({'fault': 'first frame differs from the drawing', 'frames': [0]})
    return {'firstFrameColourError': round(first_error, 2), 'flags': flags, 'frames': frames}


def over(screen, layer, box, at):
    """Lay one character layer over a game screen.

    box is where the drawing sat in the model's frame (x, y, w, h); at is where
    the drawing sits on the screen (x, y, height). Screen pixels the character
    does not cover stay exactly as they were.
    """
    x, y, height = at
    scale = height / box[3]
    size = (max(1, round(layer.shape[1] * scale)), max(1, round(layer.shape[0] * scale)))
    figure = Image.fromarray(layer, 'RGBA').resize(size, Image.LANCZOS)
    sheet = Image.new('RGBA', (screen.shape[1], screen.shape[0]), (0, 0, 0, 0))
    sheet.paste(figure, (round(x - box[0] * scale), round(y - box[1] * scale)))
    placed = np.asarray(sheet).astype(np.float32)
    alpha = placed[..., 3:] / 255
    return (placed[..., :3] * alpha + screen[..., :3] * (1 - alpha)).round().astype(np.uint8)
