"""The two cuts of the Art Story "Guess the book" ad: what happens, and when (seconds).

`render.py` draws these events and `score.py` sounds them, so a time is changed here only.
"""

FPS = 30

# The board window on the page, and what the camera sees of the 1542 x 2008 picture: (cx, cy, zoom).
QUIZ = (60, 300, 960, 880)
WIDE = (60, 290, 960, 1250)
AXE = (QUIZ, 930, 1540, 1.14)
METAL = (QUIZ, 900, 1170, 0.86)
GIRL = (QUIZ, 380, 1330, 1.04)
LION = (QUIZ, 500, 900, 0.80)
MIDDLE = (QUIZ, 700, 1220, 0.70)
FULL = (WIDE, 771, 1004, 960 / 1542)

# Back to front, as the pieces overlap in the finished picture.
ORDER = ['lion', 'bench', 'smith', 'tinman', 'dorothy', 'toto', 'tinner', 'axe']

CUTS = {
    # Close to what rival puzzle ads run: someone keeps guessing, picks wrong, FAIL.
    'rival': dict(
        length=18.1,
        tray=['dorothy', 'lion', 'tinman', 'tinner'],
        slams={'axe': 0.50},
        drags={'dorothy': (2.9, 4.0), 'lion': (6.3, 7.5)},
        also={},
        camera=[(0.0, AXE), (2.5, AXE), (3.4, GIRL), (5.9, GIRL), (6.8, LION), (8.4, LION), (9.4, MIDDLE)],
        # time, x, y of the fingertip, pressed
        hand=[(0.9, 900, 1760, 0), (1.5, 240, 1420, 0), (2.1, 560, 1420, 0), ('grab', 'dorothy'),
              ('drop', 'dorothy'), (4.6, 830, 1420, 0), (5.3, 540, 1430, 0), ('grab', 'lion'), ('drop', 'lion'),
              (8.5, 860, 1430, 0), (9.4, 850, 1410, 0), (10.0, 540, 1395, 0), (10.15, 540, 1395, 1),
              (10.5, 560, 1430, 0), (11.2, 900, 2100, 0)],
        headlines=[(0.0, 10.1, 'Which book is this?'), (12.6, 14.8, 'Can you do better?')],
        chips=[(0.65, 2.9, 'CLUE 1 · an axe'), (4.15, 6.3, 'CLUE 2 · a girl in white'),
               (7.65, 10.1, 'CLUE 3 · a lion')],
        covers={'frankenstein': [(10.15, 'wrong')]},
        covers_gone=None,
        stamp=(10.2, 12.6, 'FAIL'),
        night=None,
        flashes=[],
        shakes=[(0.50, 14), (10.2, 18)],
        logo=None,
        end=14.8,
    ),
    # The surprise: every clue says Frankenstein, until a lion walks in.
    'twist': dict(
        length=22.4,
        tray=['tinman', 'dorothy', 'lion', 'tinner', 'smith', 'toto'],
        slams={'axe': 0.50},
        drags={'tinman': (1.6, 2.7), 'dorothy': (4.0, 5.1), 'lion': (8.2, 9.4),
               'tinner': (12.7, 13.35), 'smith': (13.6, 14.25), 'toto': (14.5, 15.15)},
        also={'bench': 2.7},  # the stool, bench and loose parts settle with the man on them
        camera=[(0.0, AXE), (1.3, AXE), (2.2, METAL), (3.5, METAL), (4.5, GIRL), (6.0, GIRL), (7.0, MIDDLE),
                (8.0, MIDDLE), (8.8, LION), (10.9, LION), (11.8, MIDDLE), (12.0, MIDDLE), (13.2, FULL)],
        hand=[(0.8, 900, 1760, 0), ('grab', 'tinman'), ('drop', 'tinman'), ('grab', 'dorothy'), ('drop', 'dorothy'),
              (5.8, 620, 1500, 0), (6.5, 540, 1395, 0), (6.65, 540, 1395, 1), (7.0, 580, 1450, 0),
              ('grab', 'lion'), ('drop', 'lion'), (10.4, 900, 1500, 0), (11.2, 850, 1395, 0),
              (11.35, 850, 1395, 1), (11.9, 870, 1450, 0), ('grab', 'tinner'), ('drop', 'tinner'),
              ('grab', 'smith'), ('drop', 'smith'), ('grab', 'toto'), ('drop', 'toto'), (15.8, 900, 2100, 0)],
        headlines=[(0.0, 6.65, 'Which book is this?'), (6.75, 9.45, 'Easy. Frankenstein.'),
                   (9.55, 11.35, '…wait. A LION?'), (11.45, 16.0, 'The Wonderful\nWizard of Oz'),
                   (16.0, 19.1, 'How many clues\ndid you need?')],
        chips=[(0.65, 1.6, 'CLUE 1 · an axe'), (2.85, 4.0, 'CLUE 2 · a man made of metal'),
               (5.25, 8.2, 'CLUE 3 · a girl in white'), (9.6, 11.4, 'CLUE 4 · a lion')],
        covers={'frankenstein': [(6.65, 'picked'), (9.55, 'wrong')], 'oz': [(11.35, 'right')]},
        covers_gone=11.85,
        stamp=None,
        night=(11.35, 12.2),  # dark until Oz is chosen, then daylight
        flashes=[0.05, 0.50, 2.75],
        shakes=[(0.50, 14), (9.4, 16)],
        logo=16.0,  # takes the emptied tray's place beside the last question
        end=19.1,
    ),
}


def grab_and_drop(cut):
    """(piece, grab time, drop time), in the order the hand does them."""
    return sorted(((name, a, b) for name, (a, b) in cut['drags'].items()), key=lambda d: d[1])
