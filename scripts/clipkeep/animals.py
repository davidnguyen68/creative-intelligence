"""The three animal clips: which clip frame each scene shows, cropped around the face."""

import cv2
import numpy as np

NAMES = ('dog', 'cat', 'raccoon')

# Film frames since the scene began -> clip frame. The raccoon moves slowly, so its clip plays faster.
HOOK = {'dog': lambda n: 226 + n, 'cat': lambda n: 1 + n, 'raccoon': lambda n: 545 + 2.4 * n}
FEED = {'dog': lambda n: 242 + n, 'cat': lambda n: 20 + n, 'raccoon': lambda n: 140 + 2 * n}
SIDE = {'dog': lambda n: 18 + .6 * n, 'cat': lambda n: 505 + .9 * n, 'raccoon': lambda n: 560 + 1.35 * n}
# First and last clip frame of the rewind, which ends where FEED begins for the dog and the cat.
REWIND = {'dog': (301, 242), 'cat': (76, 20), 'raccoon': (725, 560)}


def slow_then_back(start, speed, slowing, back):
    """Play on from `start`, slow to a stop at frame 14, then drift backwards."""
    turn = speed * 14 - slowing * 14 ** 2
    return lambda n: start + (speed * n - slowing * n * n if n < 14 else turn - back * (n - 14))


# The ending goes on from the exact frame the app's player shows, so the picture never jumps.
# The dog's and raccoon's clips look away soon after it, so they turn back.
ENDING = {'dog': slow_then_back(298, .95, .0554, .6), 'cat': lambda n: 505 + n,
          'raccoon': slow_then_back(324.5, 1.9, .0964, .8)}


class Animals:
    def __init__(self, inputs):
        self.inputs = inputs
        self.faces = dict(np.load(inputs / 'faces.npz'))

    def frame(self, name, n, width, height):
        """One clip frame filling width x height, with the face in the middle where the clip allows it."""
        face = self.faces[name]
        n = int(np.clip(round(n), 1, len(face)))
        image = cv2.imread(str(self.inputs / name / f'{n:04d}.jpg'))
        h, w = image.shape[:2]
        crop = min(int(h * width / height), w)
        x = int(np.clip(face[n - 1] * w - crop / 2, 0, w - crop))
        method = cv2.INTER_AREA if height < h else cv2.INTER_CUBIC
        return cv2.resize(image[:, x:x + crop], (width, height), interpolation=method).astype(np.float32)
