"""Put an app page on the three filmed phones.

Positions on a page are in the app's own units; a page is 390 units wide. Each page was photographed at the height
that matches its phone, so faces are never stretched.
"""

import functools

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d

from picture import HEIGHT, WIDTH, inputs_file, read

PAGE = 390
# Page height, how far the phone's black frame reaches past its screen in clip pixels, and the screen colour it was filmed with.
PHONES = {'garden': (878, 9, 'green'), 'warm': (844, 16, 'white'), 'wall': (841, 11, 'white')}
# The warm clip's orange room is turned into the dark green one the friends sit in.
ROOM = {'warm': (.95, .56, .40)}
MINT = np.float32([158, 186, 160])
FRAME_BLACK = np.float32([15, 13, 12])


@functools.lru_cache(None)
def corners(name):
    """The screen's four corners in every frame of a clip, with the tracker's tremble smoothed out."""
    return gaussian_filter1d(np.load(inputs_file(f'{name}.npy')).astype(np.float64), 1.6, axis=0, mode='nearest')


def there_and_back(n, count):
    n %= 2 * count - 2
    return n if n < count else 2 * count - 2 - n


def rounded(high, radius=44., inset=2.2):
    """Slightly inside the filmed screen, so none of its light is left outside ours."""
    points = []
    for x, y, start in ((PAGE - inset - radius, inset + radius, -90), (PAGE - inset - radius, high - inset - radius, 0),
                        (inset + radius, high - inset - radius, 90), (inset + radius, inset + radius, 180)):
        for angle in np.deg2rad(np.linspace(start, start + 90, 24)):
            points.append((x + radius * np.cos(angle), y + radius * np.sin(angle)))
    return np.float64([points])


def show(name, n, page, view):
    """The phone with `page` on its screen, and a function from page position to film position.

    view is (x, y, scale, height): the page point held in the middle of the film at that height, `scale` film pixels a unit."""
    x, y, scale, height = view
    high, frame, colour = PHONES[name]
    quads = corners(name)
    n = there_and_back(n, len(quads))
    k = page.shape[1] / PAGE
    if colour == 'white':  # the filmed notch is painted over, so the screen needs a camera of its own
        page = page.copy()
        cv2.circle(page, (int(PAGE / 2 * k), int(17 * k)), int(8.5 * k), (10, 7, 7), -1, cv2.LINE_AA)
    sheet = np.float32([[0, 0], [PAGE, 0], [PAGE, high], [0, high]])
    here, usual = (cv2.getPerspectiveTransform(sheet, q.astype(np.float32)) for q in (quads[n], quads.mean(0)))
    now, mean = (cv2.perspectiveTransform(np.float64([[[x, y]]]), m)[0, 0] for m in (here, usual))
    held = .45 * now + .55 * mean  # keep some of the hand's own movement
    zoom = scale * PAGE / np.linalg.norm(quads.mean(0)[1] - quads.mean(0)[0])
    photo = read(f'clips/{name}/{n + 1:04d}.jpg')
    h, w = photo.shape[:2]
    left, top = WIDTH / 2 - zoom * held[0], height - zoom * held[1]
    left = np.clip(left, WIDTH - zoom * w, 0) if zoom * w > WIDTH else left
    top = np.clip(top, HEIGHT - zoom * h, 0) if zoom * h > HEIGHT else top
    move = np.float64([[zoom, 0, left], [0, zoom, top], [0, 0, 1]])
    photo = cv2.warpAffine(photo, move[:2], (WIDTH, HEIGHT), flags=cv2.INTER_AREA if zoom < 1 else cv2.INTER_CUBIC,
                           borderMode=cv2.BORDER_REPLICATE).astype(np.float32) * np.float32(ROOM.get(name, (1, 1, 1)))
    place = move @ here
    warp = place @ np.diag([1 / k, 1 / k, 1])
    shrink = np.linalg.norm(warp[:2, 0])
    if shrink < .7:
        page = cv2.GaussianBlur(page, (0, 0), .42 / shrink)
    page = cv2.warpPerspective(page, warp, (WIDTH, HEIGHT), flags=cv2.INTER_LINEAR if shrink < 1 else cv2.INTER_CUBIC,
                               borderMode=cv2.BORDER_REPLICATE).astype(np.float32) * .955 + 3
    film = on_green(photo, page, move, quads[n], zoom * frame) if colour == 'green' else on_white(
        photo, page, place, high, zoom * frame, name == 'warm')
    return film, lambda px, py: cv2.perspectiveTransform(np.float64([[[px, py]]]), place)[0, 0]


def on_white(photo, page, place, high, frame, mint):
    """The filmed screen glows white. Everything between our screen and the phone's frame is painted frame black."""
    outline = np.clip(cv2.perspectiveTransform(rounded(high), place)[0], -3000, 6000)
    inside = np.zeros((HEIGHT, WIDTH), np.uint8)
    cv2.fillPoly(inside, [np.int32(outline * 16)], 255, cv2.LINE_AA, 4)
    inside = cv2.GaussianBlur(inside, (0, 0), .7).astype(np.float32)[..., None] / 255
    reach = int(frame) * 2 + 1
    near = cv2.dilate((inside > .5).astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach)))
    ring = cv2.GaussianBlur(near.astype(np.float32), (0, 0), max(1.2, frame / 10))[..., None]
    if mint:
        photo = in_mint_case(photo, place, high)
    film = photo * (1 - ring) + FRAME_BLACK * ring
    return film * (1 - inside) + page * inside


def in_mint_case(photo, place, high):
    """The friends hold a phone in a mint case, so the black phone filmed for the close-ups gets its rim."""
    band = np.zeros((HEIGHT, WIDTH), np.uint8)
    for grown, value in ((36, 255), (26, 0)):
        outline = np.clip(cv2.perspectiveTransform(rounded(high, 44 + grown, -grown), place)[0], -3000, 6000)
        cv2.fillPoly(band, [np.int32(outline * 16)], value, cv2.LINE_AA, 4)
    band = cv2.GaussianBlur(band, (0, 0), 1.5).astype(np.float32)[..., None] / 255
    light = photo.max(2, keepdims=True)
    return photo * (1 - band) + MINT * (.30 + light / 160) * band


def on_green(photo, page, move, quad, frame):
    """The filmed screen is green, so it is keyed out and its real notch stays."""
    near = np.zeros((HEIGHT, WIDTH), np.uint8)
    cv2.fillConvexPoly(near, np.int32(np.clip(cv2.perspectiveTransform(quad[None], move)[0], -3000, 6000)), 255)
    reach = int(frame) * 2 + 1
    near = cv2.dilate(near, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach))).astype(np.float32) / 255
    near = cv2.GaussianBlur(near, (0, 0), 1.5)
    others = np.maximum(photo[..., 0], photo[..., 2])
    seen = (np.clip((photo[..., 1] - others - 18) / 150, 0, 1) * near)[..., None]
    clean = photo.copy()
    clean[..., 1] = np.minimum(photo[..., 1], others + 4)
    film = photo * (1 - near[..., None]) + clean * near[..., None]
    return film * (1 - seen) + page * seen


def ring(film, middle, t):
    """A soft ring where the app is tapped, because no finger is in view. t runs from 0 to 1."""
    if not 0 <= t < 1:
        return film
    yy, xx = np.mgrid[0:HEIGHT, 0:WIDTH].astype(np.float32)
    far = np.hypot(xx - middle[0], yy - middle[1])
    glow = np.exp(-((far - 34 - 120 * t) / 11) ** 2) * (1 - t) + .6 * np.clip(1 - far / 40, 0, 1) * (1 - t)
    return film * (1 - .8 * glow[..., None]) + np.float32([230, 85, 124]) * .8 * glow[..., None]
