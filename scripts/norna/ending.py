"""The ending: the three cards turn face down again and wait for the viewer. One new thing arrives at a time."""

import cv2
import numpy as np
from PIL import Image, ImageDraw

import cards
from picture import HEIGHT, WIDTH, ease_out, font, over, read, smooth

NAME = 12                                            # frames after the ending starts
BUTTON = {'rain': 72, 'friends': 72, 'person': 78}


def night(f):
    y, x = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)
    middle = np.clip(1 - np.sqrt(((x - WIDTH / 2) / 900) ** 2 + ((y - 800) / 1150) ** 2), 0, 1)[..., None]
    frame = np.float32([44, 14, 20]) * (1 - middle) + np.float32([116, 44, 78]) * middle
    for a, b, size, pace in np.random.default_rng(5).random((110, 4)):
        light = .3 + .7 * np.sin(f / 30 * (1 + pace) + size * 20) ** 2
        cv2.circle(frame, (int(a * WIDTH * 16), int((b * HEIGHT - f * (.3 + size * .7)) % HEIGHT * 16)), int((1 + size * 2) * 16),
                   (200 * light, 215 * light, 235 * light), -1, cv2.LINE_AA, 4)
    glow = np.exp(-(((x - WIDTH / 2) / 360) ** 2 + ((y - 800) / 470) ** 2))[..., None]
    return np.clip(frame + glow * np.float32([25, 85, 135]) * smooth(f / 16) * (.75 + .2 * np.sin(f / 12)), 0, 255)


def frame(f, story):
    film, k = night(f), ease_out(f / 22)
    for i in (0, 2, 1):
        side = i - 1
        up = 1 - cards.app_ease(np.clip((f - 8 - 4 * i) / cards.TURN, 0, 1))
        x = WIDTH / 2 + side * (355 - 80 * k)
        y = 800 + (30 if side else 0) * k + 7 * np.sin(f / 19 + i) * k
        cards.draw(film, i, up, x, y, .5 * (1 - k) + (.60 if side else .74) * k, 900 * cards.K * .55, side * 9 * k, .5)
    seen = smooth((f - NAME) / 8)
    if seen:
        mark = cv2.resize(read('app/wordmark.png', cv2.IMREAD_UNCHANGED).astype(np.float32), None, fx=.68, fy=.68,
                          interpolation=cv2.INTER_AREA)
        h, w = mark.shape[:2]
        x, y, alpha = (WIDTH - w) // 2, int(165 + 14 * (1 - seen)), mark[..., 3:] / 255 * seen
        film[y:y + h, x:x + w] = film[y:y + h, x:x + w] * (1 - alpha) + mark[..., :3] * alpha
    t = f - BUTTON[story]
    if t > 0:
        seen = ease_out(t / 8)
        size = (1 + .02 * np.sin(t / 7) * (t > 10)) * (.9 + .1 * seen)
        w, h = 310 * size, 68 * size
        layer = Image.new('RGBA', (WIDTH, HEIGHT))
        draw = ImageDraw.Draw(layer)
        draw.rounded_rectangle((WIDTH / 2 - w, 1540 - h, WIDTH / 2 + w, 1540 + h), h, fill=(240, 200, 110, 255))
        draw.text((WIDTH / 2, 1540), 'Get Norna', font=font('manrope', 52, 800), fill=(40, 18, 52, 255), anchor='mm')
        draw.text((WIDTH / 2, 1680), 'For reflection and entertainment', font=font('manrope', 31, 500),
                  fill=(220, 205, 225, 230), anchor='mm')
        film = over(film, layer, seen)
    return film
