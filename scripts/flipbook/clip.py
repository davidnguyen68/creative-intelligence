"""A clip: who is on the ledge, what each one does, when and how fast. No pictures here, only numbers.

A clip file:  {"length": 10.7, "scene": "board", "cast": {"haru": {"x": 665, "does": [[0, "sulk"], [1.3, "idea", 1.0], ...]}}}
Each row is [start in seconds, action, speed]. An action lasts until the next row. A character is absent
before its first row. "camera": [[t, x, y, distance], ...] replaces the camera the actions bring.
"""
import json
import math

import haru
import kuku
import yuki

CHARACTERS = {'haru': haru, 'kuku': kuku, 'yuki': yuki}
SHOVE_TO_CRASH = .9  # a shoved clock lands this long after it leaves the ledge

# Places other than the board: one still each (art/scenes/<name>.png). width: how wide it is in scene units;
# ground: how far down the picture the friends' feet stand.
SCENES = dict(meadow=dict(width=1300, ground=.86), moon=dict(width=1200, ground=.95), kitchen=dict(width=1100, ground=.975))

EASE = {
    'io': lambda u: u * u * (3 - 2 * u),
    'out': lambda u: (lambda q: q * q * (3 - 2 * q))(u ** .65),
    'back': lambda u: (lambda q: 1 + 2.4 * (q - 1) ** 3 + 1.4 * (q - 1) ** 2)(.5 * u + .5 * u * u * (3 - 2 * u)),
    'lin': lambda u: u,
    'smooth': lambda u: u * u * (3 - 2 * u),
}


def ss(u):
    q = min(1, max(0, u))
    return q * q * (3 - 2 * q)


def ring(a, f=4.5, d=9):
    return math.exp(-d * a) * math.sin(2 * math.pi * f * a) if a >= 0 else 0


def wave(a, f, phase=0.):
    return math.sin(2 * math.pi * f * a + phase)


def tween(first, rows, t):
    """The parts at time t of an action. A new row for a part takes over from where the last one got to."""
    v = dict(first)
    last = {}
    for s, d, o, e in sorted(rows, key=lambda q: q[0]):
        # short moves are stretched so that each one is seen at 60 pictures a second
        if d < .09:
            d *= 1.25 if 'x' in o else 1.7
        elif d < .15 and e == 'back':
            d *= 1.5
        if t < s - 1e-6:
            break
        for k, to in o.items():
            last.setdefault(k, []).append((s, d, to, e))
    for k, moves in last.items():
        c = v.get(k, (0, 0, 0, 0) if k == 'look' else 0)
        for i, (s, d, to, e) in enumerate(moves):
            te = min(t, moves[i + 1][0]) if i + 1 < len(moves) else t
            u = EASE[e](min(1, max(0, (te - s) / d)))
            if k == 'look':
                c = tuple(a + (b - a) * u for a, b in zip((*c, *c)[:4], (*to, *to)[:4]))
            else:
                c = c + (to - c) * u
        v[k] = c
    return v


class Track:
    """One character's actions in time."""

    def __init__(self, name, spec, length):
        who = CHARACTERS[name]
        self.name, self.x, self.drawings = name, spec['x'], who.DRAWINGS
        self.bob = getattr(who, 'BOB', {})  # what a friend's 'bob' keeps gently moving
        self.rows = []
        for row in spec['does']:
            start, action, speed = row[0], row[1], row[2] if len(row) > 2 else 1.0
            if action not in who.ACTIONS:
                raise ValueError(f'{name} cannot "{action}"; it can: {", ".join(sorted(who.ACTIONS))}')
            if speed <= 0 or start < 0 or start >= length or (self.rows and start <= self.rows[-1][0]):
                raise ValueError(f'{name}: starts must rise inside the clip and speed must be above 0: {row}')
            self.rows.append((start, action, speed, who.ACTIONS[action]))

    def index(self, t):
        found = [i for i, row in enumerate(self.rows) if row[0] <= t + 1e-6]
        return found[-1] if found else None

    def end(self, i, length):
        return self.rows[i + 1][0] if i + 1 < len(self.rows) else length

    def events(self, length):
        out = []
        for i, (start, _, speed, act) in enumerate(self.rows):
            for a, name in act.get('events', []):
                t = start + a / speed
                if t < self.end(i, length) + 1e-6 and t < length:
                    out.append(dict(t=round(t, 4), type=name, who=self.name, x=self.x))
        return out

    def at(self, t):
        """(drawing, parts) at time t, or None while the character is not there yet."""
        i = self.index(t)
        if i is None:
            return None
        start, _, speed, act = self.rows[i]
        a = (t - start) * speed
        first, rows, draw = act.get('first', {}), act['rows'], act['draw']
        p = tween(first, rows, a)

        def add(k, v):
            p[k] = p.get(k, 0) + v

        rigid = act.get('rigid')  # whole parts only move and turn: no settling, breathing or squash
        if i and not rigid:  # a new pose arrives a little tall, then settles; ears and tail follow late
            add('sq', .04 * ring(a))
            for part, sign in (('earL', -1), ('earR', 1)):
                add(part, sign * .13 * ring(a - .03, 3.6, 7))
            add('tuft', .16 * ring(a - .03, 3.6, 7))
            tail = dict(side=1, stern=-1, laugh=1).get(draw)
            if tail:
                add('tail', tail * .2 * ring(a - .05, 2.6, 5))
        if not rigid:
            if i + 1 < len(self.rows) and act.get('anticipate', True):
                add('sq', -.03 * ss(1 - (self.rows[i + 1][0] - t) / .14))
            add('sq', .006 * wave(t, .6))
        self.live(act, a, p, add, tween(first, rows, max(0, a - .1)))
        for b in act.get('blinks', []):
            q = a - b
            if 0 < q < .22:
                p['lid'] = 2 * min(ss(q / .07), 1 - ss((q - .1) / .12))
        p['sq'] = max(-.04, min(.04, p.get('sq', 0)))
        return draw, p

    def live(self, act, a, p, add, before):
        """The movement an action keeps making: tails, shakes, hops, bounces."""
        kind, q0 = act.get('live'), ss(a / .16)

        def swing(k):
            add('tail', k * (1 - EASE['back'](min(1, a / .3))))

        if kind == 'soar':  # up and out of the picture
            u = min(1, a / act['air'])
            p['lift'] = 4200 * u * u
            add('earL', .18 * u)
            add('earR', -.18 * u)
        elif kind == 'fall':  # back down from above, and a bounce
            u = min(1, a / act['air'])
            p['lift'] = 4200 * (1 - u * u)
            b = a - act['air']
            add('sq', -.04 * math.exp(-9 * max(0, b)) * math.cos(18 * max(0, b)) * (b >= 0))
            add('paL', .09 * wave(a, 7) * (1 - u))
            add('paR', -.09 * wave(a, 7) * (1 - u))
        elif kind in ('side', 'shove'):
            add('tail', .07 * wave(a, .7) - 1.6 * (p.get('lean', 0) - before.get('lean', 0)))
            if kind == 'shove' and a < .36 and wave(a, 1.6, 2 * math.pi * .104) > 0:
                add('tail', .16)  # the tail thumps while Haru makes up their mind
        elif kind == 'stern':
            add('tail', .1 * wave(a, 1.5))
        elif kind == 'glare':
            swing(.55)
            add('tail', .07 * wave(a, 1.1) + .1 * ring(a - .05, 2.6, 5))
        elif kind == 'peek':
            swing(-.5)
            add('tail', .24 * wave(a, 1.9, .6))
            add('lean', .012 * wave(a, 3.8))
            add('x', 8 * wave(a, 3.8))
        elif kind == 'jump':
            u = min(1, a / act['air'])
            p['up'] = 300 * 4 * u * (1 - u)
            p['lift'] = (act.get('high', 1) - 1) * p['up']  # past the canvas, so the scene moves the whole picture
            add('arm', .42 * wave(a, 6.5))
            add('earR', (-.25 + .5 * u) * q0)
            add('lean', -.05 + .1 * u)
        elif kind == 'shock':  # shakes on the spot, mouth slowly giving up
            k, d = math.exp(-2.2 * a), wave(a, 9)
            add('x', 6 * d * k)
            add('paL', .09 * d * k)
            add('paR', -.09 * d * k)
            p['jaw'] = 26 * ring(a, 4, 6) - 44 * EASE['io'](min(1, max(0, (a - .42) / .25)))
        elif kind == 'whistle':  # the head goes with the notes; the mouth shuts to check on you
            b = a / .24
            h = math.sin(math.pi * b)
            add('head', .05 * q0 * math.sin(math.pi * b / 2 + .4))
            p['jaw'] = 16 * abs(h)
            add('sq', .012 * abs(h))
            w = ss((a - .88) / .1) * (1 - ss((a - 1.28) / .1))
            p['jaw'] *= 1 - w
            p['head'] = p['head'] * (1 - w) + .02 * w
        elif kind == 'laugh':
            h = abs(math.sin(math.pi * 4.4 * a))
            swing(.4)
            p['up'] = 36 * h
            add('sq', .03 * (h - .5))
            p['jaw'] = -22 + 42 * h
            add('head', .045 * math.sin(math.pi * 4.4 * a))
            add('paL', .07 * h)
            add('paR', -.07 * h)
            add('tail', .22 * wave(a, 2.2, .8))
        elif kind == 'bob':
            for part, (size, f) in self.bob.items():
                add(part, size * wave(a, f))
        elif kind == 'drop':
            u = min(1, a / act['air'])
            p['lift'] = 1500 * (1 - u * u)  # from above the canvas, so the scene moves the whole picture
            add('wingL', .24 * wave(a, 7) * (1 - u))
            add('wingR', -.3 * wave(a, 7) * (1 - u))
            b = a - act['air']
            add('sq', .04 * (1 - ss(-b / .08)) * (b < 0) - .04 * math.exp(-9 * max(0, b)) * math.cos(18 * max(0, b)) * (b >= 0))
            add('tuft', -.3 * ring(b, 3.5, 6))
        elif kind == 'giggle':
            h = abs(math.sin(math.pi * 4.4 * a))
            p['up'] = 60 * h
            add('sq', .03 * (h - .5))
            p['jaw'] = -14 + 30 * h
            add('head', .05 * math.sin(math.pi * 4.4 * a))
            add('tuft', .14 * wave(a, 4.4, 1.2))
            add('wingL', .22 * h)
            add('tail', .12 * wave(a, 2.2))
            add('footL', .12 * wave(a, 4.4))
        elif kind == 'duck':
            add('tuft', .2 * ring(a - .1, 3.2, 3.5) + .03 * wave(a, 1.6))
            add('x', 5 * wave(a, 11) * math.exp(-2 * a))
            add('footL', .08 * wave(a, 5) * math.exp(-1.5 * a))
            add('footR', -.08 * wave(a, 5) * math.exp(-1.5 * a))
        # Haru's expressions
        elif kind == 'plead':  # paws paddle and the whole cat bounces a little
            add('paL', .1 * wave(a, 2.4))
            add('paR', -.1 * wave(a, 2.4))
            add('head', .03 * wave(a, 1.2))
            p['up'] = 14 * abs(wave(a, 1.2))
            add('tail', .14 * wave(a, 2.2))
        elif kind == 'sob':
            add('x', 4 * wave(a, 8))
            add('head', .025 * wave(a, 2))
            add('paL', .07 * wave(a, 2))
            add('paR', -.07 * wave(a, 2))
        elif kind == 'bliss':
            add('lean', .035 * wave(a, .7))
            add('tail', .14 * wave(a, .9))
            add('head', .03 * wave(a, .7, .6))
        elif kind == 'loaf':  # puffs up and down, ears with it
            add('sq', .03 * wave(a, 2.6))
            add('earL', .1 * wave(a, 2.6))
            add('earR', -.1 * wave(a, 2.6))
            add('head', .02 * wave(a, 1.3))
        elif kind == 'yawn':  # stretches up as the mouth opens, then sags
            h = math.sin(math.pi * min(1, a / 1.1)) ** 2
            p['jaw'] = 24 * h
            add('sq', .03 * h)
            add('head', -.04 * h)
            add('earL', -.14 * h)
            add('earR', .14 * h)
        elif kind == 'rage':  # shakes all over, arms flapping, shouting
            add('x', 6 * wave(a, 11))
            add('paL', .11 * wave(a, 5))
            add('paR', -.11 * wave(a, 5))
            add('tail', .18 * wave(a, 5, 1))
            add('head', .02 * wave(a, 5))
            p['jaw'] = 18 * abs(wave(a, 2.5)) * q0
        elif kind == 'hug':  # opens the arms wide and bobs
            add('paL', .16 * wave(a, 1.5))
            add('paR', -.16 * wave(a, 1.5))
            p['up'] = 22 * abs(wave(a, 1.5))
            add('lean', .02 * wave(a, .75))
        elif kind == 'wink':  # tips the head and waves one paw
            add('head', .05 * q0)
            add('lean', .02 * wave(a, 1.1))
            add('paR', .18 * wave(a, 2.2) * q0)
            add('tail', .12 * wave(a, 1.1))
        elif kind == 'doubt':  # leans back for a better look
            add('lean', -.04 * q0)
            add('head', -.04 * ss((a - .2) / .3))
            add('paR', .07 * wave(a, 1.4))
        elif kind == 'huffy':  # turns up the nose
            add('lean', -.03 * q0)
            add('sq', .02 * wave(a, 1.2))
            add('earL', .12 * q0)
            add('earR', -.12 * q0)
        elif kind == 'swoon':  # little hops, paws up
            h = abs(math.sin(math.pi * 3 * a))
            p['up'] = 34 * h
            add('lean', .04 * wave(a, 1.5))
            add('paL', .08 * h)
            add('paR', -.08 * h)
        elif kind == 'smug':  # chin up, swaying
            add('head', -.04 * q0 + .015 * wave(a, .8))
            add('lean', .03 * wave(a, .8))
            add('earR', -.1 * ring(a - .4, 3, 4))
        elif kind == 'fret':  # a small tremble
            add('x', 3 * wave(a, 9))
            add('sq', .01 * wave(a, 2))
        elif kind == 'hoping':  # rises on its paws, waiting
            add('sq', .018 * q0 + .008 * wave(a, 1.4))
            add('lean', .02 * wave(a, .9))
        # poses made of whole parts (parts.py)
        elif kind == 'point':  # holds the arm out, the body following it a little
            add('arm', .025 * wave(a, 1.2) * q0)
            add('lean', .02 * q0 + .008 * wave(a, .8))
        elif kind == 'flap':  # the raised arm waves, with the motion marks at each end
            s = wave(a, 2.2)
            add('arm', .28 * s * q0)
            add('arm_jab', -36)  # behind the body far enough for both ends of the swing
            p['marks'] = int(abs(s) > .6)
            p['up'] = 12 * abs(s)
            add('lean', .018 * wave(a, 1.1))
        elif kind == 'run':  # the legs scissor under the tilted body, which bounces as they pass
            s = wave(a, act['stride'], -math.pi / 2)
            add('legL', .52 * (1 + s))
            add('legR', -.52 * (1 + s))
            add('arm', .22 * s)
            add('arm_jab', -36)
            add('legL_jab', -66)
            add('legR_jab', -50)
            p['up'] = 42 * (1 - s * s)
            p['marks'] = int(wave(a, 2 * act['stride']) > -.3)
        # the turtle
        elif kind == 'stroll':  # rocks from foot to foot until it arrives
            g = 1 - ss((a - act['walk'] + .25) / .25)
            h = wave(a, 2.2) * g
            p['up'] = 22 * abs(h)
            add('lean', .06 * h)
            add('footL', .16 * h)
            add('footR', .16 * h)
            add('armL', .12 * h)
            add('armR', .1 * h)
        elif kind == 'hello':
            g = q0 * (1 - ss((a - 1.1) / .2))
            add('armR', .22 * wave(a, 2.6) * g)
            add('head', .035 * wave(a, 1.3) * g)
            for part, (size, f) in self.bob.items():
                add(part, size * wave(a, f))
        elif kind == 'ponder':  # taps the chin and a foot, very slowly
            tap = max(0, wave(a, 1.6)) * q0
            add('hand', .05 * tap)
            add('footL', .09 * tap)
            add('head', .025 * wave(a, .5))
        elif kind == 'eek':
            k = math.exp(-2.5 * a)
            add('x', 8 * wave(a, 9) * k)
            add('armR', .24 * ring(a, 4, 5))
            add('footL', .14 * ring(a - .05, 3.5, 4))
        elif kind == 'chortle':
            h = abs(math.sin(math.pi * 4.4 * a))
            p['up'] = 40 * h
            add('sq', .03 * (h - .5))
            p['jaw'] = -12 + 26 * h
            add('head', .04 * math.sin(math.pi * 4.4 * a))
            add('armL', .18 * h)
            add('armR', -.07 * h)
        elif kind == 'flail':  # the tumble, then legs in the air and rocking on the shell
            u = min(1, a / .34)
            p['up'] = 260 * 4 * u * (1 - u)
            add('lean', -.45 * (1 - u) + .09 * wave(a, 1.5) * u)
            add('footL', .2 * wave(a, 3.2))
            add('footR', .14 * wave(a, 3.2, math.pi))
            add('armL', .1 * wave(a, 3.7))
            add('armR', .06 * wave(a, 3.7, 2))
        elif kind == 'tremble':
            add('x', 5 * wave(a, 12) * math.exp(-1.2 * a))
            add('head', .02 * wave(a, 6) * math.exp(-1.2 * a))
            add('footR', .12 * ring(a - .1, 3, 3))
        elif kind == 'snore':
            b = wave(a, .7)
            add('sq', .025 * b)
            p['jaw'] = 16 * max(0, b) * q0
            add('footR', .1 * wave(a, .7, 1.5))
            add('armR', .05 * wave(a, .7, 2.5))

    def change(self, t):
        """(time of a change of pose near t, half length, how far each drawing bends), or None."""
        for i, (start, _, _, act) in enumerate(self.rows):
            h, m = act['turn']
            if i and start - h < t < start + h:
                before = self.rows[i - 1][3]
                if before.get('rigid'):  # a pose made of whole parts cuts to the next drawing
                    return None
                if before.get('gentle'):  # leaving an expression bends no further than entering it does
                    m = min(m, before['turn'][1])
                return start, h, m
        return None


class Show:
    def __init__(self, spec):
        self.length = spec['length']
        self.scene = spec.get('scene', 'board')
        if self.scene != 'board' and self.scene not in SCENES:
            raise ValueError(f'no scene "{self.scene}"; there are: board, {", ".join(SCENES)}')
        unknown = set(spec['cast']) - set(CHARACTERS)
        if unknown or not spec['cast']:
            raise ValueError(f'the cast must name some of {", ".join(CHARACTERS)}: {sorted(unknown)}')
        self.tracks = {n: Track(n, c, self.length) for n, c in spec['cast'].items()}
        self.events = sorted((e for tr in self.tracks.values() for e in tr.events(self.length)), key=lambda e: e['t'])
        shoves = [e for e in self.events if e['type'] == 'shove']
        self.go = shoves[0]['t'] if shoves else None
        self.hit = None if self.go is None else round(self.go + SHOVE_TO_CRASH, 4)
        if self.hit is not None and self.hit < self.length:
            self.events = sorted(self.events + [dict(t=self.hit, type='crash', who=None, x=0)], key=lambda e: e['t'])
        self.pokes = [e['t'] for e in self.events if e['type'] == 'poke']
        owner = self.tracks.get('haru') or next(iter(self.tracks.values()))
        needs_clock = self.go is not None or self.pokes
        # by Haru's left paw; Kuku, alone, has it on the right
        self.clock = owner.x + (-339 if owner.name == 'haru' else 200) if needs_clock else None
        # which side the clock is shoved from decides which way it flies
        self.side = 1 if shoves and shoves[0]['x'] < (self.clock or 0) else -1
        self.camera_keys = self.camera_track(spec.get('camera'), owner)

    def camera_track(self, own, owner):
        if own:
            return [(t, (x, y, d), 'smooth') for t, x, y, d in own]
        keys = []
        for i, (start, _, speed, act) in enumerate(owner.rows):
            for a, (x, y, d), ease in act.get('camera', []):
                keys.append((min(start + a / speed, owner.end(i, self.length)), (x + owner.x - 665, y, d), ease))
        aside = -95 if owner.name == 'haru' else 100
        return sorted(keys, key=lambda k: k[0]) or [(0, (owner.x + aside, 420, 2900), 'lin')]

    def camera(self, t):
        keys = self.camera_keys
        if t <= keys[0][0]:
            return keys[0][1]
        for (t0, a, _), (t1, b, ease) in zip(keys, keys[1:]):
            if t <= t1:
                u = EASE[ease]((t - t0) / (t1 - t0)) if t1 > t0 else 1
                return tuple(p + (q - p) * u for p, q in zip(a, b))
        return keys[-1][1]

    def pushed(self, frames, fps):
        """How far the poking paw has slid the clock, in drawing pixels, for each picture."""
        push, out = 0, []
        tr = self.tracks.get('haru')
        for f in range(frames):
            t = f / fps
            now = tr.at(t) if tr else None
            if now and now[0] == 'side' and (self.go is None or t < self.go + .05):
                p = now[1]
                tip = p.get('x', 0) + 660 * math.sin(p.get('lean', 0)) + 20 * ss((abs(p.get('arm', 0)) - .15) / .1)
                push = min(push, tip + 62)
            out.append(push)
        return out


def load(path):
    with open(path, encoding='utf-8') as f:
        return Show(json.load(f))
