"""The pictures of the three stories, frame by frame. One beat of the music is 20 frames, and every cut is on a beat."""

import functools

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator

import cards
import ending
import phone
from picture import HEIGHT, WIDTH, clip, ease_out, font, over, read, shade, smooth

LENGTH = {'rain': 705, 'friends': 645, 'person': 670}
ENDING = {'rain': 580, 'friends': 520, 'person': 540}
GLEAM = (416, 486)
TAP = {'rain': 160, 'friends': 160, 'person': 500}
TURNS = {'rain': (240, 280, 320), 'friends': (240, 280, 340), 'person': (120, 180, 240)}


def path(*stops):
    """A smooth camera move through (frame, value, value, ...) stops."""
    stops = np.float64(stops)
    moves = [PchipInterpolator(stops[:, 0], column) for column in stops[:, 1:].T]
    return lambda f: [float(move(np.clip(f, stops[0, 0], stops[-1, 0]))) for move in moves]


RAIN_CARDS = path((200, 195, 215, 1.02, 860), (222, 150, 195, 1.35, 850), (240, 88, 172, 2.45, 800), (268, 88, 170, 2.6, 800),
                  (284, 195, 172, 2.55, 800), (306, 195, 170, 2.65, 800), (324, 307, 172, 2.55, 800),
                  (350, 307, 170, 2.68, 800), (378, 195, 178, 1.13, 760), (400, 195, 178, 1.17, 760))
RAIN_READING = path((400, 195, 190, 1.02, 900), (440, 195, 183, 1.12, 820), (500, 195, 183, 1.17, 820))
PERSON_CARDS = path((0, 197, 178, 1.17, 780), (70, 197, 176, 1.27, 780), (98, 180, 174, 1.5, 790), (120, 88, 172, 2.45, 800),
                    (158, 88, 170, 2.6, 800), (182, 195, 172, 2.55, 800), (218, 195, 170, 2.66, 800),
                    (242, 307, 172, 2.55, 800), (280, 307, 170, 2.72, 800), (306, 197, 178, 1.13, 760), (320, 197, 178, 1.15, 760))
PERSON_AGAIN = path((400, 197, 178, 1.12, 760), (460, 197, 176, 1.24, 760))
FRIENDS_PAGE = path((100, 195, 567, 2.77), (162, 195, 567, 2.77), (182, 195, 215, 2.77), (222, 195, 190, 2.8),
                    (240, 95, 170, 5.0), (270, 95, 169, 5.15), (284, 195, 170, 5.1), (318, 195, 169, 5.2), (336, 300, 170, 5.1),
                    (400, 300, 169, 5.35), (424, 195, 176, 2.95), (460, 195, 176, 3.02))


def message(frame, f):
    """A drawn chat message that is then deleted. It belongs to no real chat app."""
    if f < 3:
        return frame
    seen, gone = ease_out((f - 3) / 7), smooth((f - 33) / 5)
    if gone < 1:
        frame = over(frame, bubble(False), seen * (1 - gone), 60 * (1 - seen))
    return over(frame, bubble(True), gone) if gone else frame


@functools.lru_cache(None)
def bubble(deleted):
    layer = Image.new('RGBA', (WIDTH * 2, HEIGHT * 2))
    draw = ImageDraw.Draw(layer)
    text, face, fill = (('You deleted this message', font('manrope', 84, 500), (58, 52, 74, 240)) if deleted else
                        ('I miss you', font('manrope', 116, 600), (122, 74, 214, 255)))
    w, h, x, y = draw.textlength(text, font=face) + (240 if deleted else 320), 200 if deleted else 210, WIDTH * 2 - 90, 2540
    draw.rounded_rectangle((x - w, y - h, x, y), 64, fill=fill)
    draw.polygon([(x - 70, y - 60), (x + 26, y), (x - 90, y)], fill=fill)
    if deleted:
        cx, cy, ink = x - w + 100, y - h / 2, (205, 199, 220, 255)
        draw.ellipse((cx - 34, cy - 34, cx + 34, cy + 34), outline=ink, width=7)
        draw.line((cx - 24, cy + 24, cx + 24, cy - 24), fill=ink, width=7)
        draw.text((cx + 62, y - h + 42), text, font=face, fill=ink)
    else:
        draw.text((x - w + 65, y - h + 28), text, font=face, fill=(255, 255, 255, 255))
        draw.text((x - 190, y - 72), '23:48', font=font('manrope', 44, 500), fill=(225, 210, 250, 255))
    return layer.resize((WIDTH, HEIGHT), Image.LANCZOS)


def reading(f):
    """The app's own reading of the three cards, with one slow gleam across the sentence the voice reads."""
    shown, t = phone.screen(read('app/reading.jpg')), (f - GLEAM[0]) / (GLEAM[1] - GLEAM[0])
    if 0 < t < 1:
        k = shown.shape[1] / phone.APP
        y0, y1, x0, x1 = int(164 * k), int(275 * k), int(20 * k), int(370 * k)
        gleam = np.exp(-((np.arange(x1 - x0) - (t * 1.3 - .15) * (x1 - x0)) / (38 * k)) ** 2)[None, :, None] * .55
        part = shown[y0:y1, x0:x1].astype(np.float32)
        shown[y0:y1, x0:x1] = np.clip(part + gleam * (part * .5 + np.float32([10, 34, 52])), 0, 255)
    return phone.closer(f - 330, shown, RAIN_READING(f))[0]


def turning(f, n, starts, view, extra=(0, 0, 0)):
    glow = [max(a, b) for a, b in zip(cards.glows(f, starts), extra)]
    film, place = phone.closer(n, phone.screen(cards.page(cards.turns(f, starts), glow)), view)
    return cards.specks(film, f, starts, lambda i: place(*cards.MIDDLES[i]), (150 * view[2], 230 * view[2]))


def rain(f):
    if f < 120:
        woman = clip('rain', f, 1.03 + .07 * smooth(f / 130), .42, grade=(1.03, .95, .90))
        return message(shade(woman, 1080, 1900, .5), f)
    if f < 200:
        return shade(phone.tapping(f, 120, TAP['rain']), -300, 330, .5)
    if f < 221:
        return phone.closer(f - 200, phone.screen(read(f'app/deal-{f - 164:03d}.jpg')), RAIN_CARDS(f))[0]
    if f < 400:
        return turning(f, f - 200, TURNS['rain'], RAIN_CARDS(f))
    if f < 500:
        return reading(f)
    woman = clip('light', f - 496, 1.32 - .06 * smooth((f - 500) / 90), .33, .55, grade=(.95, 1, 1.05))
    return shade(woman, 1150, 1950, .5)


def friends(f):
    if f < 100:
        return shade(clip('friends', f, 1.03 + .05 * smooth(f / 110)), 1080, 1900, .5)
    if f >= 440:
        return shade(clip('friends', f + 168, 1.08 - .05 * smooth((f - 440) / 80)), 1080, 1900, .5)
    # The friends above, and below them the page they are looking at, drawn flat and sharp.
    top, d, (x, y, scale) = 900, f - TAP['friends'], FRIENDS_PAGE(f)
    frame, low = np.zeros((HEIGHT, WIDTH, 3), np.float32), HEIGHT - 900
    frame[:top] = clip('friends', f, 1.02, .30, height=top)
    starts = TURNS['friends']
    page = phone.page_after_tap(d, f) if d < 61 else cards.page(cards.turns(f, starts), cards.glows(f, starts))
    k = scale * phone.APP / page.shape[1]
    if k < .7:
        page = cv2.GaussianBlur(page, (0, 0), .4 / k)
    page = cv2.warpAffine(page, np.float32([[k, 0, WIDTH / 2 - x * scale], [0, k, low / 2 - y * scale]]), (WIDTH, low),
                          flags=cv2.INTER_LINEAR if k < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    if -2 <= d < 16:  # a touch ring on the button, because no finger is in this view
        t = (d + 2) / 18
        yy, xx = np.mgrid[0:low, 0:WIDTH].astype(np.float32)
        far = np.hypot(xx - WIDTH / 2, yy - (701 - y) * scale - low / 2)
        page += (np.exp(-((far - 40 - 230 * t) / 22) ** 2) * (1 - t) * 150)[..., None] * np.float32([.8, .95, 1])
    if d >= 61:
        page = cards.specks(page, f, starts, lambda i: (WIDTH / 2 + (cards.MIDDLES[i][0] - x) * scale,
                                                        low / 2 + (cards.MIDDLES[i][1] - y) * scale), (60 * scale, 100 * scale))
    frame[top:] = page
    frame[top - 3:top + 3] = np.float32([110, 200, 240])
    return shade(frame, 560, 1060, .55)


def person(f):
    if f < 320:  # before the first turn, the three backs light up one after another, twice
        call = [.55 * np.exp(-((f - 16 - 16 * i) / 9) ** 2) + .55 * np.exp(-((f - 66 - 10 * i) / 8) ** 2) for i in range(3)]
        return turning(f, f, TURNS['person'], PERSON_CARDS(f), call)
    if f < 400:
        return shade(clip('smile', f - 230, 1.36 + .05 * smooth((f - 320) / 85), .40), 1150, 1950, .5)
    if f < 460:
        return phone.closer(f - 380, phone.screen(cards.page([1, 1, 1], [.25] * 3)), PERSON_AGAIN(f))[0]
    return shade(phone.tapping(f, 460, TAP['person']), -300, 330, .5)


STORIES = {'rain': rain, 'friends': friends, 'person': person}


def frame(story, f):
    since = f - ENDING[story]
    return ending.frame(since, story) if since >= 0 else STORIES[story](f)
