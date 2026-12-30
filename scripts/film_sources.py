"""Read the selected renderer's own captions, voice cues and app shots, without rendering video."""

from collections import defaultdict
from math import ceil, exp


class Timeline:
    def __init__(self, size, fps, length):
        self.width, self.height = size
        self.fps = fps
        self.frames = [{} for _ in range(length)]
        self.marked = [set() for _ in range(length)]
        self.screens = []
        self.speech = []

    def say(self, line, first, end, *names):
        self.speech.append((line, first, end, names))

    def screen(self, first, end, box=(.30, .31, .70, .66)):
        # Fractions of the picture inside the filmed phone, away from the hands and the captions.
        self.screens.append((first, end, box))

    def mark(self, name, first, end):
        for start, stop, _ in self.screens:
            for f in range(max(first, start), min(end, stop)):
                self.marked[f].add(name)


def scale_box(box, centre, scale):
    return tuple(c + (v - c) * scale for v, c in zip(box, centre * 2))


def layer_box(path):
    from PIL import Image
    with Image.open(path) as layer:
        box = layer.getchannel('A').getbbox()
        if not box:
            raise ValueError(f'empty caption layer: {path.name}')
        return box


def norna(inputs, story, voice):
    import cv2
    from PIL import Image
    import ending
    import picture
    import script
    import stories

    if story not in stories.LENGTH or voice not in script.VOICES:
        raise ValueError('choose rain, friends or person and male or female')
    picture.use(inputs)
    film = Timeline((picture.WIDTH, picture.HEIGHT), picture.FPS, stories.LENGTH[story])
    if story == 'friends':
        film.screen(100, 440, (.16, .56, .84, .95))  # the friends keep moving above the app
    elif story == 'rain':
        film.screen(120, 500)
        film.mark('reading', stories.GLEAM[0] + 1, stories.GLEAM[1])
    else:
        film.screen(0, 320)
        film.screen(400, 540)

    cues = defaultdict(list)
    for (line, offset), rows, height, size, first, leave in script.groups(story, voice):
        name = f'{line} at {first}'
        cues[line, offset].append(name)
        # The renderer crops at the frame edge. Measure ink before cropping, excluding shadow padding.
        words = []
        for x, y, _, ink, _, start in script.Captions.words(rows, height, size):
            dx, dy, w, h = cv2.boundingRect((ink[..., 0] > 0).astype('uint8'))
            words.append((x + dx, y + dy, w, h, start))
        for f in range(max(0, first), min(leave, len(film.frames))):
            visible = [(x, round(y + 14 * max(0, 1 - (f - start + 1) / 5) ** 2), w, h)
                       for x, y, w, h, start in words if f >= start]
            film.frames[f][name] = (min(x for x, y, w, h in visible), min(y for x, y, w, h in visible),
                                    max(x+w for x, y, w, h in visible), max(y+h for x, y, w, h in visible))
    with Image.open(inputs / 'app/wordmark.png') as logo:
        x, y, right, bottom = logo.getchannel('A').getbbox()
        left = (film.width - round(logo.width * .68)) // 2
    for f in range(stories.ENDING[story] + ending.NAME + 1, len(film.frames)):
        seen = picture.smooth((f - stories.ENDING[story] - ending.NAME) / 8)
        top = int(165 + 14 * (1 - seen))
        film.frames[f]['Norna'] = (left + x*.68, top + y*.68, left + right*.68, top + bottom*.68)
    cues['chapter', 0].append('reading')
    for line, a, b, first, _ in script.SCRIPT[story]:
        audio, times = script.spoken(voice, line, a, b)
        end = first + ceil(len(audio) * film.fps / script.RATE)
        if line.endswith('-end'):
            following = first + int(times[1] * film.fps)
            film.say('Norna', first, following, 'Norna')
            first = following
        film.say(f'{line} words {a+1}-{b}', first, end, *cues[line, a])
    return film


def face_reader(inputs, story, voice):
    import ending
    import picture
    import script
    import stories

    if story not in stories.LENGTH or voice not in script.VOICES[story]:
        raise ValueError('choose photo with friends, or angry or guess with male or female')
    picture.use(inputs)
    film = Timeline((picture.WIDTH, picture.HEIGHT), picture.FPS, stories.LENGTH[story])
    if story == 'guess':
        film.screen(0, 100)
        film.screen(300, 560)
        for f in (*range(100, 300), *range(560, 620)):
            for label, _, x, y, w, _, scale in stories.choice_layout(f, voice):
                film.frames[f][label] = scale_box((x-w, y-56, x+w, y+56), (x, y), scale)
    elif story == 'photo':
        film.screen(120, 480)
    else:
        film.screen(180, 540)

    cues = defaultdict(list)
    for line, rows, y, leave, side, times in script.groups(story, voice):
        first = times[0] - 2
        name = f'{line} at {first}'
        cues[line].append(name)
        _, _, _, x, w, h = script.Captions.layout(rows, side)
        box = (x-w, y-h, x+w, y+h + (34 if side else 0))
        for f in range(max(0, first), min(leave, len(film.frames))):
            scale = .8 + .2 * picture.spring((f - first + 1) / 7)
            film.frames[f][name] = scale_box(box, (film.width / 2 + side * 300, y), scale)

    # These spoken lines are typeset in the ending rather than the dialogue pills.
    for start, text, y, size, weight, colour in ending.TITLES:
        first = stories.ENDING[story] + start
        for f in range(first, len(film.frames)):
            if f < first + 8:
                box = ending.words(text, y, size, weight, colour, (f - first + 1) / 8).getbbox()
            film.frames[f][text.replace('\n', ' ')] = box

    windows = {'assume': (260, 376), 'deeply': (376, 480), 'remembers': (360, 540), 'warm': (440, 560)}
    for line, first, _ in script.SCRIPT[story]:
        audio, _ = script.spoken(voice, line)
        end = first + ceil(len(audio) * film.fps / script.RATE)
        if line in stories.READINGS:
            try:
                person, page, index, starts = stories.reading(story, voice, line)
            except StopIteration:
                film.say(f'{line} reading', first, end, line)
                continue
            boxes = stories.words(person)[page][index:index + len(starts)]
            start, stop = windows[line]
            if (len(boxes) == len(starts) and starts[-1] < stop
                    and all(w > 0 and h > 0 for _, x, y, w, h in boxes)):
                film.mark(line, max(start, starts[0]), stop)
            if line in script.READ_ON:
                film.say(line, first, starts[0], *cues[line])
            film.say(f'{line} reading', starts[0], end, line)
        elif line in script.READ_ON:
            film.say(f'{line} reading', first, end, line)
        elif line in ('end', 'end-photo'):
            question = script.starts(story, voice, line)[2]
            film.say(line, first, question, 'Face Reader')
            film.say('question', question, end, 'What does your face say?')
        elif line == 'options':
            film.say(line, first, end, *stories.CHOICES)
        else:
            film.say(line, first, end, *cues[line])
    return film


def clipkeep(inputs, story, voice):
    import ending
    import render
    import score
    import screen

    if story not in render.NAMES or voice:
        raise ValueError('choose dog, cat or raccoon without a voice option')
    film = Timeline((render.WIDTH, render.HEIGHT), render.FPS, render.FRAMES)
    film.screen(screen.OPEN, ending.START)
    files = render.layer_files(story)
    for name, first, end in [*render.CAPTIONS, ('name', ending.START + ending.NAME, render.FRAMES),
                             ('line', ending.START + ending.LINE, render.FRAMES)]:
        x, y, right, bottom = layer_box(inputs / files[name])
        for f in range(first + (name != 'hook'), end):
            if name in ('line', 'name'):
                down = int((1 - render.ease_out((f - first) / 11)) * 46)
            else:
                down = 0 if name == 'hook' else int((1 - render.ease_out((f - first) / 7)) * 30)
            film.frames[f][name] = (x, y + down, right, bottom + down)
    names = {f'{story}-hook': ('hook',), 'gone': ('gone-line',), 'copy': ('step-1',), 'open': ('step-2',),
             'saved': ('saved',), f'{story}-watch': ('step-3', 'offline'), 'end': ('name', 'line')}
    for line, first in score.LINES[story]:
        audio = score.read_line(inputs / 'voice' / f'{line}.wav')
        film.say(line, first, first + ceil(len(audio) * film.fps / score.RATE), *names.get(line, ()))
    return film


def paperly(inputs, story, voice):
    import endcard
    import render
    import shot
    import track

    if story or voice:
        raise ValueError('Paperly has no story or voice option')
    film = Timeline(track.SIZE, render.FPS, render.FRAMES)
    film.screen(ceil(shot.SETTLED * film.fps), ceil(endcard.COVER * film.fps))
    words, button = [layer_box(inputs / name) for name in render.LAYERS[1:]]
    for f, frame in enumerate(film.frames):
        t = f / film.fps
        rise = endcard.spring(t, endcard.UNCOVER + .02, .4)
        if rise:
            frame['title'] = tuple(v + (70 * (1 - rise) if i % 2 else 0) for i, v in enumerate(words))
        scale = endcard.spring(t, endcard.BUTTON, .38)
        if scale:
            scale *= 1 + .035 * sum(exp(-(((t - at) / .09) ** 2)) for at in endcard.PULSES)
            frame['button'] = tuple(v * scale + (1690 - 115 * scale if i % 2 else 540 * (1 - scale))
                                    for i, v in enumerate(button))
    return film


def palm_reader(inputs, story, voice):
    import glow
    import glow_score
    import render

    if story not in ('labelled', 'glow') or voice:
        raise ValueError('choose labelled or glow without a voice option')
    source = glow if story == 'glow' else render
    film = Timeline(source.SIZE, source.FPS, source.SECONDS * source.FPS)
    if story == 'labelled':
        film.screen(16 * film.fps, len(film.frames))
        for f in range(16 * film.fps):
            for i, age in enumerate(render.line_ages(f / film.fps)):
                x, y, alpha = render.label_position(i, age)
                if alpha:
                    film.frames[f][render.LINES[i][0]] = (x, y, x+246, y+82)
        return film
    film.screen(13 * film.fps, 19 * film.fps)
    for i, at in enumerate(glow.VOICE):
        name = f'voice-{i}'
        audio = glow_score.read_voice(inputs / f'{name}.wav')
        film.say(name, round(at * film.fps), ceil((at + len(audio) / glow_score.RATE) * film.fps), name)
    for f in range(13 * film.fps):
        t = f / film.fps
        for i, (cx, cy), text, size, _, _, age, pulse in glow.hand_pills(t):
            _, (w, h) = glow.pill_size(text, size, age, pulse)
            x, y = cx - w//2, cy - h//2
            film.frames[f][f'voice-{i}'] = (x, y, x+w, y+h)
        for i, (_, (x, y), _) in enumerate(glow.LABELS, 3):
            age = t - glow.VOICE[i]
            if age > 0:
                y += round((1 - render.ease(age / .25)) * 24)
                film.frames[f][f'voice-{i}'] = (x, y, x+241, y+93)
    return film


def thingpal(inputs, story, voice):
    import film as renderer
    import picture
    import stories
    import timeline

    if story not in stories.STORIES or voice:
        raise ValueError('choose look, fight or three without a voice option')
    picture.use(inputs)
    times = timeline.Timeline(story)
    drawn = renderer.Film(times)
    film = Timeline((picture.WIDTH, picture.HEIGHT), picture.FPS, times.frames)
    for f, frame in enumerate(film.frames):
        for name, layer, x, y, scale, seen, _ in drawn.labels(f / film.fps):
            if seen > 0:
                box = layer.getchannel('A').getbbox()
                frame[name] = scale_box((box[0] + x - layer.width / 2, box[1] + y - layer.height / 2,
                                         box[2] + x - layer.width / 2, box[3] + y - layer.height / 2), (x, y), scale)
    for shot, start, end in zip(times.story['shots'], times.cuts, times.cuts[1:] + [times.length]):
        for phone in shot['phones']:
            if not phone['recording'].startswith('empty'):  # a still room behind the pets
                settled = .5 if shot['enter'] else 0
                (x, y), w = phone['middle'], phone['width']
                film.screen(ceil((start + settled) * film.fps), ceil(end * film.fps),
                            tuple(v / size for v, size in zip((x - .36*w, y - .5*w, x + .36*w, y + .5*w), (film.width, film.height) * 2)))
    asks = times.at(times.story['asks'])
    for line, _, captions in times.story['lines']:
        first, end = (ceil(times.at(cue) * film.fps) for cue in (line, line + '$'))
        if captions:
            film.say(line, first, end, *captions)
        else:
            film.say(line, first, ceil(asks * film.fps), 'ThingPal')
            film.say('question', ceil(asks * film.fps), end, times.story['question'])
    return film


SOURCES = {'norna': norna, 'face-reader': face_reader, 'clipkeep': clipkeep,
           'paperly': paperly, 'palm-reader': palm_reader, 'thingpal': thingpal}
