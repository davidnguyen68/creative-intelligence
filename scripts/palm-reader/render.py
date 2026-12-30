"""Render the private Palm Reader film from its private production inputs."""

import argparse
from functools import lru_cache
from math import cos, pi, sin
from pathlib import Path
import subprocess
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

from score import SECONDS, write_score

SIZE = (720, 1280)
# The hand footage is 24 frames per second; matching it keeps every finger movement even.
FPS = 24
SCREEN_FPS = 30
INK = '#241e39'
CREAM = '#fff6e9'
MINT = '#76e5d1'
SCREEN = (720, 1560)
# Points sit on the creases of the first frame of hold.mp4, the pose both clips share.
# The outer heart point stops short of the palm's edge, which turns away as the fingers curl.
LINES = [
    ('Heart line', '#ff765e', [(501, 748), (476, 731), (450, 711), (415, 680), (388, 645),
                               (375, 605), (362, 567)]),
    ('Head line', '#30c7b8', [(272, 610), (302, 623), (330, 648), (360, 680), (390, 720),
                              (425, 765), (455, 803)]),
    ('Life line', '#a686ff', [(302, 636), (318, 665), (328, 700), (333, 745), (332, 790),
                              (324, 830), (304, 862), (274, 885), (228, 897)]),
]


def ease(value):
    return .5 - .5 * cos(pi * max(0, min(1, value)))


@lru_cache(maxsize=32)
def font(size):
    return ImageFont.truetype('Avenir Next.ttc', size, index=0)


def text(draw, y, words, size, color=INK, x=360):
    draw.text((x, y), words, fill=color, font=font(size), anchor='mm')


def dot(draw, x, y, radius, color):
    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill=color)


def smooth(points, count=60):
    # Catmull-Rom passes through every crease point; a Bezier would cut the corners.
    p = np.array([points[0], *points, points[-1]], float)
    t = np.linspace(0, len(points) - 1.001, count)
    i, f = t.astype(int), (t % 1)[:, None]
    a, b, c, d = p[i], p[i+1], p[i+2], p[i+3]
    return .5 * (2*b + (c-a)*f + (2*a-5*b+4*c-d)*f**2 + (3*b-a-3*c+d)*f**3)


def follow(reference, frames, paths):
    """Return each path's position in every frame, moved with the skin around it."""
    palm = np.zeros(reference.shape, np.uint8)
    cv2.fillPoly(palm, [np.int32([(215, 650), (285, 565), (470, 580), (535, 700), (460, 900),
                                  (330, 950), (205, 910), (150, 770)])], 255)
    origin = cv2.goodFeaturesToTrack(reference, 500, .004, 9, mask=palm).reshape(-1, 2)
    points = np.concatenate(paths)
    apart = np.linalg.norm(points[:, None] - origin[None], axis=2)
    near = np.exp(-(apart / 34) ** 2 / 2) + 1e-9
    guess, moved = origin.copy(), []
    for frame in frames:
        # Matching to the reference instead of the previous frame leaves no drift to build up.
        found, good, _ = cv2.calcOpticalFlowPyrLK(
            reference, frame, origin.reshape(-1, 1, 2), guess.reshape(-1, 1, 2).copy(),
            winSize=(31, 31), maxLevel=2, flags=cv2.OPTFLOW_USE_INITIAL_FLOW)
        shift = found.reshape(-1, 2) - origin
        good = good.ravel() == 1
        # A finger crossing the palm pulls single features away; the skin around them wins.
        plane = np.c_[origin, np.ones(len(origin))]
        fit, _ = cv2.estimateAffine2D(origin[good], origin[good] + shift[good],
                                      ransacReprojThreshold=5)
        expected = plane @ fit.T - origin
        good &= np.linalg.norm(shift - expected, axis=1) < 9
        weight = near * good
        total = weight.sum(1, keepdims=True)
        blend = np.minimum(total / .5, 1)
        local = weight @ shift / np.maximum(total, 1e-9)
        whole = np.c_[points, np.ones(len(points))] @ fit.T - points
        moved.append(points + blend * local + (1 - blend) * whole)
        guess = np.float32(origin + np.where(good[:, None], shift, expected))
    padded = np.pad(np.array(moved), ((2, 2), (0, 0), (0, 0)), mode='edge')
    moved = sum(w * padded[i:len(padded)-4+i] for i, w in enumerate([1, 4, 6, 4, 1])) / 16
    return np.split(moved, np.cumsum([len(p) for p in paths])[:-1], axis=1)


def sway(t):
    """The generated camera is locked off; this is the drift of a phone held in one hand."""
    angle = .0042 * sin(.83*t + .4) + .0017 * sin(2.3*t)
    x = 5.5 * sin(.71*t + 1.1) + 1.8 * sin(1.9*t + .3)
    y = 7 * sin(.57*t) + 2.2 * sin(2.1*t + 2)
    zoom = 1.045 + .006 * sin(.47*t)
    a, b = zoom * cos(angle), zoom * sin(angle)
    return np.array([[a, -b, 360 + x - 360*a + 640*b], [b, a, 640 + y - 360*b - 640*a]])


def warm(frame, life):
    """Match the bluish skin on the thumb pad to the rest of the palm."""
    x, y = life[42] - (112, 34)
    spot = Image.new('L', frame.size)
    ImageDraw.Draw(spot).ellipse((x-62, y-88, x+62, y+88), fill=255)
    red, green, blue = frame.split()
    warmer = Image.merge('RGB', (red.point(lambda v: min(255, round(v*1.05))), green,
                                 blue.point(lambda v: round(v*.93))))
    frame.paste(warmer, (0, 0), spot.filter(ImageFilter.GaussianBlur(26)))


def illuminate(frame, index, age, path):
    if age < 0:
        return
    color = LINES[index][1]
    progress = ease(age / 1.18)
    path = [tuple(p) for p in path[:max(2, round(progress * len(path)))]]
    x, y = path[-1]
    glow = Image.new('L', frame.size)
    pen = ImageDraw.Draw(glow)
    pen.line(path, fill=190, width=24, joint='curve')
    dot(pen, x, y, 26 - 14 * progress, 255)
    frame.paste(color, (0, 0, *frame.size), glow.filter(ImageFilter.GaussianBlur(12)))
    # Supersample the thin rim so it stays smooth while the hand moves.
    left, top, width, height = 140, 480, 460, 500
    stroke = Image.new('RGBA', (width*3, height*3))
    pen = ImageDraw.Draw(stroke)
    local = [((u-left)*3, (v-top)*3) for u, v in path]
    for thick, fill in [(45, '#fffaf1'), (31, color)]:
        pen.line(local, fill=fill, width=thick, joint='curve')
        for point in [local[0], local[-1]]:
            dot(pen, *point, thick / 2, fill)
    if progress < 1:
        dot(pen, *local[-1], 26, 'white')
    stroke = stroke.resize((width, height), Image.Resampling.LANCZOS)
    frame.paste(stroke, (left, top), stroke)


def line_ages(t):
    return [10, 10, 10] if t < 4 else [t-7, t-10, t-13]


def label_position(index, age):
    x, y = [(458, 866), (458, 962), (22, 948)][index]
    alpha = ease((age - .76) / .36)
    x += round((1-alpha) * (42 if index != 2 else -42))
    return x, y, alpha


def label(frame, index, age):
    if age < .76:
        return
    name, color, _ = LINES[index]
    x, y, alpha = label_position(index, age)
    layer = Image.new('RGBA', (246, 82))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle((0, 0, 245, 81), radius=25, fill='#fffdfa')
    dot(draw, 32, 41, 11, color)
    text(draw, 40, name, 34, x=141)
    mask = layer.getchannel('A').point(lambda v: round(v * alpha))
    frame.paste(INK, (x, y+5, x+246, y+87), mask.point(lambda v: v//6))
    frame.paste(layer, (x, y), mask)


def recording(path, frames, size):
    raw = subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', str(path),
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         check=True, stdout=subprocess.PIPE).stdout
    if len(raw) != size[0] * size[1] * 3 * frames:
        raise ValueError(f'{path.name} must hold {frames} frames of {size[0]} x {size[1]}.')
    return np.frombuffer(raw, np.uint8).reshape(frames, size[1], size[0], 3)


class Film:
    def __init__(self, inputs):
        result = Image.open(inputs / 'result.png').convert('RGB')
        mask = Image.open(inputs / 'hand-mask.png').convert('L')
        if mask.size != SIZE or result.size != SCREEN:
            raise ValueError('hand-mask.png must be 720 x 1280, result.png 720 x 1560.')
        self.screens = {'scan': recording(inputs / 'scan.mp4', 27, SCREEN),
                        'choice': recording(inputs / 'choice.mp4', 112, SCREEN),
                        'result': [np.array(result)]}
        self.clips = {'open': recording(inputs / 'open.mp4', 144, SIZE),
                      'hold': recording(inputs / 'hold.mp4', 240, SIZE)}
        gray = {key: [cv2.cvtColor(f, cv2.COLOR_RGB2GRAY) for f in clip]
                for key, clip in self.clips.items()}
        paths = [smooth(points) for _, _, points in LINES]
        # open.mp4 ends in the shared pose, so it is followed from its last frame back.
        back = follow(gray['hold'][0], gray['open'][::-1], paths)
        self.paths = {'hold': follow(gray['hold'][0], gray['hold'], paths),
                      'open': [path[::-1] for path in back]}
        # One contour band of the blurred mask keeps the fingertips round and the sides smooth.
        # It stays still on screen, placed where the camera has the open hand at five seconds.
        mask = Image.fromarray(cv2.warpAffine(np.array(mask), sway(5), SIZE))
        self.outline = mask.filter(ImageFilter.GaussianBlur(11)).point(
            lambda v: round(255 * max(0, min(1, (v-22)/10, (62-v)/10))))
        self.outline.paste(0, (0, 960, 720, 1280))

    def phone(self, key, elapsed):
        canvas = Image.new('RGB', SIZE, CREAM)
        draw = ImageDraw.Draw(canvas)
        choice = key == 'choice'
        text(draw, 95, 'Match your lines' if choice else 'Palm Reader', 56)
        width = round((474 if choice else 410) - 26 * (1-ease(elapsed/.31))
                      + (8 * elapsed if key == 'result' else 0))
        height = round(width * SCREEN[1] / SCREEN[0])
        x, y = (720-width)//2, (1360-height)//2 if choice else (1240-height)//2
        radius = round(width * .12)
        shadow = Image.new('L', SIZE)
        ImageDraw.Draw(shadow).rounded_rectangle((x-9, y+7, x+width+9, y+height+24),
                                                radius+10, fill=64)
        canvas.paste(INK, (0, 0, *SIZE), shadow.filter(ImageFilter.GaussianBlur(18)))
        draw.rounded_rectangle((x-11, y-11, x+width+10, y+height+10), radius+11, fill=INK)
        shots = self.screens[key]
        # The nudge keeps float error at an exact frame boundary from repeating a frame.
        # The choice joins its recording late, which leaves 1.6 seconds to read before the pick.
        skipped = 1.75 if choice else 0
        shot = shots[min(int((elapsed + skipped) * SCREEN_FPS + .1), len(shots) - 1)]
        screen = Image.fromarray(shot).resize((width, height), Image.Resampling.LANCZOS)
        mask = Image.new('L', screen.size)
        ImageDraw.Draw(mask).rounded_rectangle((1, 1, width-2, height-2), radius, fill=255)
        canvas.paste(screen, (x, y), mask)
        if key == 'result':
            pad = round(8 * sin(pi * ease((elapsed-.5)/.85)))
            draw.rounded_rectangle((100-pad, 1117-pad, 620+pad, 1225+pad), 60, fill=INK)
            text(draw, 1170, 'Read my palm', 50, 'white')
        elif key == 'scan':
            text(draw, 1160, 'Sample hand', 43)
        return canvas

    def frame(self, t):
        if t >= 20:
            return self.phone('result', t-20)
        if t >= 16.9:
            return self.phone('choice', t-16.9)
        if t >= 16:
            return self.phone('scan', t-16)
        opening, scan = t < 4, 4 <= t < 6
        # The opening ends as the fingers curl and open.mp4 starts curled, so the cut is quiet.
        # From 4 to 16 seconds the hand plays as one unbroken shot. hold.mp4 starts and ends in
        # the pose that ends open.mp4; backwards, it does not repeat the opening's movement.
        key, number = 'hold', round(t * FPS)
        if not opening:
            key, number = 'open', number - 73
            if number >= len(self.clips['open']):
                key, number = 'hold', 382 - number
        camera = sway(t)
        source = cv2.warpAffine(self.clips[key][number], camera, SIZE, flags=cv2.INTER_CUBIC)
        frame = Image.fromarray(source)
        if t < 6:
            warm(frame, self.paths[key][2][number] @ camera[:, :2].T + camera[:, 2])
        if scan:
            frame.paste('white', (0, 0, *SIZE), self.outline)
        if t >= 6:
            frame = ImageOps.grayscale(frame).convert('RGB')
        ages = line_ages(t)
        for i, age in enumerate(ages):
            path = self.paths[key][i][number] @ camera[:, :2].T + camera[:, 2]
            illuminate(frame, i, age, path)
        draw = ImageDraw.Draw(frame)
        if opening:
            draw.rounded_rectangle((90, 62, 630, 204), 34, fill=CREAM)
            text(draw, 96, 'S A M P L E   R E A D I N G', 25, '#68517b')
            text(draw, 152, 'The Empath', 74)
            draw.rounded_rectangle((30, 1150, 282, 1222), 30, fill=INK)
            text(draw, 1186, 'Palm Reader', 35, 'white', 156)
        elif scan:
            draw.rounded_rectangle((90, 62, 630, 204), 34, fill=INK)
            text(draw, 112, 'Line up your palm', 48, 'white')
            draw.rounded_rectangle((130, 156, 590, 178), 11, fill='#665f7c')
            draw.rounded_rectangle((130, 156, 154+436*ease((t-4)/1.75), 178), 11, fill=MINT)
        else:
            draw.rounded_rectangle((120, 82, 600, 184), 34, fill=INK)
            text(draw, 133, 'Find the lines', 48, 'white')
        for i, age in enumerate(ages):
            label(frame, i, age)
        return frame


def encode(film, seconds, music, output):
    command = ['ffmpeg', '-nostdin', '-loglevel', 'error', '-n', '-f', 'rawvideo',
               '-pix_fmt', 'rgb24', '-s', '720x1280', '-r', str(FPS), '-i', '-',
               '-i', str(music), '-vf',
               'scale=out_color_matrix=bt709:out_range=tv,'
               # Untagged video is read as BT.601 or BT.709 depending on the player.
               'setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv',
               '-c:v', 'libx264', '-crf', '17', '-pix_fmt', 'yuv420p',
               '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(output)]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        with encoder.stdin as stream:
            for n in range(seconds * FPS):
                stream.write(film.frame(n / FPS).tobytes())
        if encoder.wait():
            raise RuntimeError('Film encoding failed')


def render(inputs, output):
    film = Film(inputs)
    with tempfile.TemporaryDirectory() as scratch:
        music = Path(scratch) / 'score.wav'
        write_score(music)
        encode(film, SECONDS, music, output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    render(args.inputs, args.output)
