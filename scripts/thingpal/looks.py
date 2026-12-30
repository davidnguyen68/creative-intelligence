"""The two looks of every film, with the same shots and timing: `pastel`, which the ads use, and `bright`."""

import cv2
import numpy as np

import stories as s

BRIGHT = dict(
    rooms='app', ink=(30, 18, 66), caption=(255, 255, 255), outline=(30, 18, 66), spoken=(255, 222, 40),
    badge_text=(255, 255, 255), badge_note=(255, 240, 150), button=(56, 111, 235), button_text=(255, 255, 255),
    phone=(22, 20, 40), shadow=(0, 0, 0), shadow_depth=.42, pet_shadow=.28, tap=(30, 24, 60), silhouette=(34, 18, 66),
    lightning=(255, 226, 60), night=(0, 0, 0), stars=(255, 226, 60), hearts=((255, 64, 120), (255, 170, 200)),
    confetti=((255, 221, 51), (255, 84, 132), (72, 214, 255), (255, 255, 255), (126, 255, 140), (255, 150, 40)),
    rays={}, badges={}, dim_edges=.2, haze=0)

PLUM = (84, 62, 122)
PASTEL = dict(
    rooms='app-pastel', ink=PLUM, caption=PLUM, outline=(255, 255, 255), spoken=(232, 84, 142),
    badge_text=PLUM, badge_note=PLUM, button=(255, 172, 200), button_text=PLUM,
    phone=(252, 248, 255), shadow=(112, 88, 158), shadow_depth=.46, pet_shadow=.26, tap=PLUM, silhouette=(148, 128, 196),
    lightning=(255, 234, 140), night=(92, 76, 146), stars=(255, 216, 110), hearts=((255, 132, 172), (255, 196, 216)),
    confetti=((255, 214, 120), (255, 158, 190), (150, 206, 250), (255, 255, 255), (164, 224, 180), (255, 188, 140)),
    rays={s.YELLOW: (255, 243, 196), s.ORANGE: (255, 224, 176), s.PINK: (255, 218, 229), s.ROSE: (250, 192, 211),
          s.CYAN: (208, 239, 252), s.BLUE: (176, 216, 246), s.PURPLE: (229, 218, 253), s.VIOLET: (206, 191, 245),
          s.DUSK: (190, 176, 233), s.GREEN: (212, 243, 221), s.LEAF: (176, 228, 199), s.RED: (255, 207, 199),
          s.CRIMSON: (248, 176, 176)},
    badges={s.PINK: (255, 166, 196), s.ORANGE: (255, 196, 140), s.BLUE: (156, 198, 248), s.TAG_PINK: (255, 178, 204),
            s.TAG_GREEN: (170, 224, 190), s.STAR_RED: (255, 156, 160), s.STAR_GOLD: (255, 216, 124), s.STAR_BLUE: (156, 204, 250)},
    dim_edges=.09, haze=.2)

LOOKS = {'bright': BRIGHT, 'pastel': PASTEL}


def soften(picture, haze):
    """Take the pale parts of a filmed picture some way to a warm white. A deep colour stays, or the maroon mug
    turns pink and no longer matches its pet."""
    picture = np.clip(picture, 0, 255)
    pale = cv2.GaussianBlur(np.clip((picture.min(2) - 45) / 70, 0, 1), (0, 0), 2)[..., None]
    light = 255 * (picture / 255) ** (1 - 1.7 * haze)
    return picture + (light + (np.float32((255, 240, 236)) - light) * haze - picture) * pale
