"""Measurements taken straight from the samples. Standard library only, so the tests need no install."""

from array import array
import math
import subprocess
import sys

RATE = 16000  # Hz: what all three listening models take.
STEP = RATE // 100  # one level reading every 10 ms
FLOOR = -60.0  # dBFS; below this, changes are codec noise and must not count as hits


def decode(video, start=0.0, end=None, rate=RATE, channels=1):
    """The first audio stream as signed 16-bit samples, by default mono at RATE."""
    command = ['ffmpeg', '-v', 'error', '-nostdin', '-i', str(video), '-ss', str(start)]
    if end is not None:
        command += ['-t', str(end - start)]
    # A late-starting stream is padded, so every time in the report is a time in the video.
    command += ['-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0',
                '-ac', str(channels), '-ar', str(rate), '-f', 's16le', '-']
    samples = array('h', subprocess.run(command, check=True, capture_output=True).stdout)
    if sys.byteorder == 'big':
        samples.byteswap()
    return samples


def lifted(samples, floor=-45.0, most=20.0):
    """A quiet track raised toward full scale, by at most `most` dB, or None when it holds next to nothing."""
    peak = max(map(abs, samples), default=0)
    if peak < 32768 * 10 ** (floor / 20):
        return None
    gain = max(1.0, min(10 ** (most / 20), .7 * 32767 / peak))
    return array('h', (round(v * gain) for v in samples))


def levels(samples):
    """Level of each 10 ms in dBFS."""
    found = []
    for i in range(0, len(samples) - STEP + 1, STEP):
        power = sum(v * v for v in samples[i:i + STEP]) / STEP
        found.append(max(FLOOR, 10 * math.log10(power / 32768 ** 2)) if power else FLOOR)
    return found


def silences(db, below=-50.0, shortest=.3):
    """(start, end) seconds of each quiet stretch."""
    found, first = [], None
    for i, level in enumerate(db + [0.0]):
        if level < below:
            first = i if first is None else first
        elif first is not None:
            if i - first >= round(shortest * 100):
                found.append((first / 100, i / 100))
            first = None
    return found


def hits(db, jump=9.0, audible=-40.0, apart=.15):
    """Seconds at which the level jumps: taps, impacts, drum hits and abrupt entries."""
    found = []
    for i, level in enumerate(db):
        before = min(db[max(0, i - 3):i], default=FLOOR)
        if level > audible and level - before >= jump and (not found or i / 100 - found[-1] >= apart):
            found.append(i / 100)
    return found


def tempo(db):
    """(beats a minute, strength 0 to 1) of the most regular pulse between 60 and 200, or None."""
    # A held note ripples by a fraction of a decibel in a regular pattern that is not a beat.
    rises = [max(0.0, b - a - 1) for a, b in zip(db, db[1:])]
    if len(rises) < 400:
        return None
    # A beat rarely falls on a whole number of readings, so spread each rise over its neighbours.
    spread = [(a + 2 * b + c) / 4 for a, b, c in zip([0.0] + rises, rises, rises[1:] + [0.0])]
    mean = sum(spread) / len(spread)
    wave = [v - mean for v in spread]
    energy = sum(v * v for v in wave) / len(wave)
    if not energy:
        return None
    match = {lag: sum(a * b for a, b in zip(wave, wave[lag:])) / (len(wave) - lag) / energy
             for lag in range(29, 102)}
    peaks = [lag for lag in range(30, 101) if match[lag] >= match[lag - 1] and match[lag] >= match[lag + 1]]
    if not peaks:
        return None
    best = max(peaks, key=match.get)
    # Two beats repeat as well as one does; take the single beat when it is nearly as clear.
    best = next((lag for lag in peaks if lag < best and match[lag] >= .8 * match[best]
                 and abs(best / lag - round(best / lag)) < .08), best)
    if match[best] < .15:
        return None
    left, middle, right = match[best - 1], match[best], match[best + 1]
    bend = left - 2 * middle + right
    lag = best + (.5 * (left - right) / bend if bend else 0)
    return 6000 / lag, min(1.0, match[best])
