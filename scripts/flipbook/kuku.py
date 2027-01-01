"""Kuku: the studio's chick stickers, cut into tuft, wings, feet, tail and sign. The shape of haru.py.

Kuku does not blink: the eyes carry lashes that a closing lid would have to redraw.
"""
import math

# the round sign and its stick, with room for the ink outline
SIGN = [[(round(1237 + 386 * math.cos(a * math.pi / 24)), round(401 + 367 * math.sin(a * math.pi / 24))) for a in range(48)],
        [(1074, 934), (1124, 742), (1240, 746), (1162, 968)]]

BOB = dict(tuft=(.09, 2.1), wingL=(.04, 1.3), wingR=(-.04, 1.3))

DRAWINGS = {
    'huff': dict(k=.66, cx=760, foot=1560,
                 turn=dict(tuft=((660, 260), (520, 80), 170, 1.), wingL=((330, 850), (190, 770), 110, 1.), wingR=((1250, 820), (1370, 700), 110, 1.),
                           head=('y', 1000, 700, (750, 1000))),
                 eye=[((590, 380, 860, 660), [(700, 450)], 672, 548, 30), ((975, 370, 1160, 590), [(1010, 460)], 1044, 508, 24)], mouth=(590, 700, 880, 990),
                 match=[(550, 60), (430, 300), (1100, 330), (190, 760), (1360, 700), (320, 600), (1220, 600), (230, 1100), (1340, 1050), (420, 1380), (1150, 1360), (760, 1480), (960, 960), (700, 500), (1050, 480), (940, 600)]),
    'no': dict(k=.66, cx=560, foot=1555,
               turn=dict(tuft=((560, 540), (520, 390), 140, 1.), wingL=((170, 1030), (30, 980), 110, 1.), puff=('o', (190, 310), 230, (300, 420)), head=('y', 1200, 800, (560, 1200))),
               cut=dict(sign=(SIGN, (1110, 940), (1232, 400), .25)),
               eye=[((370, 680, 560, 920), [(420, 780)], 473, 805, 22), ((690, 690, 850, 920), [(720, 830)], 754, 813, 22)], mouth=(870, 1010, 565, 675),
               match=[(520, 390), (300, 650), (840, 650), (30, 980), (1100, 930), (220, 900), (900, 850), (90, 1150), (1010, 1250), (250, 1450), (900, 1450), (600, 1520), (600, 1270), (470, 800), (755, 810), (620, 930)]),
    'laugh': dict(k=.69, cx=790, foot=1500,
                  turn=dict(tuft=((1000, 300), (1210, 150), 150, 1.), wingL=((390, 690), (280, 500), 110, 1.), tail=((1280, 1250), (1390, 1060), 100, 1.),
                            footL=((430, 1350), (300, 1200), 100, 1.), head=('y', 950, 700, (800, 950))),
                  eye=[], mouth=(470, 630, 660, 780),
                  match=[(1200, 140), (560, 330), (1150, 200), (280, 500), (1390, 1060), (300, 750), (1310, 560), (230, 1000), (1330, 1050), (400, 1380), (1100, 1380), (800, 1455), (640, 900), (580, 460), (940, 520), (720, 520)]),
    'shell': dict(k=.66, cx=800, foot=1470,
                  turn=dict(tuft=((900, 450), (880, 120), 300, 1.), footL=((720, 880), (760, 1120), 100, 1.), footR=((1120, 920), (1140, 1140), 100, 1.)),
                  eye=[],
                  match=[(890, 130), (450, 500), (1200, 500), (230, 920), (1380, 960), (360, 750), (1320, 750), (230, 1000), (1390, 1050), (450, 1380), (1100, 1390), (780, 1470), (700, 930), (600, 570), (1090, 590), (880, 700)]),
}

ACTIONS = {
    # falls in from above and lands with a bounce
    'drop': dict(draw='huff', turn=(.1, .4), live='drop', air=.42, anticipate=False,
                 rows=[(.5, .07, dict(look=(34, 4, 30, 4)), 'out')],
                 events=[(0, 'drop'), (.42, 'land')]),
    'no': dict(draw='no', turn=(.11, .45), live='bob',
               rows=[(.1, .1, dict(sign=-.16, head=-.05), 'out'), (.28, .14, dict(sign=.14, head=.05), 'back'), (.5, .14, dict(sign=-.1, head=-.04), 'back'),
                     (.72, .14, dict(sign=.06, head=.02), 'back'), (.94, .2, dict(sign=0, head=0), 'io'), (.16, .07, dict(look=(26, 0, 22, 0)), 'out')],
               events=[(0, 'no'), (.4, 'nono')]),
    'watch': dict(draw='huff', turn=(.1, .4), live='bob',
                  rows=[(.1, .07, dict(look=(34, 2, 30, 2)), 'out'), (.75, .07, dict(look=(-26, 8, -22, 8)), 'out'), (1.0, .07, dict(look=(34, 2, 30, 2)), 'out')],
                  events=[(0, 'puff')]),
    # winds up and flicks the clock off the ledge with one wing
    'flick': dict(draw='huff', turn=(.06, .3), live='bob',
                  rows=[(.08, .22, dict(x=-40, lean=-.08, wingR=-.5, head=-.04), 'io'), (.4, .08, dict(x=230, lean=.13, wingR=.7, head=.07), 'out'),
                        (.66, .22, dict(x=120, lean=.03, wingR=.1, head=0), 'io'), (.1, .07, dict(look=(40, 12, 34, 12)), 'out')],
                  events=[(.1, 'wind'), (.48, 'shove')]),
    'laugh': dict(draw='laugh', turn=(.1, .45), first=dict(x=90), live='giggle',
                  rows=[(.2, .5, dict(x=0), 'io')],
                  events=[(0, 'giggle'), (.7, 'giggle')]),
    'duck': dict(draw='shell', turn=(.09, .3), live='duck',
                 rows=[(.12, .1, dict(sq=-.035), 'out'), (.26, .2, dict(sq=0), 'back')],
                 events=[(0, 'duck')]),
}
