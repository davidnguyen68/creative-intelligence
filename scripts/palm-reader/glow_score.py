"""Original music and effects for the glowing-line cut, mixed under its spoken lines."""

import wave

import numpy as np

RATE = 48000
SECONDS = 22
# When each of voice-0.wav to voice-5.wav starts; the captions and labels follow these.
VOICE = [.5, 2.4, 5.25, 7.0, 8.95, 10.85]


def read_voice(path):
    with wave.open(str(path), 'rb') as source:
        if source.getsampwidth() != 2 or source.getnchannels() != 1:
            raise ValueError(f'{path.name} must be a 16-bit mono WAV file.')
        rate = source.getframerate()
        sound = np.frombuffer(source.readframes(source.getnframes()), '<i2') / 32768
    length = round(len(sound) * RATE / rate)
    return np.interp(np.arange(length) * rate / RATE, np.arange(len(sound)), sound)


def write_score(path, inputs):
    mix = np.zeros((RATE * SECONDS, 2))
    speech = np.zeros(RATE * SECONDS)
    rng = np.random.default_rng(9)

    def add(at, signal, pan=0):
        start = round(at * RATE)
        target = mix[start:start + len(signal)]
        target += signal[:len(target), None] * np.sqrt([1 - pan, 1 + pan])

    def time(length):
        return np.arange(round(RATE * length)) / RATE

    def hertz(note):
        return 440 * 2 ** ((note - 69) / 12)

    def pluck(at, note, gain, pan=0):
        t = time(.9)
        phase = 2 * np.pi * hertz(note) * t
        tone = np.sin(phase) + .4 * np.sin(2 * phase) * np.exp(-9 * t) + .12 * np.sin(3 * phase)
        add(at, gain * tone * np.minimum(1, t * 300) * np.exp(-5 * t), pan)

    def chime(at, note):
        t = time(1.3)
        phase = 2 * np.pi * hertz(note) * t
        bell = np.sin(phase) + .5 * np.sin(2.76 * phase) * np.exp(-9 * t)
        add(at, .3 * bell * np.minimum(1, t * 500) * np.exp(-3.4 * t))

    def whoosh(at, length, gain):
        t = time(length)
        noise = rng.normal(size=len(t))
        # A narrowing moving average turns dull noise bright, which reads as something passing.
        dull = np.convolve(noise, np.ones(48) / 48, 'same') * 4
        bright = np.linspace(0, 1, len(t))
        add(at, gain * (dull * (1-bright) + noise * bright * .35) * np.sin(np.pi * t / length) ** 3)

    def pad(at, notes, length, gain):
        t = time(length)
        envelope = np.interp(t, [0, .5, length - .7, length], [0, gain, gain, 0])
        for note, pan in zip(notes, [-.5, .5, -.2, .2]):
            phase = 2 * np.pi * hertz(note) * t
            add(at, envelope * (np.sin(phase) + .5 * np.sin(1.004 * phase)), pan)

    # A light bed under the voice: one chord every two seconds, plucked in eighths.
    chords = [(57, 61, 64, 68), (54, 57, 61, 64), (50, 54, 57, 61), (52, 56, 59, 62)]
    for bar in range(7):
        chord = chords[bar % 4]
        start = bar * 2
        pad(start, chord, 2.6 if start < 12 else 1.2, .032)
        for step, degree in enumerate([0, 2, 1, 3, 2, 1, 3, 2]):
            at = start + step * .25
            if at < 12.9:
                pluck(at, chord[degree] + 12, .075 if step % 2 else .11, .3 * (-1) ** step)
        for beat in range(4):
            at = start + beat * .5
            if 5 <= at < 12.5:
                t = time(.3)
                kick = np.sin(2 * np.pi * (48 * t + 2.2 * (1 - np.exp(-32 * t))))
                add(at, .2 * kick * np.minimum(1, t * 600) * np.exp(-13 * t))

    whoosh(5.0, 1.45, .2)
    for at, note in [(13.0, 76), (13.5, 80), (14.0, 83)]:
        chime(at, note)
    pad(14.0, (64, 68, 71), 1.25, .045)

    # After a short breath, a warmer bed carries the app and the end card.
    for bar, at in enumerate(np.arange(15.5, 22, 1.625)):
        chord = chords[[2, 3, 1, 0][bar % 4]]
        pad(at, chord, 2.3, .06)
        for step, degree in enumerate([0, 2, 3]):
            pluck(at + step * .4, chord[degree] + 12, .09, .3 - .3 * step)
    whoosh(15.5, .5, .13)
    whoosh(20.55, .6, .13)
    for at, note in [(.55, 85), (7.0, 81), (8.95, 83), (10.85, 85), (19.25, 81), (19.8, 88)]:
        pluck(at, note, .13)

    for number, at in enumerate(VOICE):
        line = read_voice(inputs / f'voice-{number}.wav')
        start = round(at * RATE)
        target = speech[start:start + len(line)]
        target += line[:len(target)] * (.62 / np.max(np.abs(line)))

    # Music drops while someone speaks and returns slowly, so words stay clear on a phone.
    window = np.ones(RATE // 5) / (RATE // 5)
    talking = np.minimum(1, np.convolve(np.abs(speech) > .02, window, 'same') * 3)
    talking = np.convolve(talking, window, 'same')
    fade = np.interp(np.arange(len(speech)) / RATE, [0, .05, 21.2, 22], [0, 1, 1, 0])
    mix = np.tanh((mix * (1 - .55 * talking)[:, None] + speech[:, None]) * fade[:, None])
    mix *= 29000 / np.max(np.abs(mix))
    with wave.open(str(path), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes(mix.astype('<i2').tobytes())
