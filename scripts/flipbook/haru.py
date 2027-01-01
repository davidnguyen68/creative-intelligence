"""Haru: the studio's drawings, where each part turns, and what Haru can do.

A drawing at rest is the studio's drawing, untouched. Nothing is drawn: every pixel comes from the original.
Coordinates are pixels of the drawing. Action times are seconds from the start of the action.
"""

# k size, cx/foot where it stands, flip mirrored. turn: a part and its joint. An ear is
# (joint, tip, reach, ramp); 'x'/'y' bend from one line to the other; 'o' turns what is round a point.
# cut: a piece lifted off the drawing (outline, joint, tip, how soon it bends). eye: (box, seeds, pupil x, y, r).
# match: sixteen points shared by all of a character's drawings, for the pictures between two poses.
DRAWINGS = {
    'sulk': dict(k=1.0, cx=780, foot=1335, turn=dict(earL=((525, 430), (525, 285), 150, 1.), earR=((910, 440), (925, 285), 150, 1.), tail=((1390, 1050), (1180, 1290), 0, 0)),
                 eye=[((420, 680, 660, 830), [(520, 750)], 595, 773, 25), ((780, 670, 980, 820), [(850, 720)], 888, 769, 27)],
                 match=[(385, 495), (525, 280), (625, 418), (775, 410), (930, 280), (1020, 475), (250, 700), (1085, 800), (210, 1050), (1310, 900), (380, 1170), (1130, 1190), (740, 1215), (540, 750), (875, 740), (740, 830)]),
    'stern': dict(k=.95, cx=690, foot=1430, turn=dict(earL=((390, 290), (370, 120), 150, 1.), earR=((840, 290), (895, 120), 150, 1.), head=('y', 920, 680, (640, 780)), paw=('o', (600, 800), 170, (780, 860))),
                  cut=dict(tail=([(1172, 1240), (1616, 1240), (1616, 1616), (1090, 1616), (1090, 1412), (1135, 1330)], (1130, 1340), (1440, 1340), .9)),
                  eye=[((325, 455, 525, 590), [(420, 540)], 478, 510, 20), ((665, 400, 880, 535), [(740, 470)], 804, 461, 20)],
                  match=[(305, 360), (370, 125), (500, 245), (705, 265), (895, 120), (945, 350), (235, 610), (1030, 640), (205, 1150), (1160, 1150), (330, 1405), (1060, 1430), (680, 1425), (430, 520), (775, 455), (610, 590)]),
    'glare': dict(k=.94, cx=810, foot=1338, turn=dict(earL=((590, 370), (597, 210), 150, 1.), earR=((1020, 370), (1027, 210), 120, 1.)),
                  cut=dict(tail=([(1118, 190), (1118, 300), (1215, 400), (1238, 500), (1236, 570), (1258, 625), (1325, 700), (1616, 700), (1616, 190)], (1290, 660), (1300, 260), .9)),
                  eye=[((440, 665, 630, 790), [(560, 720)], 498, 704, 23), ((748, 655, 990, 788), [(900, 720)], 819, 694, 23)],
                  match=[(440, 440), (597, 210), (705, 355), (905, 355), (1027, 210), (1150, 440), (370, 690), (1240, 640), (195, 1060), (1420, 1060), (330, 1310), (1300, 1315), (810, 1335), (535, 715), (870, 710), (680, 815)]),
    'side': dict(k=.92, cx=740, foot=1422, turn=dict(earL=((540, 370), (525, 240), 150, 1.), earR=((920, 400), (1000, 300), 170, 1.), head=('y', 900, 700, (720, 800))),
                 cut=dict(arm=([(0, 645), (337, 645), (337, 716), (284, 872), (284, 900), (0, 900)], (322, 795), (150, 700), .35), tail=([(1230, 1180), (1616, 1180), (1616, 1616), (1190, 1616), (1190, 1310), (1224, 1215)], (1212, 1250), (1310, 1400), .9)),
                 eye=[((425, 490, 545, 550), [(444, 509), (513, 526)], 474, 517, 17), ((655, 535, 808, 588), [(679, 561), (760, 564)], 714, 561, 20)],
                 match=[(455, 470), (530, 235), (635, 340), (800, 350), (1010, 295), (1035, 480), (345, 680), (1085, 700), (270, 1050), (1215, 1100), (400, 1390), (1120, 1390), (740, 1420), (487, 518), (730, 563), (588, 625)]),
    'peek': dict(k=.88, cx=780, foot=1520, flip=1, turn=dict(earL=((680, 830), (715, 620), 170, 1.), earR=((1200, 880), (1275, 780), 150, 1.)),
                 cut=dict(tail=([(560, 0), (1000, 0), (1000, 300), (770, 389), (600, 389)], (690, 400), (860, 100), 1.)),
                 eye=[((1020, 1165, 1235, 1285), [(1060, 1210)], 1130, 1236, 19)],
                 match=[(1230, 980), (1275, 780), (1115, 830), (795, 790), (715, 610), (560, 870), (1320, 1250), (390, 1080), (1370, 1130), (170, 1050), (1340, 1500), (330, 1400), (900, 1515), (1125, 1225), (810, 1130), (950, 1270)]),
    'hop': dict(k=.95, cx=840, foot=1480, turn=dict(earR=((1180, 330), (1340, 410), 190, 1.), earL=((900, 90), (985, 40), 150, 1.)),
                cut=dict(arm=([(0, 470), (388, 470), (388, 492), (364, 596), (300, 640), (300, 800), (0, 800)], (375, 550), (250, 570), .4)), eye=[],
                match=[(780, 95), (985, 35), (965, 155), (1180, 260), (1340, 410), (1230, 450), (430, 400), (1250, 600), (345, 870), (1345, 950), (520, 1230), (1200, 1270), (860, 1355), (690, 190), (920, 350), (730, 330)]),
    'shock': dict(k=.97, cx=850, foot=1450, flat_lid=True, turn=dict(earL=((640, 260), (650, 120), 150, 1.), earR=((1150, 260), (1290, 240), 150, 1.), paL=('o', (545, 720), 190, (600, 880)), paR=('o', (1170, 700), 190, (1110, 850)), head=('y', 760, 560, (860, 700))),
                  eye=[((620, 300, 800, 445), [(680, 370)], 729, 379, 17), ((900, 290, 1075, 432), [(940, 340)], 976, 367, 16)], mouth=(390, 645, 775, 950),
                  match=[(535, 340), (655, 115), (760, 235), (1050, 245), (1290, 240), (1235, 355), (440, 530), (1285, 560), (360, 1010), (1365, 1010), (520, 1420), (1270, 1430), (870, 1415), (710, 370), (985, 362), (845, 420)]),
    'wide': dict(k=.96, cx=800, foot=1368, flat_lid=True, turn=dict(earL=((680, 370), (683, 185), 170, 1.), earR=((1100, 370), (1107, 190), 170, 1.)),
                 eye=[((575, 540, 820, 785), [(650, 650)], 745, 656, 20), ((950, 540, 1195, 785), [(1100, 650)], 1018, 657, 21)],
                 match=[(535, 420), (690, 180), (795, 345), (980, 345), (1120, 185), (1245, 420), (440, 680), (1320, 680), (285, 1090), (1495, 1090), (400, 1350), (1400, 1345), (860, 1370), (695, 655), (1072, 657), (890, 780)]),
    'arms': dict(k=.95, cx=770, foot=1500, turn=dict(earL=((575, 200), (578, 45), 150, 1.), earR=((985, 210), (990, 55), 150, 1.), head=('y', 860, 680, (770, 760))),
                 eye=[((505, 420, 725, 530), [(550, 480), (660, 480)], 592, 462, 30), ((825, 420, 1020, 535), [(880, 490), (980, 470)], 910, 466, 29)], mouth=(500, 650, 690, 850),
                 match=[(450, 260), (578, 40), (700, 170), (860, 175), (990, 50), (1105, 260), (315, 590), (1220, 600), (225, 1080), (1320, 1080), (370, 1410), (1160, 1440), (770, 1460), (610, 475), (920, 475), (770, 560)]),
    'laugh': dict(k=.95, cx=640, foot=1530, turn=dict(earL=((480, 240), (470, 100), 150, 1.), earR=((880, 270), (890, 135), 150, 1.), paL=('o', (420, 980), 170, (300, 960)), paR=('o', (690, 980), 170, (800, 960)), head=('y', 900, 690, (620, 760))),
                  cut=dict(tail=([(1176, 800), (1616, 800), (1616, 1400), (1130, 1400), (1140, 1318), (1172, 1180)], (1160, 1245), (1360, 960), .9)), eye=[], mouth=(500, 650, 490, 670),
                  match=[(365, 265), (470, 95), (605, 220), (760, 245), (890, 135), (985, 350), (190, 600), (1065, 640), (145, 1120), (1165, 1100), (300, 1450), (1040, 1470), (650, 1480), (420, 430), (750, 440), (570, 565)]),
}

VIEW = (33, 8, 41, 2)  # pupils turned to the viewer


def poke(t, x, lean, hold=.13):
    return [(t - .1, .1, dict(x=14, arm=.1), 'io'), (t, .07, dict(x=x, lean=lean, arm=-.12), 'out'), (t + hold, .2, dict(x=0, lean=0, arm=0), 'io')]


# draw: the drawing. turn: (half length s, how far it bends) of the change into this action.
# first: how the parts stand when it begins. rows: (start, length, what changes, how it moves).
# events: (time, name) - each has a sound; poke, shove and land also move the scene.
# camera: (time, (x, y, distance), ease) for a character at x 665. live: movement the rows do not hold.
ACTIONS = {
    'sulk': dict(draw='sulk', turn=(.1, .5), blinks=[.98],
                 rows=[(.5, .07, dict(earL=-.22, earR=.22), 'out'), (.58, .12, dict(earL=0, earR=0), 'back'), (.66, .07, dict(look=(-92, -24, -44, -24)), 'out'),
                       (.72, .07, dict(earL=-.16), 'out'), (.8, .1, dict(earL=0), 'back'), (1.2, .1, dict(sq=-.035), 'io')],
                 events=[(.46, 'hear'), (.66, 'dart0'), (1.04, 'huff')],
                 camera=[(0, (570, 440, 2900), 'smooth'), (1.3, (568, 440, 2850), 'lin')]),
    'idea': dict(draw='stern', turn=(.115, .36), live='stern',
                 rows=[(.2, .07, dict(look=(-72, 24, -84, 12)), 'out'), (.26, .14, dict(head=-.045), 'back'), (.4, .08, dict(paw=.06), 'io'), (.48, .1, dict(paw=0), 'io')],
                 events=[(0, 'idea'), (.2, 'dart0')],
                 camera=[(.3, (590, 385, 2950), 'smooth'), (.64, (590, 385, 2930), 'lin')]),
    'poke': dict(draw='side', turn=(.1, .5), first=dict(arm=-.35), live='side',
                 rows=[(.18, .17, dict(arm=.16), 'back'), *poke(.58, -48, -.045), *poke(.94, -82, -.07)],
                 events=[(0, 'turn'), (.2, 'paw'), (.58, 'poke'), (.94, 'poke')],
                 camera=[(.21, (545, 400, 2950), 'smooth'), (1.26, (540, 395, 2880), 'lin')]),
    'stare': dict(draw='glare', turn=(.1, .5), live='glare', blinks=[.42],
                  rows=[(.18, .07, dict(look=(36, 2, 50, 4)), 'out'), (.8, .07, dict(earR=.24), 'out'), (.88, .12, dict(earR=0), 'back')],
                  events=[(0, 'glare'), (.18, 'stare'), (.48, 'blink'), (.82, 'flick')],
                  camera=[(.24, (552, 362, 2780), 'smooth'), (1.14, (552, 358, 2660), 'lin')]),
    'shove': dict(draw='side', turn=(.1, .5), first=dict(x=-40, look=VIEW), live='shove',
                  rows=[(.12, .2, dict(x=26, lean=.05, arm=.28, head=-.02, earL=-.15, earR=.18), 'io'), (.425, .07, dict(x=-190, lean=-.15, arm=-.2, head=.07, earL=.1, earR=-.12), 'out'),
                        (.63, .2, dict(x=-120, lean=-.06, arm=0, head=.03, earL=0, earR=0), 'io'), (.74, .07, dict(look=(0, 0, 0, 0)), 'out')],
                  events=[(0, 'back'), (.12, 'wind'), (.48, 'shove')],
                  camera=[(.16, (518, 400, 2880), 'smooth'), (.42, (512, 400, 2880), 'lin'), (.62, (490, 440, 2960), 'smooth')]),
    'peek': dict(draw='peek', turn=(.11, .42), first=dict(x=-130), live='peek',
                 rows=[(.1, .07, dict(look=(-14, 4)), 'out'), (.32, .07, dict(earL=.14), 'out'), (.4, .08, dict(earL=0), 'back')],
                 events=[(0, 'watch')],
                 camera=[(.5, (500, 450, 2900), 'lin')]),
    'jump': dict(draw='hop', turn=(.045, .3), first=dict(x=-60), live='jump', air=.41, anticipate=False,
                 rows=[(0, .44, dict(x=-20), 'io')],
                 events=[(.02, 'jump'), (.41, 'land')],
                 camera=[(.13, (620, 330, 2950), 'smooth')]),
    # a jump four times as high, a leap clean out of the picture, and the drop back in
    'leap': dict(draw='hop', turn=(.045, .3), first=dict(x=-60), live='jump', air=.41, high=4, anticipate=False,
                 rows=[(0, .44, dict(x=-20), 'io')],
                 events=[(0, 'boing'), (.41, 'land')],
                 camera=[(.13, (620, 330, 2950), 'smooth')]),
    'soar': dict(draw='hop', turn=(.045, .3), live='soar', air=.8, anticipate=False,
                 rows=[], events=[(0, 'soar')],
                 camera=[(.13, (620, 330, 2950), 'smooth')]),
    'fall': dict(draw='shock', turn=(.055, .4), live='fall', air=.55, anticipate=False,
                 rows=[(.7, .07, dict(look=(22, 16, 22, 16)), 'out'), (1.0, .07, dict(look=(0, 0, 0, 0)), 'out')],
                 events=[(0, 'plunge'), (.55, 'land')],
                 camera=[(.55, (650, 345, 2700), 'smooth')]),
    # lies still while smoke creeps out from underneath
    'smoulder': dict(draw='sulk', turn=(.1, .5), blinks=[.5],
                     rows=[(.7, .07, dict(look=(-40, 24, -30, 24)), 'out'), (.95, .07, dict(earL=-.22, earR=.22), 'out'), (1.05, .12, dict(earL=0, earR=0), 'back')],
                     events=[(0, 'singe')],
                     camera=[(1.2, (590, 420, 2700), 'smooth')]),
    'shock': dict(draw='shock', turn=(.055, .4), live='shock',
                  rows=[(.26, .07, dict(look=(22, 16, 22, 16)), 'out'), (.54, .07, dict(look=(0, 0, 0, 0)), 'out')],
                  camera=[(.64, (650, 345, 2500), 'smooth')]),
    'caught': dict(draw='wide', turn=(.115, .5), blinks=[.76],
                   rows=[(.16, .07, dict(look=(-100, 0, -24, 0)), 'out'), (.38, .07, dict(look=(18, 0, 100, 0)), 'out'), (.6, .07, dict(look=(-34, 2, 34, 2)), 'out'),
                         (.9, .07, dict(earL=-.18), 'out'), (.98, .1, dict(earL=0), 'back')],
                   events=[(0, 'caught'), (.16, 'dart'), (.38, 'dart'), (.6, 'dart'), (.82, 'tock')],
                   camera=[(.1, (660, 400, 2380), 'smooth'), (1.0, (660, 400, 2300), 'lin')]),
    'whistle': dict(draw='arms', turn=(.115, .5), first=dict(look=(46, -4, 42, -4)), live='whistle', blinks=[.68],
                    rows=[(1.0, .07, dict(look=(-22, 10, -22, 10)), 'out'), (1.24, .07, dict(look=(46, -4, 42, -4)), 'out')],
                    events=[(0, 'whistle'), (1.0, 'check'), (1.24, 'again')],
                    notes=[(.08, -1, '♪'), (.44, 1, '♫'), (.82, -1, '♪'), (1.24, 1, '♪')],
                    camera=[(.13, (655, 345, 2600), 'smooth'), (1.33, (655, 340, 2480), 'lin')]),
    'laugh': dict(draw='laugh', turn=(.1, .5), live='laugh',
                  rows=[], events=[(0, 'laugh')],
                  camera=[(.14, (660, 345, 2650), 'smooth'), (1.14, (660, 335, 2480), 'lin')]),
    # for clips with two friends: a look to the left, and a wait in which nothing but the eyes move
    'sideeye': dict(draw='glare', turn=(.1, .5), live='glare', blinks=[.9],
                    rows=[(.16, .07, dict(look=(-70, 0, -60, 0)), 'out'), (.7, .07, dict(earL=-.18), 'out'), (.78, .14, dict(earL=0), 'back')],
                    events=[(0, 'glare')]),
    'wait': dict(draw='sulk', turn=(.1, .5), blinks=[.75],
                 rows=[(.14, .07, dict(look=(-92, -20, -60, -20)), 'out')],
                 events=[(.1, 'stare'), (.8, 'blink')]),
    'gasp': dict(draw='wide', turn=(.1, .45), blinks=[1.0],
                 rows=[(.08, .07, dict(look=(-100, 0, -24, 0), earL=-.2, earR=.2), 'out'), (.3, .14, dict(earL=0, earR=0), 'back')],
                 events=[(0, 'caught')]),
}
