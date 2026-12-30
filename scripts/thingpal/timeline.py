"""When every line, word, caption and shot happens, read from the recorded voice."""

import bisect
import functools
import json

import numpy as np
import soundfile
from scipy.signal import resample_poly

from picture import FPS, inputs_file
from stories import STORIES

RATE = 48000
TAIL = 2.1  # seconds the ending stays after the last word


class Timeline:
    def __init__(self, name):
        self.name, self.story = name, STORIES[name]
        with open(inputs_file('voice/words.json')) as file:
            said = json.load(file)
        self.cues, self.speech, words, now = {'start': 0.}, [], {}, .06
        for line, pause, _ in self.story['lines']:
            sound, rate = soundfile.read(inputs_file(f'voice/{line}.wav'))
            sound = resample_poly(sound, RATE, rate)
            sound = sound * .13 / np.sqrt(np.mean(sound[np.abs(sound) > .03] ** 2))  # every line equally loud
            now += pause
            self.cues[line] = now
            words[line] = [now + start for _, start in said[line]]
            for (word, _), start in zip(said[line], words[line]):
                self.cues.setdefault(f'{line}.{word}', start)
            self.speech.append((sound, now))
            now += len(sound) / RATE - .1
            self.cues[line + '$'] = now
        self.frames = round((now + TAIL) * FPS)
        self.length = self.frames / FPS
        self.finish = self.cues[self.story['lines'][-1][0] + '$'] + .12
        self.beat = 60 / self.story['tempo']
        # Bars are counted back from the finish, so the last word always lands on a downbeat.
        self.first_bar = self.finish - np.ceil(self.finish / (4 * self.beat)) * 4 * self.beat
        self.captions = self.caption_times(words)
        self.cuts = [self.at(shot['cue']) for shot in self.story['shots']]
        if self.cuts != sorted(self.cuts):
            raise ValueError(f'{name}: shots are out of order: {self.cuts}')

    @functools.lru_cache(None)
    def at(self, cue):
        for sign in '+-':
            if sign in cue:
                name, seconds = cue.rsplit(sign, 1)
                return max(0, self.cues[name] + float(sign + seconds))
        return self.cues[cue]

    def caption_times(self, words):
        """(start, end, text, start of each word) for every caption."""
        captions = []
        for line, _, texts in self.story['lines']:
            starts, first = words[line], 0
            count = sum(len(text.replace('|', ' ').split()) for text in texts)
            if texts and len(starts) != count:
                raise ValueError(f'{line}: {count} caption words, {len(starts)} spoken')
            for i, text in enumerate(texts):
                n = len(text.replace('|', ' ').split())
                end = starts[first + n] - .04 if i + 1 < len(texts) else self.cues[line + '$'] + .2
                captions.append([starts[first] - .04, end, text, starts[first:first + n]])
                first += n
        for caption, following in zip(captions, captions[1:]):
            caption[1] = min(caption[1], following[0])
        return captions

    def shot(self, now):
        """The shot on screen, its start and its end."""
        i = max(0, bisect.bisect_right(self.cuts, now + 1e-6) - 1)
        return self.story['shots'][i], self.cuts[i], (self.cuts + [self.length])[i + 1]

    def bounce(self, now):
        return abs(np.sin(np.pi * (now - self.first_bar) / self.beat))
