"""The pictures of the three stories, frame by frame. One beat of the music is 20 frames, and every cut is on a beat."""

import functools
import json

import numpy as np
from PIL import Image, ImageDraw
from scipy.interpolate import PchipInterpolator

import ending
import phone
import script
from picture import HEIGHT, INK, PAPER, WIDTH, clip, font, inputs_file, over, read, smooth, spring

LENGTH = {'photo': 720, 'angry': 780, 'guess': 800}
ENDING = {'photo': 600, 'angry': 660, 'guess': 680}
CUTS = {'photo': (120, 180, 220, 260, 480, 540), 'angry': (100, 180, 240, 290, 320, 360, 540, 600),
        'guess': (100, 300, 340, 370, 400, 440, 560, 620)}
TAPS = {'photo': (372,), 'angry': (), 'guess': ()}
CHOICES = ('Serious?', 'Shy?', 'Playful?')
# Page, first printed word and the spoken slice marked on that page.
READINGS = {'assume': ('i', 'side', 'Because', 0), 'deeply': ('i', 'told', 'In', 0),
            'remembers': ('m', 'friends', "You're", -8), 'warm': ('w', 'first', 'Warm,', 0)}


def path(*stops):
    """A smooth camera move through (frame, page x, page y, scale, film height) stops."""
    stops = np.float64(stops)
    moves = [PchipInterpolator(stops[:, 0], column) for column in stops[:, 1:].T]
    return lambda f: [float(move(np.clip(f, stops[0, 0], stops[-1, 0]))) for move in moves]


PHOTO = path((120, 195, 260, 2.05, 800), (179, 195, 250, 2.3, 800), (180, 195, 285, 2.35, 720), (259, 195, 290, 2.6, 720),
             (260, 195, 440, 2.62, 840), (366, 195, 455, 2.76, 860), (396, 195, 640, 2.72, 900), (480, 195, 655, 2.85, 900))
ANGRY = path((180, 195, 260, 2.05, 800), (239, 195, 250, 2.3, 800), (240, 195, 285, 2.35, 720), (319, 195, 290, 2.5, 720),
             (320, 195, 430, 2.3, 800), (359, 195, 440, 2.45, 800), (360, 195, 330, 2.35, 800), (410, 195, 395, 2.5, 850),
             (540, 195, 405, 2.58, 850))
GUESS = path((0, 195, 290, 2.05, 830), (99, 195, 280, 2.3, 830), (300, 195, 260, 2.1, 800),
             (339, 195, 250, 2.3, 800), (340, 195, 285, 2.35, 720), (439, 195, 290, 2.6, 720),
             (440, 195, 330, 2.35, 800), (480, 195, 375, 2.5, 850), (560, 195, 385, 2.58, 850))


@functools.lru_cache(None)
def words(person):
    return json.loads(inputs_file(f'app/{person}-words.json').read_text())


def reading(story, voice, line):
    person, name, word, offset = READINGS[line]
    return person, name, words_from(person, name, word), script.starts(story, voice, line)[offset:]


def marked(page, person, name, first, times, f):
    """Words of a page light up as they are read. `times` holds one start frame a word, from word `first` on."""
    k, lit = page.shape[1] / phone.PAGE, np.zeros(page.shape[:2], np.float32)
    boxes = words(person)[name][first:first + len(times)]
    for i, ((_, x, y, w, h), start) in enumerate(zip(boxes, times)):
        t = np.clip((f - start + 1) / 5, 0, 1)
        if t > 0:
            wide = boxes[i + 1][1] - x if i + 1 < len(boxes) and boxes[i + 1][2] == y else w + 5  # no gaps between words
            x0, y0, x1, y1 = (int(v * k) for v in (x - 2.5, y - 1, x - 2.5 + wide * t, y + h + 1))
            lit[y0:y1, x0:x1] = min(1, t * 1.5)
    return page * (1 - (1 - np.float32([255, 196, 214]) / 255) * lit[..., None])


def pages(person, name, d, count):
    """Frame d of a page's own arrival, then the page at rest."""
    return read(f'app/{person}-{name}-{int(np.clip(d, 0, count - 1)):03d}.jpg')


def features(person, names, starts, f):
    """One feature after another, each page at rest, melting into the next because the photo stays in place."""
    i = sum(f >= start for start in starts) - 1
    page, seen = pages(person, names[i], 7, 8), (f - starts[i] + 1) / 5
    if i and seen < 1:
        before = pages(person, names[i - 1], 7, 8)
        page = np.uint8(before * (1. - seen) + page * float(seen))
    return page


def photo(f, voice):
    if f < 120:
        return clip('talk', f, 1.42 + .10 * smooth(f / 130), .47, .30)
    if f < 480:
        if f < 180:
            page = pages('i', 'scan', f - 120, 60)
        elif f < 260:
            page = features('i', ('eyes', 'brows'), (180, 220), f)
        elif f < 376:
            page = marked(pages('i', 'side', f - 260, 20), *reading('photo', voice, 'assume'), f)
        else:
            page = marked(pages('i', 'told', f - 376, 24), *reading('photo', voice, 'deeply'), f)
        film, place = phone.show('warm', f - (120 if f < 260 else 260), page, PHOTO(f))
        return phone.ring(film, place(87, 520), (f - 370) / 16)
    if f < 540:
        return clip('laugh', 168 + f - 480, 1.22 + .04 * smooth((f - 480) / 60), .36, .40)
    return clip('laugh', 232 + f - 540, 1.12 + .04 * smooth((f - 540) / 60), .5, .40)


def words_from(person, name, word):
    return next(i for i, w in enumerate(words(person)[name]) if w[0] == word)


def bubble(text, left, y, size=62):
    layer = Image.new('RGBA', (WIDTH, HEIGHT))
    draw, face = ImageDraw.Draw(layer), font(size, 600)
    w, h = draw.textlength(text, font=face) + 84, 118
    x = 50 if left else WIDTH - 50 - w
    draw.rounded_rectangle((x, y, x + w, y + h), 52, fill=(*PAPER, 250))
    corner = x + 34 if left else x + w - 34
    draw.polygon([(corner - 24, y + h - 26), (corner + 24, y + h - 26), (corner + (-34 if left else 34), y + h + 20)], fill=(*PAPER, 250))
    draw.text((x + 42, y + h / 2), text, font=face, fill=(*INK, 255), anchor='lm')
    return layer, (x + w / 2, y + h / 2)


# What everyone asks him, as messages of no real chat app: words, side, height, first frame.
ASKED = (('Are you okay?', True, 150, 14), ('Did I do something?', True, 280, 30), ('Why are you mad?', True, 410, 46))


def angry(f, voice):
    if f < 100:
        film = clip('stare', 384 + f, 1.06 + .08 * smooth(f / 100), .52, .36, (1.0, 1.02, 1.06))
        for text, left, y, start in ASKED:
            if f >= start:
                layer, middle = bubble(text, left, y)
                film = over(film, layer, (f - start + 1) / 3, .7 + .3 * spring((f - start + 1) / 8), middle)
        return film
    if f < 180:
        return clip('sigh', 278 + f - 100, 1.75 + .08 * smooth((f - 100) / 80), .50, .22)
    if f < 540:
        if f < 240:
            page = pages('m', 'scan', f - 180, 60)
        elif f < 360:
            page = features('m', ('brows', 'eyes', 'jaw'), (240, 290, 320), f)
            if f >= 320:  # the page's headline is about the chin, so the row about the jaw is marked
                page = marked(page, 'm', 'jaw', words_from('m', 'jaw', 'defined'), (326,), f)
        else:
            page = marked(pages('m', 'friends', f - 360, 20), *reading('angry', voice, 'remembers'), f)
        return phone.show('wall', f - (180 if f < 360 else 360), page, ANGRY(f))[0]
    if f < 600:
        return clip('stare', 156 + f - 540, 1.08 + .05 * smooth((f - 540) / 60), .45, .5, (1.0, 1.02, 1.06))
    return clip('sigh', 355 + f - 600, 1.62 + .08 * smooth((f - 600) / 60), .40, .24)


def choice_layout(f, voice):
    times = script.starts('guess', voice, 'options') if f < 300 else (560, 560, 560)
    first = [times[k] for k in ((2, 5, 9) if f < 300 else (0, 1, 2))]
    for i, (text, start) in enumerate(zip(CHOICES, first)):
        if f < start:
            continue
        x, y, w = WIDTH / 2 + 338 * (i - 1), 1500, 160
        done = f >= 584 and i == 2
        beat = .05 * np.exp(-((f - 256) % 20) / 5) if 256 <= f < 300 else .12 * np.exp(-(f - 584) / 6) if done else 0
        yield text, start, x, y, w, done, .75 + .25 * spring((f - start + 1) / 8) + beat


def choices(film, f, voice):
    """The viewer's three guesses; after the reading, the right one is ticked."""
    for text, start, x, y, w, done, scale in choice_layout(f, voice):
        layer = Image.new('RGBA', (WIDTH, HEIGHT))
        draw, face = ImageDraw.Draw(layer), font(56, 700)
        text = text[:-1] if f >= 560 else text
        draw.rounded_rectangle((x - w, y - 56, x + w, y + 56), 56, fill=((116, 69, 216) if done else PAPER) + (250,))
        draw.text((x - (26 if done else 0), y), text, font=face, fill=(*(PAPER if done else INK), 255), anchor='mm')
        if done:
            draw.line([(x + 91, y + 2), (x + 108, y + 20), (x + 138, y - 18)], fill=PAPER, width=11, joint='curve')
        fade = .55 if f >= 584 and not done else 1
        film = over(film, layer, fade * (f - start + 1) / 3 if f < start + 3 else fade, scale, (x, y))
    return film


# The woman's clip is kept close: the pot in her hands is for a prayer, which has no place in an ad.
def guess(f, voice):
    if f < 100:
        return phone.show('garden', f, read('app/w-preview-000.jpg'), GUESS(f))[0]
    if f < 300:
        return choices(clip('smile', f - 96, 2.02 + .08 * smooth((f - 100) / 200), .49, .27), f, voice)
    if f < 560:
        if f < 340:
            page = pages('w', 'scan', (f - 300) * 1.4, 60)
        elif f < 440:
            page = features('w', ('eyes', 'brows', 'lips'), (340, 370, 400), f)
        else:
            page = marked(pages('w', 'first', f - 440, 20), *reading('guess', voice, 'warm'), f)
        return phone.show('garden', f - (200 if f < 440 else 440), page, GUESS(f))[0]
    if f < 620:
        return choices(clip('smile', 175 + f - 560, 2.16 + .04 * smooth((f - 560) / 60), .49, .27), f, voice)
    return clip('smile', min(294, 235 + f - 620), 2.25, .49, .27)


STORIES = {'photo': photo, 'angry': angry, 'guess': guess}


def frame(story, voice, f):
    since = f - ENDING[story]
    return ending.frame(since, story) if since >= 0 else STORIES[story](f, voice)
