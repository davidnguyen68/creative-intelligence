"""Original score for the labelled-palm cut. No sample or audio inputs."""

import wave

import numpy as np

RATE = 48000
SECONDS = 23


def write_score(path):
    mix = np.zeros((RATE * SECONDS, 2))
    rng = np.random.default_rng(24)

    def add(at, signal, pan=0):
        start = round(at * RATE)
        target = mix[start:start + len(signal)]
        target += signal[:len(target), None] * np.sqrt([1 - pan, 1 + pan])

    def time(length):
        return np.arange(round(RATE * length)) / RATE

    def tone(note, seconds):
        return 2 * np.pi * 440 * 2 ** ((note - 69) / 12) * seconds

    def glass(at, note, gain, pan):
        t = time(1.85)
        phase = tone(note, t)
        bell = (np.sin(phase + .7 * np.sin(2.01 * phase) * np.exp(-15 * t))
                + .19 * np.sin(3.02 * phase) * np.exp(-7 * t))
        sound = gain * bell * np.minimum(t * 240, 1) * np.exp(-3.6 * t)
        add(at, sound, pan)
        add(at + .375, .18 * sound, -pan)
        add(at + .75, .08 * sound, pan)

    # Overlapping pad tails keep the scan dip from sounding like the player stopped.
    chords = [(50, 57, 64, 65), (46, 53, 60, 62), (43, 50, 58, 65), (45, 52, 55, 62)]
    for i in range(11):
        chord = chords[i % len(chords)]
        t = time(3.25)
        envelope = np.interp(t, [0, .45, 1.8, 3.25], [0, .065, .055, 0])
        for note, pan in zip(chord, [-.35, .4, .65, -.6]):
            phase = tone(note, t)
            add(2 * i, envelope * (np.sin(phase) + .55 * np.sin(1.003 * phase)), pan)
        for offset, degree, gain in [(0, 1, .18), (.75, 3, .12), (1.25, 2, .105)]:
            glass(2 * i + offset, chord[degree] + 12, gain, .36 - offset * .55)

    # Short accents correspond to the changing picture, not to a spoken script.
    for at, note in [(4.2, 74), (4.45, 77), (4.7, 81), (5.05, 86), (7, 81),
                     (9.25, 79), (13.25, 77), (16, 74), (18.5, 72), (20, 74)]:
        glass(at, note, .21, -.15)

    for beat in range(26):
        at = 5.5 + beat * .5
        t = time(.4)
        kick = np.sin(2 * np.pi * (51 * t + 2.5 * (1 - np.exp(-35 * t))))
        add(at, .41 * kick * np.minimum(1, t * 600) * np.exp(-12 * t))
        t = time(.45)
        bass = tone(chords[int(at // 2) % 4][0] - 12, t)
        add(at, .21 * np.sin(bass) * np.sin(np.pi * t / .45) ** 2)
        t = time(.14)
        for off, volume in [(.25, .047), (.39, .016)]:
            hiss = np.diff(rng.normal(size=len(t) + 1))
            add(at + off, volume * hiss * np.exp(-39 * t) * np.minimum(1, t * 400), .35)
        if beat % 2:
            rim = np.sin(tone(68, t)) + .42 * rng.normal(size=len(t))
            add(at, .12 * rim * np.exp(-36 * t) * np.minimum(1, t * 800), -.3)

    t = time(SECONDS)
    gain = np.interp(t, [0, .03, 3.2, 3.95, 4.25, 5.5, 18.25, 19, 20, 21, 22.95],
                    [0, .83, .83, .24, .32, 1, 1, .42, .58, .48, 0])
    mix = np.tanh(mix * gain[:, None] * 1.4)
    with wave.open(str(path), 'wb') as out:
        out.setparams((2, 2, RATE, 0, 'NONE', 'not compressed'))
        out.writeframes((mix * (28500 / np.max(np.abs(mix)))).astype('<i2').tobytes())
