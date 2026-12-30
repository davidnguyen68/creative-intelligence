"""One frame of a story: rays, phones, pets, badges, confetti and the caption."""

import bisect

import numpy as np

import picture
import stage
from picture import WIDTH, ease, spring

# The happy and the angry part of every pet's recording. Each repeats, because the face goes blank after it.
MOODS = (2.5, 4.3), (11, 12.5)
BADGES = {'star': picture.star, 'tag': picture.tag, 'dot': picture.dot}


class Film:
    def __init__(self, timeline):
        self.timeline, self.at = timeline, timeline.at

    def frame(self, now):
        shot, start, end = self.timeline.shot(now)
        age, bounce = now - start, self.timeline.bounce(now)
        if shot['mug']:
            frame = self.mug(shot, now, age / (end - start))
        elif shot['faces']:
            frame = stage.stare(shot['faces'], age, now)
        else:
            frame = picture.rays(*shot['colours'], now)
            for i, phone in enumerate(shot['phones']):
                self.phone(frame, shot, phone, i, now, age, age / (end - start), bounce)
            if shot['photo']:
                self.photo(frame, shot['photo'], now, bounce)
            for pet in shot['pets']:
                self.pet(frame, pet, start, now, bounce, shot['shake'])
            if shot['spotlight']:
                stage.spotlight(frame, *shot['spotlight'], age)
            for label in self.badges(shot, now, bounce):
                picture.put(frame, *label[1:])
            for label in self.titles(shot, now, age, bounce):
                picture.put(frame, *label[1:])
        for cue, point, count, kind in shot['bursts']:
            picture.burst(frame, now - self.at(cue), *point, count, kind)
        for label in self.captions(shot, now):
            picture.put(frame, *label[1:])
        if shot['flash'] and age < .1:
            frame += (255 - frame) * (.55 * (1 - age / .1))
        return np.clip(frame, 0, 255).astype(np.uint8)

    def phone(self, frame, shot, phone, i, now, age, done, bounce):
        second = phone['second'] + age * phone['speed']
        if phone['stop']:
            second = min(second, phone['stop'])
        for cue, part in phone['jumps']:
            if now >= self.at(cue):
                second = part + (now - self.at(cue)) * phone['speed']
        scale, low = 1 + shot['push'] * ease(done), 0
        if shot['enter'] == 'up':
            low = 1500 * (1 - spring(age * 1.35 + .05)) if age < 1.4 else 0
            low = max(low, low * .2)  # only a small swing past the top, to stay under the caption
        elif shot['enter'] == 'pop':
            scale *= .86 + .14 * spring(age * 1.7)
        shake, (x, y) = shot['shake'], phone['middle']
        place = stage.draw_phone(frame, phone['recording'], second, x + shake * np.sin(now * 61),
                                 y + low - 9 * bounce + shake * np.cos(now * 47), phone['width'], scale,
                                 phone['tilt'] + 1.5 * np.sin(now * 1.5 + i) + shake * .09 * np.sin(now * 53))
        for cue, button in phone['taps']:
            stage.draw_tap(frame, place, *button, now - self.at(cue), phone['width'] / 690)

    def photo(self, frame, photo, now, bounce):
        label, (x, y), leaves = photo
        gone = max(0, now - self.at(leaves))
        picture.put(frame, stage.snapshot(label), x - 5100 * gone ** 2, y - 6 * bounce - 400 * gone,
                    turn=-7 + (260 * gone if gone else 1.5 * np.sin(now * 2)))

    def pet(self, frame, pet, start, now, bounce, shake):
        since = now - (self.at(pet['enter']) if pet['enter'] else start)
        if since < 0:
            return
        (x, y), scale, turn = pet['feet'], pet['scale'], 0
        if pet['leap_from'] and since < .5:
            from_x, from_y, from_scale = pet['leap_from']
            done, arc = ease(since / .42), np.sin(np.pi * min(1, since / .42))
            x, y, scale = from_x + (x - from_x) * done, from_y + (y - from_y) * done - 300 * arc, from_scale + (scale - from_scale) * done
            turn = 12 * arc
        x += pet['lunge'] * (1 - bounce) ** 2 + shake * np.sin(now * 67 + scale * 9)
        turn += pet['lunge'] * .09 * (1 - bounce)
        second = pet['second'] + since
        first, last = next(mood for mood in MOODS if pet['second'] < mood[1])
        if second > last:
            second = first + (second - first) % (last - first)
        stage.draw_pet(frame, pet['name'], second, x, y - 12 * bounce * pet['bob'], scale,
                       pet['flip'], turn, pet['dark'])

    def mug(self, shot, now, done):
        near, nearer, wakes = shot['mug']
        zoom, since = near + (nearer - near) * ease(done), now - self.at(wakes)
        real, empty = stage.table()
        frame = stage.hazed(stage.zoomed(real if since < 0 else empty, zoom))
        if since >= 0:
            feet = stage.wake(frame, since, zoom, self.timeline.beat)
            picture.burst(frame, since, WIDTH / 2, feet - 480, 40, 'star')
        return frame

    # Labels are (name, layer, x, y, scale, seen, turn). The film check reads them too.
    def labels(self, now):
        shot, start, _ = self.timeline.shot(now)
        bounce = self.timeline.bounce(now)
        yield from self.badges(shot, now, bounce)
        yield from self.titles(shot, now, now - start, bounce)
        yield from self.captions(shot, now)

    def badges(self, shot, now, bounce):
        for badge in shot['badges']:
            since = now - self.at(badge['cue'])
            if since >= 0 and not (badge['until'] and now >= self.at(badge['until'])):
                yield (badge['words'][0], BADGES[badge['kind']](*badge['words']), *badge['middle'],
                       badge['scale'] * spring(since * 1.8 + .12) * (1 + .03 * bounce), 1,
                       4 * np.sin(now * 3) if badge['kind'] != 'tag' else 0)

    def captions(self, shot, now):
        if shot['ending']:
            return
        for start, end, text, words in self.timeline.captions:
            if start <= now < end:
                lit = max(0, bisect.bisect_right(words, now + .03) - 1)
                yield text, picture.words(text, lit), WIDTH / 2, 225, .8 + .2 * spring((now - start) * 2.4 + .06), 1, 0

    def titles(self, shot, now, age, bounce):
        if not shot['ending']:
            return
        story = self.timeline.story
        yield 'ThingPal', picture.logo(), WIDTH / 2, 200 - 6 * bounce, .5 + .5 * spring(age * 1.6), min(1, age / .12), 0
        asked = now - self.at(story['asks']) + .05
        yield story['question'], picture.words(story['question'], size=104), WIDTH / 2, 1610, .7 + .3 * spring(asked * 2), min(1, asked / .12), 0
        pressed = now - self.timeline.finish + .52
        yield 'Try ThingPal', picture.button(), WIDTH / 2, 1810, .8 + .2 * spring(pressed * 1.7), min(1, pressed / .15), 0
