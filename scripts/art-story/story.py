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
# The whole screen above the tray, as the game shows it.
SCREEN = (0, 0, 1080, 1575)
NEAR = (SCREEN, 520, 930, 1.06)
ROOM = (SCREEN, 700, 1004, 1575 / 2008)
ALONE = (SCREEN, 420, 1150, 1.08)

# Back to front, as the pieces overlap in the finished picture.
ORDER = ['lion', 'bench', 'smith', 'tinman', 'dorothy', 'toto', 'tinner', 'axe']

CUTS = {
    # Close to what rival puzzle ads run: trouble at once, a wrong try, then the fix.
    'rival': dict(
        length=16.6,
        tray=['toto', 'tinman', 'lion'],
        slams={},
        drags={'toto': (2.4, 3.3), 'tinman': (5.6, 6.5), 'lion': (7.4, 8.6)},
        also={'bench': 6.5, 'axe': 6.5},  # his bench and axe come back with him
        burst=(0.35, ['bench', 'tinman', 'toto', 'axe', 'lion']),  # her friends fly apart, the lion past the viewer
        miss=dict(piece='tinman', grab=3.9, drop=4.8, over='lion', home=5.25),
        camera=[(0.0, NEAR), (0.35, (SCREEN, 520, 930, 1.16)), (1.0, ROOM), (1.8, ALONE), (2.0, ALONE), (2.4, ROOM), (7.6, ROOM),
                (8.8, (SCREEN, 560, 960, 0.86)), (9.8, ROOM)],
        hand=[(1.9, 800, 1900, 0), ('grab', 'toto'), ('drop', 'toto'), ('grab', 'miss'), ('drop', 'miss'),
              (5.35, 560, 1500, 0), ('grab', 'tinman'), ('drop', 'tinman'), ('grab', 'lion'), ('drop', 'lion'),
              (9.4, 1250, 2050, 0), (10.8, 1200, 1980, 0), (11.3, 850, 1700, 0), (11.45, 850, 1700, 1),
              (11.8, 870, 1760, 0), (12.5, 960, 2150, 0)],
        headlines=[(0.0, 1.9, 'Someone scattered\nher friends!'), (1.9, 3.3, 'Bring them back'),
                   (3.3, 4.8, 'Her dog!'), (4.8, 5.6, 'Not there!'), (5.6, 6.5, 'Match the shape'),
                   (6.5, 8.6, 'A man made of tin!'), (8.6, 9.8, 'And a lion!'),
                   (9.8, 11.45, 'Which book is this?'), (11.45, 13.6, 'The Wonderful\nWizard of Oz!')],
        chips=[(1.9, 3.3, '0 of 3 friends'), (3.3, 6.5, '1 of 3 friends'), (6.5, 8.6, '2 of 3 friends'),
               (8.6, 9.8, '3 of 3 friends')],
        covers={'oz': [(11.45, 'right')]},
        covers_from=9.8,
        covers_gone=None,
        night=[(0.65, 0.0), (1.05, 1.0), (3.3, 1.0), (3.7, 0.68), (6.5, 0.68), (6.9, 0.36), (8.6, 0.36), (9.0, 0.0)],
        flashes=[0.35],
        shakes=[(0.0, 9), (0.18, 13), (0.35, 28), (4.8, 14), (8.6, 18)],
        logo=None,
        end=13.6,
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
