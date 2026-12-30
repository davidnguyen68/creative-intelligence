"""Render the private glowing-line Palm Reader film from its private production inputs."""

import argparse
from math import pi, sin
from pathlib import Path
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

from glow_score import SECONDS, VOICE, write_score
from render import FPS, SCREEN, SCREEN_FPS, SIZE, dot, ease, encode, font, recording, smooth, text

NIGHT = '#151126'
# The app's own primary and action colours, and the colours its scan gives the three lines.
VIOLET = '#6e6ae6'
PEACH = '#ffa05f'
LINES = [('Heart line', 'how you love', '#ff5f93'),
         ('Head line', 'how you think', '#43c6ff'),
         ('Life line', 'your energy', '#45e0a6')]
# Points sit on the creases of one reference frame of each shot: (seconds into the clip, the
# Heart, Head and Life lines, the palm outline whose skin is followed). New footage needs
# new points.
SHOTS = {
    'close': (1.5, [
        [(554, 730), (509, 712), (465, 690), (425, 664), (390, 635), (359, 604), (339, 573),
         (326, 540)],
        [(173, 573), (226, 584), (270, 611), (315, 648), (354, 684), (390, 726), (421, 761),
         (439, 783)],
        [(155, 595), (217, 604), (257, 630), (288, 675), (306, 723), (315, 777), (312, 830),
         (301, 878), (279, 923), (244, 956)],
    ], [(130, 620), (250, 520), (500, 620), (560, 720), (500, 940), (380, 1050), (180, 1040),
        (60, 820)]),
    'open': (4.0, [
        [(511, 746), (475, 733), (440, 710), (409, 686), (383, 658), (362, 628), (350, 599),
         (339, 576)],
        [(238, 627), (274, 630), (304, 645), (334, 671), (363, 697), (389, 727), (409, 756),
         (422, 781)],
        [(238, 627), (274, 638), (301, 664), (320, 694), (330, 730), (334, 769), (330, 806),
         (320, 838), (294, 871), (261, 894)],
    ], [(190, 660), (290, 580), (480, 650), (525, 750), (440, 920), (400, 980), (230, 960),
        (140, 760)]),
}
# The whole hand, traced on the open shot's reference frame, for its glowing outline.
HAND = [(169, 1001), (189, 927), (189, 895), (156, 824), (124, 760), (117, 721), (115, 670),
        (105, 580), (95, 496), (108, 480), (131, 482), (156, 509), (182, 567), (189, 618),
        (198, 657), (217, 670), (237, 631), (253, 567), (264, 451), (279, 355), (295, 278),
        (314, 262), (340, 265), (349, 291), (343, 349), (340, 445), (336, 541), (348, 545),
        (359, 451), (378, 349), (401, 259), (426, 244), (452, 249), (460, 271), (446, 349),
        (433, 451), (417, 554), (425, 567), (439, 528), (465, 432), (481, 336), (503, 304),
        (526, 310), (537, 336), (526, 413), (507, 509), (484, 606), (498, 628), (523, 580),
        (555, 522), (584, 458), (609, 437), (624, 455), (622, 483), (600, 548), (568, 618),
        (548, 683), (523, 766), (503, 824), (471, 895), (430, 972), (413, 1010), (401, 1110),
        (330, 1088), (253, 1049)]


def track(reference, frames, points, palm):
    """Return the points in every frame, moved with the palm from the reference frame."""
    mask = np.zeros(reference.shape, np.uint8)
    cv2.fillPoly(mask, [np.int32(palm)], 255)
    finder = cv2.SIFT_create(contrastThreshold=.01)
    origin, described = finder.detectAndCompute(reference, mask)
    matcher = cv2.BFMatcher()
    moved = []
    for frame in frames:
        found, other = finder.detectAndCompute(frame, None)
        pairs = [first for first, second in matcher.knnMatch(described, other, k=2)
                 if first.distance < .8 * second.distance]
        fit, _ = cv2.estimateAffine2D(np.float32([origin[p.queryIdx].pt for p in pairs]),
                                      np.float32([found[p.trainIdx].pt for p in pairs]),
                                      ransacReprojThreshold=4)
        moved.append(np.c_[points, np.ones(len(points))] @ fit.T)
    padded = np.pad(np.array(moved), ((2, 2), (0, 0), (0, 0)), mode='edge')
    return sum(w * padded[i:len(padded)-4+i] for i, w in enumerate([1, 4, 6, 4, 1])) / 16


def cut_out(frames, outline):
    """Return the hand's silhouette in consecutive frames, the first of which was traced."""
    small = [cv2.resize(f, (360, 640), interpolation=cv2.INTER_AREA) for f in frames]
    gray = [cv2.cvtColor(f, cv2.COLOR_RGB2GRAY) for f in small]
    rough = np.zeros((640, 360), np.uint8)
    cv2.fillPoly(rough, [np.int32(outline) // 2], 1)
    yy, xx = np.mgrid[0:640, 0:360].astype(np.float32)
    masks = []
    for number, frame in enumerate(small):
        if number:
            # The fingers move on their own, so the last silhouette follows the pixels' motion.
            flow = cv2.calcOpticalFlowFarneback(gray[number], gray[number-1], None, .5, 4, 21,
                                                3, 5, 1.2, 0)
            rough = cv2.remap(rough, xx + flow[..., 0], yy + flow[..., 1], cv2.INTER_NEAREST)
        # Only a narrow band is undecided: chair and table match skin and would otherwise join.
        mask = np.full(rough.shape, cv2.GC_BGD, np.uint8)
        mask[cv2.dilate(rough, np.ones((9, 9), np.uint8)) == 1] = cv2.GC_PR_BGD
        mask[rough == 1] = cv2.GC_PR_FGD
        mask[cv2.erode(rough, np.ones((9, 9), np.uint8)) == 1] = cv2.GC_FGD
        cv2.setRNGSeed(1)
        cv2.grabCut(frame[..., ::-1].copy(), mask, None, np.zeros((1, 65)), np.zeros((1, 65)), 3,
                    cv2.GC_INIT_WITH_MASK)
        rough = np.uint8((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD))
        rough = cv2.morphologyEx(rough, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        smoothed = np.uint8(cv2.GaussianBlur(cv2.resize(rough * 255, SIZE), (0, 0), 3) > 127)
        edges, _ = cv2.findContours(smoothed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        # Filled from its outer edge, so a speck inside the hand never gets an outline of its own.
        masks.append(cv2.drawContours(smoothed, edges, -1, 255, cv2.FILLED))
    return masks


def glow(frame, mask, color, strength=1):
    frame.paste(color, (0, 0, *SIZE), mask.point(lambda v: round(v * strength)))


def neon(frame, path, color, age):
    if age < 0:
        return
    progress = ease(age / .6)
    path = [tuple(p) for p in path[:max(2, round(progress * len(path)))]]
    wide = Image.new('L', SIZE)
    pen = ImageDraw.Draw(wide)
    pen.line(path, fill=230, width=22, joint='curve')
    glow(frame, wide.filter(ImageFilter.GaussianBlur(11)), color)
    # Supersampled, so the thin core stays smooth while the hand moves.
    core = Image.new('RGBA', (SIZE[0]*2, SIZE[1]*2))
    pen = ImageDraw.Draw(core)
    double = [(x*2, y*2) for x, y in path]
    for width, fill in [(17, color), (7, '#ffffff')]:
        pen.line(double, fill=fill, width=width, joint='curve')
        for end in [double[0], double[-1]]:
            dot(pen, *end, width / 2, fill)
    if progress < 1:
        dot(pen, *double[-1], 19, 'white')
    core = core.resize(SIZE, Image.Resampling.LANCZOS)
    frame.paste(core, (0, 0), core)


def hand_pills(t):
    if .9 <= t < 2.4:
        yield 0, (360, 1095), 'This is your heart line', 38, 'white', NIGHT, t - .9, 0
    if 2.5 <= t < 5:
        yield 1, (360, 1095), 'Where it ends is your first clue', 34, 'white', NIGHT, t - 2.5, 0
    if 3.5 <= t < 6.4:
        pulse = .07 * sin(pi * max(0, min(1, (t - 3.83) / .45)))
        yield 2, (330, 1194), 'Scan your palm', 42, PEACH, NIGHT, t - 3.5, pulse


LABELS = [(18, (470, 840), 60), (72, (392, 964), 34), (70, (22, 930), 60)]


def pill_size(words, size, age, pulse):
    width = round(font(size).getlength(words)) + 2 * size
    height = round(size * 2.1)
    scale = .86 + .14 * ease(age / .2) + pulse
    return (width, height), (round(width*scale), round(height*scale))


def pill(frame, center, words, size, fill, ink, age, pulse=0):
    """A rounded caption that pops in at its center."""
    if age < 0:
        return
    alpha = ease(age / .2)
    (width, height), scaled = pill_size(words, size, age, pulse)
    layer = Image.new('RGBA', (width, height))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle((0, 0, width-1, height-1), height//2, fill=fill)
    text(draw, height//2, words, size, ink, width//2)
    layer = layer.resize(scaled, Image.Resampling.LANCZOS)
    layer.putalpha(layer.getchannel('A').point(lambda v: round(v * alpha)))
    frame.paste(layer, (center[0] - layer.width//2, center[1] - layer.height//2), layer)


def label(frame, number, anchor, corner, attach, age):
    if age < 0:
        return
    name, meaning, color = LINES[number]
    alpha = ease(age / .25)
    x, y = corner[0], corner[1] + round((1-alpha) * 24)
    layer = Image.new('RGBA', SIZE)
    draw = ImageDraw.Draw(layer)
    near = (x + attach, y)
    draw.line([tuple(anchor), near], fill=color, width=4)
    dot(draw, *anchor, 8, color)
    draw.rounded_rectangle((x, y, x+240, y+92), 24, fill=NIGHT)
    draw.rounded_rectangle((x+16, y+22, x+24, y+70), 4, fill=color)
    draw.text((x+40, y+32), name, fill='white', font=font(33), anchor='lm')
    draw.text((x+40, y+66), meaning, fill='#d9d5f2', font=font(25), anchor='lm')
    layer.putalpha(layer.getchannel('A').point(lambda v: round(v * alpha)))
    frame.paste(layer, (0, 0), layer)


def banner(draw, words):
    draw.rounded_rectangle((70, 58, 650, 172), 30, fill=NIGHT)
    text(draw, 115, words, 52, 'white')


class Film:
    def __init__(self, inputs):
        self.clips = {'close': recording(inputs / 'close.mp4', 144, SIZE),
                      'open': recording(inputs / 'open.mp4', 192, SIZE)}
        self.screens = {'scan': recording(inputs / 'scan.mp4', 188, SCREEN),
                        'choice': recording(inputs / 'choice.mp4', 89, SCREEN)}
        for name in ['photo', 'result', 'lines']:
            self.screens[name] = Image.open(inputs / f'{name}.png').convert('RGB')
            if self.screens[name].size != SCREEN:
                raise ValueError(f'{name}.png must be 720 x 1560.')
        self.paths = {}
        for key, (at, lines, palm) in SHOTS.items():
            gray = [cv2.cvtColor(f, cv2.COLOR_RGB2GRAY) for f in self.clips[key]]
            paths = [smooth(points, 90) for points in lines]
            moved = track(gray[round(at * FPS)], gray, np.concatenate(
                paths + ([HAND] if key == 'open' else [])), palm)
            self.paths[key] = np.split(moved[:, :270], 3, axis=1)
            if key == 'open':
                # From 4 s, where the outline was traced, for as long as it is on screen.
                first = round(SHOTS[key][0] * FPS)
                self.masks = dict(enumerate(
                    cut_out(self.clips[key][first:first+35], moved[first, 270:]), first))

    def shot(self, t):
        if t < 5:
            return 'close', 12 + round(t * FPS)
        # The open palm plays forward to 9 s, then back, so it never jumps.
        number = round((4 + t - 5 if t < 9 else 8 - (t - 9)) * FPS)
        return 'open', min(number, len(self.clips['open']) - 1)

    def hand(self, t):
        key, number = self.shot(t)
        frame = Image.fromarray(self.clips[key][number])
        paths = [path[number] for path in self.paths[key]]
        if t >= 6.2:
            palm = Image.new('L', SIZE)
            center = paths[2][30]
            ImageDraw.Draw(palm).ellipse((center[0]-110, center[1]-140, center[0]+170,
                                          center[1]+170), fill=255)
            breath = .16 + .05 * sin(2.4 * t)
            glow(frame, palm.filter(ImageFilter.GaussianBlur(60)), '#b06cff',
                 breath * ease((t-6.2) / .8))
        if 5 <= t < 6.4:
            mask = Image.fromarray(self.masks[number])
            edge = ImageChops.subtract(mask.filter(ImageFilter.MaxFilter(9)),
                                       mask.filter(ImageFilter.MinFilter(5)))
            strength = ease((t-5.05) / .25) * (1 - ease((t-5.9) / .4))
            glow(frame, edge.filter(ImageFilter.GaussianBlur(13)).point(
                lambda v: min(255, v*3)), '#ff4fb0', strength)
            glow(frame, edge.filter(ImageFilter.GaussianBlur(2)), '#ffe4f4', strength)
        if t < 5:
            ages = [t - .55, -1, -1]
        else:
            ages = [t - 6.2, t - 8.1, t - 9.7]
        for path, (_, _, color), age in zip(paths, LINES, ages):
            neon(frame, path, color, age)
        draw = ImageDraw.Draw(frame)
        # Gone before the dissolve, or it would print over the next screen's title.
        if t < 12.5:
            banner(draw, 'Your heart line' if t < 5 else 'Your palm lines')
        if t >= 5:
            for i, (point, corner, attach) in enumerate(LABELS):
                label(frame, i, paths[i][point], corner, attach, t - VOICE[i+3])
        for _, *args in hand_pills(t):
            pill(frame, *args)
        if 5 <= t < 5.17:
            flash = 1 - abs(t - 5.04) / .13
            frame = Image.blend(frame, Image.new('RGB', SIZE, 'white'), max(0, min(1, flash)))
        return frame

    def phone(self, screen, title, t, start):
        canvas = Image.new('RGB', SIZE, NIGHT)
        haze = Image.new('L', SIZE)
        ImageDraw.Draw(haze).ellipse((40, 180, 680, 980), fill=150)
        canvas.paste(VIOLET, (0, 0, *SIZE), haze.filter(ImageFilter.GaussianBlur(150)))
        width = round(470 - 30 * (1 - ease((t - start) / .3)) + 4 * (t - start))
        height = round(width * SCREEN[1] / SCREEN[0])
        x, y = (SIZE[0] - width) // 2, 665 - height // 2
        radius = round(width * .12)
        draw = ImageDraw.Draw(canvas)
        draw.rounded_rectangle((x-11, y-11, x+width+10, y+height+10), radius+11,
                               fill='#05040a', outline='#4b4570', width=3)
        shown = screen.resize((width, height), Image.Resampling.LANCZOS)
        mask = Image.new('L', shown.size)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, width-1, height-1), radius, fill=255)
        canvas.paste(shown, (x, y), mask)
        text(draw, 76, title, 50, 'white')
        return canvas

    def recorded(self, key, seconds):
        frames = self.screens[key]
        return Image.fromarray(frames[max(0, min(len(frames) - 1, int(seconds * SCREEN_FPS)))])

    def app(self, t):
        if t < 14.4:
            screen = self.screens['photo'].copy()
            # A tap ring on Continue, so the still screen reads as being used.
            tap = (t - 13.85) / .4
            if 0 <= tap < 1:
                ring = Image.new('RGBA', SCREEN)
                radius = 20 + 90 * ease(tap)
                ImageDraw.Draw(ring).ellipse((360-radius, 1468-radius, 360+radius, 1468+radius),
                                             outline=(255, 255, 255, round(255*(1-tap))), width=10)
                screen.paste(ring, (0, 0), ring)
            return self.phone(screen, 'Take a photo', t, 12.5)
        if t < 16.1:
            # The scan runs faster than life: its full light-up in the ad's 1.7 seconds.
            canvas = self.phone(self.recorded('scan', 1.6 + (t - 14.4) * 2.6),
                                'It looks at your hand', t, 14.4)
            pill(canvas, (360, 1228), 'Sample hand', 27, 'white', NIGHT, t - 14.4)
            return canvas
        if t < 18:
            return self.phone(self.recorded('choice', .9 + (t - 16.1)),
                              'You match your line', t, 16.1)
        canvas = self.phone(self.screens['result'], 'Then meet your reading', t, 18)
        pill(canvas, (360, 1228), 'Sample reading', 27, 'white', NIGHT, t - 18)
        return canvas

    def end(self, t):
        canvas = Image.new('RGB', SIZE, NIGHT)
        haze = Image.new('L', SIZE)
        ImageDraw.Draw(haze).ellipse((60, 100, 660, 760), fill=190)
        canvas.paste(VIOLET, (0, 0, *SIZE), haze.filter(ImageFilter.GaussianBlur(120)))
        # The app's own drawing of a hand with its Heart line, cut from its screen.
        art = self.screens['lines'].crop((158, 126, 562, 686))
        rise = ease((t - 19.05) / .45)
        size = (round(390 * (.8 + .2 * rise)), round(541 * (.8 + .2 * rise)))
        art = art.resize(size, Image.Resampling.LANCZOS)
        mask = Image.new('L', size)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, size[0]-1, size[1]-1), 72, fill=255)
        canvas.paste(art, (360 - size[0]//2, 455 - size[1]//2), mask)
        draw = ImageDraw.Draw(canvas)
        if t >= 19.4:
            text(draw, 820, 'Palm Reader', 90, 'white')
        if t >= 19.6:
            text(draw, 908, 'Your palm is a map', 42, '#cfcbf5')
        pulse = .06 * sin(pi * max(0, min(1, (t - 20.6) / .5)))
        pill(canvas, (360, 1060), 'Read my palm', 54, PEACH, NIGHT, t - 19.8, pulse)
        return canvas

    def frame(self, t):
        if t < 12.5:
            return self.hand(t)
        if t < 13:
            return Image.blend(self.hand(t), self.app(t), ease((t - 12.5) / .5))
        return self.app(t) if t < 19 else self.end(t)


def render(inputs, output):
    film = Film(inputs)
    with tempfile.TemporaryDirectory() as scratch:
        music = Path(scratch) / 'score.wav'
        write_score(music, inputs)
        encode(film, SECONDS, music, output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    render(args.inputs, args.output)
