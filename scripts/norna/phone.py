"""Put an app screen into the two filmed phones.

The clips show a bright white screen. Norna's is dark, so the white light around the old screen's edge would glow:
everything between our screen and the phone's frame is painted frame black, except where the finger crosses it.
"""

import functools

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter1d

from picture import HEIGHT, WIDTH, font, read, smooth
import picture

APP = 390                      # the app page is 390 units wide; every position on it is given in these units
SCREEN = (1170, 2532)          # the phone screen, three pixels per unit
TOP = 108                      # height of the status bar on it
CORNERS = np.float32([[0, 0], [1170, 0], [1170, 2532], [0, 2532]])
BRIGHTEST_SKIN = np.float32([75, 85, 165])
FRAME_BLACK = np.float32([15, 13, 12])


@functools.lru_cache(None)
def corners(name):
    """The screen's four corners in every frame of a clip, with the tracker's tremble smoothed out."""
    return gaussian_filter1d(np.load(picture.inputs / f'{name}.npy').astype(np.float64), 1.2 if name == 'hand' else 1.5,
                             axis=0, mode='nearest')


@functools.lru_cache(None)
def bars():
    """Android's clock, battery and three navigation buttons, on a clear layer the size of the screen."""
    layer = Image.new('RGBA', SCREEN)
    draw = ImageDraw.Draw(layer)
    ink, soft, y = (244, 236, 223, 235), (244, 236, 223, 200), SCREEN[1] - 84
    draw.text((92, 40), '11:48', font=font('manrope', 42, 700), fill=ink)
    draw.rounded_rectangle((1010, 48, 1072, 78), 8, outline=ink, width=4)
    draw.rectangle((1018, 55, 1050, 71), fill=ink)
    draw.rectangle((1074, 57, 1079, 69), fill=ink)
    draw.line([(330, y - 22), (296, y), (330, y + 22)], fill=soft, width=6, joint='curve')
    draw.ellipse((562, y - 22, 606, y + 22), outline=soft, width=6)
    draw.rounded_rectangle((840, y - 20, 880, y + 20), 6, outline=soft, width=6)
    return np.array(layer).astype(np.float32)[:, :, [2, 1, 0, 3]]


def screen(page):
    """An app page of any size as a whole phone screen, with a small camera hole where the filmed phone has a notch."""
    k = page.shape[1] / SCREEN[0]
    width, height, top = page.shape[1], int(SCREEN[1] * k), int(TOP * k)
    whole = np.empty((height, width, 3), np.uint8)
    shown = min(page.shape[0], height - top)
    whole[:top] = np.median(page[2], 0)
    whole[top:top + shown] = page[:shown]
    whole[top + shown:] = np.median(page[-1], 0)
    for first, last in ((0, TOP), (2340, SCREEN[1])):
        y0, y1 = int(first * k), int(last * k)
        layer = cv2.resize(bars()[first:last], (width, y1 - y0))
        alpha = layer[..., 3:] / 255
        whole[y0:y1] = whole[y0:y1] * (1 - alpha) + layer[..., :3] * alpha
    cv2.circle(whole, (int(585 * k), int(62 * k)), int(27 * k), (7, 6, 6), -1, cv2.LINE_AA)
    return whole


def rounded_edge(radius=132, inset=7):
    """Slightly inside the filmed screen, so none of its white light is left outside ours."""
    points = []
    for x, y, start in ((SCREEN[0] - inset - radius, inset + radius, -90),
                        (SCREEN[0] - inset - radius, SCREEN[1] - inset - radius, 0),
                        (inset + radius, SCREEN[1] - inset - radius, 90), (inset + radius, inset + radius, 180)):
        for angle in np.deg2rad(np.linspace(start, start + 90, 24)):
            points.append((x + radius * np.cos(angle), y + radius * np.sin(angle)))
    return np.float64([points])


EDGE = rounded_edge()


def compose(photo, quad, shown, zoom, point, at):
    """Draw a clip frame `zoom` times larger with its `point` at film position `at`, and `shown` on its screen."""
    move = np.float64([[zoom, 0, at[0] - zoom * point[0]], [0, zoom, at[1] - zoom * point[1]], [0, 0, 1]])
    photo = cv2.warpAffine(photo, move[:2], (WIDTH, HEIGHT), flags=cv2.INTER_AREA if zoom < 1 else cv2.INTER_CUBIC,
                           borderMode=cv2.BORDER_REPLICATE).astype(np.float32)
    place = move @ cv2.getPerspectiveTransform(CORNERS, quad.astype(np.float32))
    k = shown.shape[1] / SCREEN[0]
    warp = place @ np.diag([1 / k, 1 / k, 1])
    scale = np.linalg.norm(warp[:2, 0])
    if scale < .7:
        shown = cv2.GaussianBlur(shown, (0, 0), .42 / scale)
    shown = cv2.warpPerspective(shown, warp, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR if scale < 1 else cv2.INTER_CUBIC,
                                borderMode=cv2.BORDER_REPLICATE).astype(np.float32) * .96 + 2

    outline = np.clip(cv2.perspectiveTransform(EDGE, place)[0], -3000, 6000)
    inside = np.zeros((HEIGHT, WIDTH), np.uint8)
    cv2.fillPoly(inside, [np.int32(outline * 16)], 255, cv2.LINE_AA, 4)
    inside = cv2.GaussianBlur(inside, (0, 0), .7).astype(np.float32) / 255
    reach = int(16 * zoom) * 2 + 1
    near = cv2.dilate((inside > .5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach)))
    ring = cv2.GaussianBlur(near.astype(np.float32), (0, 0), 1.6 * max(zoom, .6))

    # Skin is warm (red over blue); the phone's frame is neutral and the old screen's rim is blue.
    warm = cv2.GaussianBlur(photo[..., 2] - photo[..., 0], (0, 0), 1.2)
    darkest = photo.min(2)
    # The old screen is pure white, so brightness says how much of ours shows past the finger's soft edge.
    open_ = np.where(inside > 0, np.clip((darkest - 70) / 168, 0, 1), 1).astype(np.float32)
    dark = (open_ < .5).astype(np.uint8)
    count, label, stats, _ = cv2.connectedComponentsWithStats(dark)
    # The filmed notch is dark too: only a large, warm shape is the finger.
    is_finger = np.array([i > 0 and stats[i, 4] > 5000 * zoom * zoom and np.mean(warm[label == i] > 6) > .35
                          for i in range(count)])
    finger = is_finger[label]
    reach = int(9 * max(zoom, .6)) * 2 + 1
    by_finger = cv2.dilate(finger.astype(np.uint8), np.ones((reach, reach), np.uint8))
    open_ = np.where(by_finger == 0, 1, open_)
    solid = cv2.morphologyEx((open_ < .5).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9)))
    open_ = cv2.GaussianBlur(np.where(solid > 0, 0, open_).astype(np.float32), (0, 0), 1.2)[..., None]
    skin = np.minimum(np.clip(photo - open_ * 255, 0, 255), (1 - open_) * BRIGHTEST_SKIN)

    reach = int(18 * zoom) | 1
    skin_on_ring = np.clip((warm - 5) / 14, 0, 1) * (1 - np.clip((darkest - 60) / 50, 0, 1)) * cv2.GaussianBlur(
        cv2.dilate(by_finger, np.ones((reach, reach), np.uint8)).astype(np.float32), (0, 0), 2)
    black, bare = (ring * (1 - skin_on_ring))[..., None], (ring * skin_on_ring)[..., None]
    film = photo * (1 - black) + FRAME_BLACK * black
    film = film * (1 - bare) + np.minimum(photo, BRIGHTEST_SKIN) * bare
    inside = inside[..., None]
    film = film * (1 - inside) + (skin + open_ * shown) * inside
    if is_finger.any():  # one continuous finger, so the screen's edge never shows through it
        whole = (finger | ((skin_on_ring > .5) & (near > 0))).astype(np.uint8)
        whole = cv2.erode(cv2.morphologyEx(whole, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)), np.ones((5, 5), np.uint8))
        whole = cv2.GaussianBlur((whole * near).astype(np.float32), (0, 0), 1.4)[..., None]
        film = film * (1 - whole) + np.minimum(photo, BRIGHTEST_SKIN) * whole
    return film


def there_and_back(n, count):
    n %= 2 * count - 2
    return n if n < count else 2 * count - 2 - n


def page_after_tap(d, idle):
    """The app's own page d frames after the finger lands, or its waiting page before that."""
    if d < 0:
        return read(f'app/idle-{16 + there_and_back(idle, 32):03d}.jpg')
    if d < 7:
        return read(f'app/press-{min(5, d + 2):03d}.jpg')
    dealt = read(f'app/deal-{min(56, d - 4):03d}.jpg')
    if d > 9:
        return dealt
    # The app empties its page for a moment before the deal, which reads as a flicker in a film: fade across it.
    seen = (d - 6) / 4
    pressed = cv2.resize(read('app/press-005.jpg'), dealt.shape[1::-1], interpolation=cv2.INTER_CUBIC)
    return cv2.addWeighted(pressed, 1 - seen, dealt, seen, 0)


def tapping(f, start, tap):
    """The hand that presses Draw 3 cards. Each filmed frame plays once; its finger lands at clip frame 57."""
    n = int(np.clip(57 + f - tap, 1, 119))
    quad = corners('hand')[n - 1]
    zoom = 1 + .05 * smooth((f - start) / 90)
    return compose(read(f'hand/{n:04d}.jpg'), quad, screen(page_after_tap(f - tap, f - start)), zoom,
                   quad.mean(0), (WIDTH / 2 + 10, 1100))


def closer(n, shown, view):
    """The still phone. view is (x, y, zoom, height): the page point held in the middle, at that film height.

    Returns the frame and a function from page position to film position."""
    x, y, zoom, height = view
    quads = corners('close')
    i = there_and_back(n, len(quads))
    spot = np.float64([[[x * 3, y * 3 + TOP]]])
    now, usual = (cv2.perspectiveTransform(spot, cv2.getPerspectiveTransform(CORNERS, q.astype(np.float32)))[0, 0]
                  for q in (quads[i], quads.mean(0)))
    point = .35 * now + .65 * usual  # keep some of the hand's own movement
    scale = zoom * 2.474             # film pixels per page unit: the phone is 965 clip pixels wide
    if shown.shape[1] / APP > scale * 1.35:
        k = scale * 1.1 * APP / shown.shape[1]
        shown = cv2.resize(shown, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    film = compose(read(f'close/{i + 1:04d}.jpg'), quads[i], shown, zoom, point, (WIDTH / 2, height))
    drift = (now - point) * zoom
    return film, lambda px, py: (WIDTH / 2 + (px - x) * scale + drift[0], height + (py - y) * scale + drift[1])
