"""Render the private Palm Reader film from its private production inputs."""

import argparse
from functools import lru_cache
from math import cos, pi, sin
from pathlib import Path
import subprocess
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

from score import SECONDS, write_score

SIZE = (720, 1280)
FPS = 30
INK = '#241e39'
CREAM = '#fff6e9'
MINT = '#76e5d1'
SCREEN = (720, 1560)
# Coordinates are registered to the unscaled cutout, so the tracking survives a zoom.
LINES = [
    ('Heart line', '#ff765e', [(361, 469), (307, 451), (259, 413), (234, 366)]),
    ('Head line', '#30c7b8', [(178, 405), (242, 416), (274, 452), (314, 496)]),
    ('Life line', '#a686ff', [(159, 446), (272, 373), (265, 551), (171, 584)]),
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


def curve(points, fraction):
    t = np.linspace(0, fraction, 90)[:, None]
    a, b, c, d = np.array(points)
    return [tuple(p) for p in (1-t)**3*a + 3*t*(1-t)**2*b + 3*t*t*(1-t)*c + t**3*d]


def illuminate(frame, index, age):
    if age < 0:
        return
    _, color, points = LINES[index]
    progress = ease(age / 1.18)
    path = curve(points, progress)
    x, y = path[-1]
    glow = Image.new('L', frame.size)
    pen = ImageDraw.Draw(glow)
    pen.line(path, fill=205, width=15, joint='curve')
    dot(pen, x, y, 17 - 9 * progress, 255)
    frame.paste(color, (0, 0, *frame.size), glow.filter(ImageFilter.GaussianBlur(8)))
    # Supersample the thin rim so it stays smooth while the hand moves.
    stroke = Image.new('RGBA', (960, 1040))
    pen = ImageDraw.Draw(stroke)
    local = [((u-140)*4, (v-340)*4) for u, v in path]
    for width, fill in [(40, '#fffaf1'), (28, color)]:
        pen.line(local, fill=fill, width=width, joint='curve')
        for point in [local[0], local[-1]]:
            dot(pen, *point, width / 2, fill)
    if progress < 1:
        dot(pen, *local[-1], 21, 'white')
    stroke = stroke.resize((240, 260), Image.Resampling.LANCZOS)
    frame.paste(stroke, (140, 340), stroke)


def label(frame, index, age):
    if age < .76:
        return
    name, color, _ = LINES[index]
    x, y = [(439, 810), (439, 910), (35, 993)][index]
    alpha = ease((age - .76) / .36)
    x += round((1-alpha) * (42 if index != 2 else -42))
    layer = Image.new('RGBA', (246, 82))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle((0, 0, 245, 81), radius=25, fill='#fffdfa')
    dot(draw, 32, 41, 11, color)
    text(draw, 40, name, 34, x=141)
    mask = layer.getchannel('A').point(lambda v: round(v * alpha))
    frame.paste(INK, (x, y+5, x+246, y+87), mask.point(lambda v: v//6))
    frame.paste(layer, (x, y), mask)


def recording(path, frames):
    raw = subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-i', str(path),
                          '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         check=True, stdout=subprocess.PIPE).stdout
    size = SCREEN[0] * SCREEN[1] * 3
    if len(raw) != size * frames:
        raise ValueError(f'{path.name} must hold {frames} frames of {SCREEN[0]} x {SCREEN[1]}.')
    return [Image.frombytes('RGB', SCREEN, raw[i:i+size]) for i in range(0, len(raw), size)]


class Film:
    def __init__(self, inputs):
        hand = Image.open(inputs / 'hand.png').convert('RGBA')
        self.mask = hand.getchannel('A')
        self.shadow = self.mask.filter(ImageFilter.GaussianBlur(12)).point(lambda a: a//3)
        self.hand = hand.convert('RGB')
        self.wood = Image.open(inputs / 'wood.png').convert('RGB')
        result = Image.open(inputs / 'result.png').convert('RGB')
        if hand.size != (492, 750) or self.wood.size != hand.size or result.size != SCREEN:
            raise ValueError('hand.png and wood.png must be 492 x 750, result.png 720 x 1560.')
        self.screens = {'scan': recording(inputs / 'scan.mp4', 27),
                        'choice': recording(inputs / 'choice.mp4', 112), 'result': [result]}
        # The outline stays still as the hand enters, then disappears with the ad layer.
        # One contour band of the blurred mask keeps the fingertips round and the sides smooth.
        self.outline = self.mask.filter(ImageFilter.GaussianBlur(7)).point(
            lambda v: round(255 * max(0, min(1, (v-28)/10, (74-v)/10))))
        self.outline.paste(0, (0, 650, 492, 750))

    def phone(self, key, elapsed):
        canvas = Image.new('RGB', SIZE, CREAM)
        draw = ImageDraw.Draw(canvas)
        choice = key == 'choice'
        text(draw, 95, 'Match your lines' if choice else 'Palm Reader', 56)
        width = round((474 if choice else 410) - 26 * (1-ease(elapsed/.31)))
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
        shot = shots[min(int(elapsed * FPS + .1), len(shots) - 1)]
        screen = shot.resize((width, height), Image.Resampling.LANCZOS)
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
        if 9.25 <= t < 13:
            return self.phone('choice', t-9.25)
        if 5.1 <= t < 6:
            return self.phone('scan', t-5.1)
        opening = t < 4
        scan = 4 <= t < 6
        entering = 1-ease((t-4)/.78) if scan else 0
        dx, dy = round(-22*entering), round(163*entering)
        scene = self.wood.copy()
        scene.paste('#321c0d', (dx-11, dy+7, dx+481, dy+757), self.shadow)
        scene.paste(self.hand, (dx, dy), self.mask)
        if scan:
            scene.paste('white', (0, 0, *scene.size), self.outline)
        if t >= 6:
            scene = ImageOps.grayscale(scene).convert('RGB')
        ages = [10, 10, 10] if opening else [t-7, t-13.25, t-16]
        for i, age in enumerate(ages):
            illuminate(scene, i, age)

        scale = 1.69 + .065 * sin(t * .76) if not scan else 1.66
        frame = scene.transform(SIZE, Image.Transform.AFFINE,
                                (1/scale, 0, 225 - 360/scale, 0, 1/scale, 422 - 655/scale),
                                resample=Image.Resampling.BICUBIC)
        draw = ImageDraw.Draw(frame)
        if opening:
            draw.rectangle((0, 0, 720, 187), fill=CREAM)
            text(draw, 53, 'S A M P L E   R E A D I N G', 26, '#68517b')
            text(draw, 118, 'The Empath', 80)
        elif scan:
            draw.rectangle((0, 0, 720, 187), fill=INK)
            text(draw, 69, 'Line up your palm', 51, 'white')
            draw.rounded_rectangle((107, 124, 613, 147), 12, fill='#665f7c')
            draw.rounded_rectangle((107, 124, 132+481*ease((t-4)/.99), 147), 12, fill=MINT)
        for i, age in enumerate(ages):
            label(frame, i, age)
        draw.rectangle((0, 1118, 720, 1280), fill=INK)
        footer = 'Palm Reader' if t < 6 else 'Find the lines' if t < 7 else 'Match your lines'
        text(draw, 1186, footer, 53, 'white')
        return frame


def render(inputs, output):
    film = Film(inputs)
    with tempfile.TemporaryDirectory() as scratch:
        music = Path(scratch) / 'score.wav'
        write_score(music)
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
                for n in range(SECONDS * FPS):
                    stream.write(film.frame(n / FPS).tobytes())
            if encoder.wait():
                raise RuntimeError('Film encoding failed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    render(args.inputs, args.output)
