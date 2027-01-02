"""Start the party: when each thing happens, the words on screen and the tune the guests build.

Nothing here draws or makes a sound, so the plan can be read and tested on its own.
"""

LENGTH = 30.0
# When the finger touches each guest and when that guest lands. A guest lands every 3.5 seconds,
# on a beat of the tune, and the two seconds after it are left free to look and listen.
TOUCH = [0.7, 4.5, 8.0, 11.5, 15.0, 18.5, 22.0]
LAND = [2.5, 6.0, 9.5, 13.0, 16.5, 20.0, 23.5]
# The guests start to dance, the picture starts to grow, and the end card takes over.
LIVE, FIN, END = 24.0, 24.5, 27.5

# Who plays: the fiddler, then one more for each guest in the order they land.
PLAYERS = ['a fiddle', 'a cello', 'a drum', 'clapping hands', 'a flute', 'an accordion', 'sleigh bells', 'a second fiddle']
HOOK, TASK, TIP = 'He is playing to an empty room.', 'Start the party', 'Drag each guest to its outline'
MISSING, PAYOFF = 'One guest is still missing.', 'Now they dance.'
BOOK, AUTHOR = 'A Christmas Carol', 'by Charles Dickens'


def players(at):
    """How many are playing at this second: 1 to 8."""
    return 1 + sum(at >= land for land in LAND)


BAR = 1.0  # six quavers, two beats
QUAVER = BAR / 6
UPBEAT = 0.5  # three quavers lead in, so beats fall on the half second

# The tune, one list of six quavers per bar; None holds the note before it.
A_PART = [
    [74, 78, 81, 83, 81, 78],
    [76, 78, 79, 81, 78, 74],
    [79, 83, 86, 83, 79, 83],
    [81, 76, 73, 76, None, 69],
    [74, 78, 81, 83, 81, 78],
    [83, 86, 83, 81, 78, 81],
    [79, 83, 79, 76, 73, 76],
    [74, None, 78, 74, None, 69],
]
B_PART = [
    [86, None, 81, 83, 81, 78],
    [79, 83, 86, 88, 86, 83],
    [86, None, 81, 83, 81, 78],
    [76, 78, 79, 81, 85, 88],
    [86, 85, 86, 83, 81, 78],
    [79, 83, 86, 83, 79, 83],
    [81, 85, 88, 85, 81, 76],
    [74, None, 78, 74, None, None],
]
RUN = [76, 78, 79, 81, 83, 85]  # the bar that waits for the last guest
A_CHORDS = ['D', 'D', 'G', 'A', 'D', 'Bm', 'GA', 'D']
B_CHORDS = ['D', 'G', 'D', 'A', 'D', 'G', 'A', 'D']
# bass root, bass fifth, then the notes of the chord
CHORD = {
    'D': (38, 45, (62, 66, 69)),
    'G': (43, 38, (59, 62, 67)),
    'A': (45, 40, (57, 61, 64)),
    'Bm': (47, 42, (59, 62, 66)),
}
SCALE = (2, 4, 6, 7, 9, 11, 13)  # D major, as semitones above C


def bars():
    """Every bar of the film in order: (notes, chord name)."""
    tune = list(zip(A_PART, A_CHORDS)) + list(zip(B_PART, B_CHORDS))
    tune += list(zip(A_PART[:6], A_CHORDS[:6])) + [(RUN, 'A')]
    tune += [(B_PART[i], B_CHORDS[i]) for i in (0, 1, 2, 6)]
    return tune


def third_below(note):
    """The harmony line: two steps down the scale."""
    octave, step = divmod(note - 2, 12)
    i = SCALE.index(step + 2) - 2
    return 12 * octave + SCALE[i % 7] + (0 if i >= 0 else -12)


def held(notes):
    """(quaver index, note, quavers held) for one bar."""
    out = []
    for i, note in enumerate(notes):
        if note is None:
            continue
        length = 1
        while i + length < 6 and notes[i + length] is None:
            length += 1
        out.append((i, note, length))
    return out
