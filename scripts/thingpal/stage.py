"""The things on stage: the app in a phone, the pets lifted out of it, and the real mug."""

import functools

import cv2
import numpy as np
from PIL import Image, ImageDraw

from looks import soften
from picture import HEIGHT, PAGE, WIDTH, ease, font, frame_at, paints, rays, read, recording_path

# Each pet was recorded alone in the app on a room of one flat colour, which is keyed out here. BGR.
GROUND = {'mug': (0, 255, 0), 'clog': (0, 255, 0), 'mango': (255, 0, 0), 'clock': (255, 0, 255)}
FEET = (550, 1410)  # in the cut-out picture of a pet


@functools.lru_cache(6)
def page(recording, number, width):
    still = recording.startswith('empty')
    picture = read(f'{recording_path(recording)}.png' if still else f'{recording_path(recording)}/{number:05d}.jpg')
    size = width, round(width * picture.shape[0] / picture.shape[1])
    return cv2.resize(picture, size, interpolation=cv2.INTER_AREA)[:, :, ::-1]


@functools.lru_cache(16)
def body(width, height):
    """The rim, body, screen and shadow of a drawn phone."""
    rim, corner, room = max(8, round(width * .021)), round(width * .115), 60
    size = width + 2 * rim + 2 * room, height + 2 * rim + 2 * room

    def rounded(box, radius):
        picture = Image.new('L', size, 0)
        ImageDraw.Draw(picture).rounded_rectangle(box, radius, fill=255)
        return np.asarray(picture, np.float32) / 255
    case = rounded((room, room, room + width + 2 * rim, room + height + 2 * rim), corner + rim)
    screen = np.roll(rounded((room, room, room + width, room + height), corner), (rim, rim), (0, 1))
    shadow = cv2.GaussianBlur(np.roll(case, 22, 0), (0, 0), 20) * paints()['shadow_depth']
    return rim, room, cv2.GaussianBlur(case, (0, 0), .7), cv2.GaussianBlur(screen, (0, 0), .7), shadow


def shade(frame, depth, colour):
    frame *= (1 - depth)[..., None]
    if any(colour):
        frame += np.float32(colour) * depth[..., None]


def draw_phone(frame, recording, second, x, y, width, scale, tilt):
    """Draw the whole app page in a phone. Returns where a point of the page is in the film."""
    number = 0 if recording.startswith('empty') else frame_at(recording_path(recording), second)
    screen = page(recording, number, int(round(width / 20) * 20))
    h, w = screen.shape[:2]
    rim, room, case, glass, shadow = body(w, h)
    left = room + rim
    inside = np.s_[left:left + h, left:left + w]
    picture = np.empty((*case.shape, 3), np.float32)
    picture[:] = paints()['phone']
    seen = glass[inside][..., None]
    picture[inside] = screen * seen + picture[inside] * (1 - seen)
    k = width * scale / w
    move = cv2.getRotationMatrix2D((case.shape[1] / 2, case.shape[0] / 2), tilt, k)
    move[:, 2] += x - case.shape[1] / 2, y - case.shape[0] / 2

    def placed(layer):
        return cv2.warpAffine(layer, move, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR if abs(k - 1) < .3 else cv2.INTER_AREA)
    shade(frame, placed(shadow), paints()['shadow'])
    alpha = placed(case)[..., None]
    frame *= 1 - alpha
    frame += placed(picture) * alpha
    return lambda px, py: move @ np.array([px * w / PAGE + left, py * w / PAGE + left, 1])


def draw_tap(frame, place, x, y, age, size):
    """A finger mark on a button, from .2 seconds before the tap to .12 after it, when the app shows its next screen."""
    v = (age + .2) / .32
    if not 0 <= v < 1:
        return
    spot, radius = tuple(int(c) for c in place(x, y)), int((46 - 12 * np.sin(np.pi * v)) * size)
    marked = frame.copy()
    cv2.circle(marked, spot, radius, paints()['tap'], -1, cv2.LINE_AA)
    cv2.circle(marked, spot, radius, (255, 255, 255), 7, cv2.LINE_AA)
    frame += (marked - frame) * (.75 * min(1, v * 4, (1 - v) * 4))


@functools.lru_cache(12)
def cut_out(name, number):
    picture = read(f'pets/{name}/{number:05d}.jpg')[700:2300, 250:1370].astype(np.float32)
    blue, green, red = (picture[..., i] for i in range(3))
    ground = {'mango': blue - np.maximum(green, red), 'clock': np.minimum(blue, red) - green}.get(name)
    if ground is None:
        ground = green - np.maximum(blue, red)
    alpha = 1 - np.clip((ground - 10) / 215, 0, 1)
    alpha = np.clip((alpha - .12) / .80, 0, 1)  # drops the app's own soft shadow with the ground
    colour = (picture - (1 - alpha[..., None]) * np.float32(GROUND[name])) / np.maximum(alpha[..., None], .05)
    return np.clip(colour, 0, 255).astype(np.uint8)[..., ::-1].astype(np.float32), np.floor(alpha * 255).astype(np.float32) / 255


def draw_pet(frame, name, second, x, y, scale, flip=False, turn=0., dark=0., squash=1., light=1.):
    """A pet with its feet at (x, y). `dark` turns it into a silhouette."""
    picture, alpha = cut_out(name, frame_at(f'pets/{name}', second))
    foot_x, foot_y = FEET
    if scale < .75:  # shrink first, because warpAffine alone makes small pictures shimmer
        k = max(scale, .12)
        picture, alpha = (cv2.resize(layer, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) for layer in (picture, alpha))
        foot_x, foot_y, scale = foot_x * k, foot_y * k, scale / k
    if flip:
        picture, alpha, foot_x = picture[:, ::-1].copy(), alpha[:, ::-1].copy(), alpha.shape[1] - foot_x
    c, s = np.cos(np.deg2rad(turn)), np.sin(np.deg2rad(turn))
    grow = np.array([[scale * squash * c, -scale / squash * s], [scale * squash * s, scale / squash * c]])
    move = np.c_[grow, np.array([x, y]) - grow @ [foot_x, foot_y]]
    shadow = cv2.warpAffine(cv2.GaussianBlur(alpha, (0, 0), 9), move + np.array([[0, 0, 8], [0, 0, 16]]), (WIDTH, HEIGHT))
    shade(frame, paints()['pet_shadow'] * shadow, paints()['shadow'])
    if light != 1:
        picture = (picture / 255.) ** (1 / light) * 255
    if dark:
        picture = picture * (1 - dark) + np.float32(paints()['silhouette']) * dark
    alpha = cv2.warpAffine(alpha, move, (WIDTH, HEIGHT))[..., None]
    frame *= 1 - alpha
    frame += cv2.warpAffine(picture, move, (WIDTH, HEIGHT)) * alpha


# Where each face is from the feet of its cut-out, and the scale that fills half a frame with it.
FACES = {'clog': (-93, -258, 1.7), 'mango': (30, -554, 1.5)}


def stare(faces, age, now):
    """Two faces slide in from both sides and stare at each other over a line of lightning."""
    slide, whole = 1100 * (1 - ease(age / .16)), None
    line = np.array([(-40, 1040), (WIDTH + 40, 880)], np.float32)
    for i, (name, colours) in enumerate(faces):
        x, y, scale = FACES[name]
        scale *= 1 + .16 * age
        half = rays(*colours, now)
        draw_pet(half, name, 11 + age, WIDTH / 2 - x * scale + (slide if i else -slide), 500 + 930 * i - y * scale, scale, flip=bool(i))
        if whole is None:
            whole = half
        else:
            below = np.zeros((HEIGHT, WIDTH), np.float32)
            cv2.fillPoly(below, [np.int32([*line, (WIDTH + 40, HEIGHT), (-40, HEIGHT)])], 1, cv2.LINE_AA)
            whole += (half - whole) * below[..., None]
    jag = np.random.default_rng(int(now * 12)).uniform(-46, 46, 13)
    points = np.linspace(*line, 13) + np.c_[np.zeros(13), jag]
    for width, colour in ((40, paints()['ink']), (24, paints()['lightning']), (9, (255, 255, 255))):
        cv2.polylines(whole, [np.int32(points)], False, colour, width, cv2.LINE_AA)
    return whole


def spotlight(frame, left, right, age):
    """Dim everything but a circle of light that swings from one point to the other."""
    x, y = np.array(left) + (np.array(right) - left) * (.5 - .5 * np.cos(age * 2 * np.pi / 1.3))
    light = np.zeros((HEIGHT // 4, WIDTH // 4), np.float32)
    cv2.circle(light, (int(x / 4), int(y / 4)), 62, 1, -1, cv2.LINE_AA)
    light = cv2.resize(cv2.GaussianBlur(light, (0, 0), 3), (WIDTH, HEIGHT))
    shade(frame, .62 * ease(age / .25) * (1 - light), paints()['night'])


@functools.lru_cache(None)
def table():
    """The stock picture of the real mug, brightened, and the same table without it."""
    photo = np.clip((read('mug.png') / 255.) ** .5 * 1.1 * 255 - 8, 0, 255).astype(np.uint8)
    small = cv2.resize(photo, (270, 480), interpolation=cv2.INTER_AREA)
    hole = np.zeros((480, 270), np.uint8)
    cv2.rectangle(hole, (86, 244), (184, 396), 255, -1)
    filled = cv2.GaussianBlur(cv2.inpaint(small, hole, 9, cv2.INPAINT_TELEA), (0, 0), 2.2)
    filled = cv2.resize(filled, (WIDTH, HEIGHT), interpolation=cv2.INTER_CUBIC)
    soft = cv2.GaussianBlur(cv2.resize(hole, (WIDTH, HEIGHT)), (0, 0), 14)[..., None] / 255.
    grain = np.random.default_rng(1).normal(0, 2.2, (HEIGHT, WIDTH, 1))
    empty = np.clip(photo * (1 - soft) + (filled + grain) * soft, 0, 255)

    def vivid(picture):
        picture = picture.astype(np.float32)
        grey = picture.mean(2, keepdims=True)
        return np.clip((picture - grey) * 1.42 + grey, 0, 255)[:, :, ::-1].copy()
    return vivid(photo), vivid(empty)


def hazed(picture):
    return soften(picture, paints()['haze']) if paints()['haze'] else picture


def zoomed(picture, zoom):
    move = np.float32([[zoom, 0, WIDTH / 2 - 537 * zoom], [0, zoom, 1220 - 1280 * zoom]])
    return cv2.warpAffine(picture, move, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)


@functools.lru_cache(4)
def snapshot(label):
    """The real mug as a paper photo."""
    photo = cv2.resize(hazed(table()[0])[860:1660, 190:880], (430, 500), interpolation=cv2.INTER_AREA)
    picture = Image.new('RGBA', (500, 660), (0, 0, 0, 0))
    pen = ImageDraw.Draw(picture)
    pen.rounded_rectangle((4, 4, 496, 656), 26, fill='white')
    picture.paste(Image.fromarray(photo.astype(np.uint8)), (35, 34))
    pen.text((250, 598), label, font=font(74), fill=paints()['ink'], anchor='mm')
    return picture


def wake(frame, age, zoom, beat):
    """The pet takes the place of the real mug, hops up and keeps bouncing."""
    scale = .787 * zoom
    hop = 170 * np.sin(np.pi * age / .42) if age < .42 else 46 * abs(np.sin(np.pi * (age - .42) / beat))
    y = 1210 + 276 * zoom + 120 * scale * (1 - ease(age / .3)) - hop
    draw_pet(frame, 'mug', 2.9 + age, WIDTH / 2, y, scale, squash=1 - .10 * np.exp(-age * 5) * np.cos(age * 22), light=1.45)
    return y
