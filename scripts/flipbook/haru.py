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


# More studio drawings, each with its own face. None of them blinks: eyes=[] keeps the studio's.
DRAWINGS.update({
    'beg': dict(k=.95, cx=880, foot=1500, eye=[], turn=dict(earL=((620, 320), (645, 130), 150, 1.), earR=((1110, 310), (1095, 115), 150, 1.), paL=('o', (740, 1010), 190, (760, 1130)), paR=('o', (1010, 1010), 190, (990, 1120)), head=('y', 1000, 800, (880, 900))),
                match=[(520, 360), (645, 130), (765, 275), (970, 275), (1095, 115), (1230, 390), (370, 760), (1385, 790), (305, 1080), (1420, 1080), (440, 1430), (1290, 1430), (870, 1500), (680, 580), (1045, 580), (865, 650)]),
    'cry': dict(k=.97, cx=850, foot=1510, eye=[], turn=dict(paL=('o', (700, 960), 170, (640, 900)), paR=('o', (1000, 950), 170, (1060, 900)), head=('y', 800, 640, (850, 740))),
                match=[(530, 365), (480, 260), (750, 232), (1030, 232), (1225, 250), (1190, 365), (430, 590), (1300, 590), (355, 1080), (1385, 1080), (420, 1470), (1310, 1480), (850, 1508), (660, 450), (1000, 450), (845, 560)]),
    'bliss': dict(k=.95, cx=800, foot=1560, eye=[], turn=dict(earL=((470, 270), (420, 120), 130, 1.), earR=((800, 190), (770, 50), 130, 1.), head=('y', 880, 680, (740, 780))),
                  cut=dict(tail=([(1218, 600), (1640, 600), (1640, 1250), (1310, 1225), (1308, 1110), (1288, 1020), (1260, 950), (1236, 880)], (1300, 1130), (1420, 700), .9)),
                  match=[(380, 325), (420, 118), (565, 225), (705, 190), (770, 45), (885, 190), (285, 590), (1150, 600), (280, 1060), (1295, 1100), (450, 1510), (1180, 1440), (860, 1555), (610, 550), (950, 460), (820, 540)]),
    'love': dict(k=.93, cx=800, foot=1545, eye=[], turn=dict(earL=((420, 320), (320, 190), 130, 1.), earR=((1085, 270), (1095, 55), 150, 1.), head=('y', 950, 700, (780, 820))),
                 match=[(310, 400), (320, 195), (580, 200), (915, 195), (1095, 55), (1200, 420), (320, 720), (1245, 720), (216, 1120), (1390, 1100), (300, 1440), (1500, 1470), (760, 1545), (600, 400), (940, 395), (760, 570)]),
    'yawn': dict(k=.93, cx=800, foot=1490, eye=[], turn=dict(earL=((620, 330), (596, 130), 150, 1.), earR=((1020, 370), (1012, 194), 130, 1.), head=('y', 1000, 780, (820, 880))),
                 mouth=(520, 760, 700, 900),
                 match=[(406, 520), (596, 130), (736, 270), (906, 290), (1012, 194), (1136, 430), (396, 700), (1216, 680), (236, 1080), (1426, 1120), (306, 1380), (1246, 1400), (736, 1480), (706, 420), (1006, 470), (832, 640)]),
    'furious': dict(k=1.0, cx=660, foot=1505, eye=[], turn=dict(earL=((440, 360), (436, 216), 130, 1.), earR=((820, 350), (804, 206), 130, 1.), paL=('o', (110, 720), 220, (250, 800)), paR=('o', (1150, 720), 220, (1020, 800)), head=('y', 960, 720, (620, 820))),
                    cut=dict(tail=([(1138, 1190), (1240, 1140), (1320, 1030), (1360, 1000), (1460, 1000), (1460, 1120), (1400, 1240), (1290, 1300), (1134, 1310)], (1135, 1245), (1380, 1070), .9)), mouth=(640, 770, 500, 630),
                    match=[(260, 560), (436, 216), (544, 320), (704, 316), (804, 206), (940, 430), (226, 720), (1034, 720), (180, 1160), (1136, 1160), (310, 1470), (1020, 1490), (620, 1450), (440, 550), (720, 564), (564, 690)]),
    'hug': dict(k=.97, cx=780, foot=1520, eye=[], turn=dict(earL=((566, 340), (552, 224), 130, 1.), earR=((956, 330), (956, 200), 130, 1.), paL=('o', (230, 820), 240, (420, 850)), paR=('o', (1345, 815), 240, (1160, 850)), head=('y', 900, 700, (780, 800))),
                match=[(416, 560), (552, 224), (696, 300), (866, 296), (956, 200), (1106, 500), (400, 740), (1176, 750), (300, 1160), (1260, 1160), (456, 1436), (1296, 1400), (796, 1430), (626, 584), (916, 586), (776, 656)]),
    'wink': dict(k=.92, cx=860, foot=1515, eye=[], turn=dict(earL=((620, 280), (604, 144), 130, 1.), earR=((1060, 240), (1064, 90), 130, 1.), paR=('o', (1450, 670), 190, (1370, 750)), head=('y', 900, 650, (900, 760))),
                 cut=dict(tail=([(60, 1445), (75, 1380), (260, 1245), (420, 1240), (430, 1300), (462, 1362), (505, 1390), (440, 1402), (385, 1425), (270, 1535), (200, 1550), (75, 1530)], (450, 1320), (120, 1430), .9)),
                 match=[(530, 430), (604, 144), (690, 250), (994, 216), (1064, 90), (1160, 270), (506, 640), (1380, 560), (416, 1120), (1380, 1000), (470, 1330), (1220, 1300), (860, 1440), (808, 468), (1090, 370), (1090, 490)]),
    'doubt': dict(k=.9, cx=850, foot=1520, turn=dict(earL=((700, 200), (700, 50), 130, 1.), earR=((1210, 280), (1305, 200), 120, 1.), paR=('o', (1360, 910), 170, (1270, 830)), head=('y', 900, 680, (870, 760))),
                  eye=[((680, 260, 940, 440), [(760, 350)], 824, 357, 15), ((1040, 300, 1260, 465), [(1180, 400)], 1111, 395, 15)],
                  match=[(506, 450), (700, 50), (826, 180), (1106, 190), (1316, 194), (1266, 370), (486, 580), (1336, 540), (396, 1040), (1330, 1120), (336, 1400), (1276, 1440), (836, 1470), (824, 357), (1111, 395), (980, 570)]),
})


def box(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


# Where a drawing keeps its features, as outlines round them. soft: blush, as (x, y, half width, half height).
# cut: its lines run into their neighbours, so only what the outline holds is taken.
# 'scowl' lends its face only; it has no pose of its own.
FEATURES = {
    'wide': dict(eyes=[box(560, 540, 830, 790), box(945, 540, 1210, 790)], brows=[box(660, 450, 835, 545), box(955, 450, 1150, 545)], mouth=[box(795, 700, 980, 875)]),
    'arms': dict(eyes=[box(490, 415, 735, 535), box(805, 415, 1030, 535)], brows=[box(570, 240, 735, 405), box(805, 230, 960, 405)], mouth=[box(675, 455, 860, 675)]),
    'glare': dict(eyes=[box(440, 655, 640, 800), box(740, 650, 1000, 795)], brows=[box(490, 520, 630, 655), box(740, 545, 910, 655)], mouth=[box(600, 735, 765, 910)]),
    'shock': dict(eyes=[[(610, 285), (790, 285), (790, 400), (765, 455), (610, 455)], [(905, 280), (1090, 280), (1090, 445), (930, 445), (895, 400)]],
                  brows=[[(700, 268), (740, 252), (825, 252), (825, 330), (700, 330)], [(880, 252), (1020, 252), (1020, 330), (880, 330)]], mouth=[box(750, 365, 950, 655)], cut=True),
    'love': dict(eyes=[box(440, 290, 750, 540), box(790, 280, 1095, 530)], brows=[box(500, 225, 615, 295), box(845, 215, 960, 275)], mouth=[box(680, 470, 845, 675)],
                 soft=[(490, 575, 78, 72), (1060, 550, 100, 80)]),
    'beg': dict(eyes=[box(575, 475, 775, 690), box(940, 475, 1145, 690)], brows=[box(615, 330, 730, 420), box(945, 315, 1070, 405)],
                mouth=[[(770, 560), (950, 560), (950, 730), (905, 800), (865, 752), (790, 800), (770, 700)]]),
    'cry': dict(eyes=[[(620, 385), (765, 385), (765, 560), (650, 655), (520, 655), (535, 470)], box(900, 385, 1115, 595)], brows=[box(600, 300, 725, 395), box(930, 275, 1050, 372)],
                mouth=[box(690, 450, 980, 720)]),
    'hug': dict(eyes=[box(560, 550, 705, 620), box(840, 550, 990, 625)], brows=[box(610, 430, 725, 510), box(820, 425, 930, 510)], mouth=[box(700, 585, 850, 725)]),
    'yawn': dict(eyes=[box(625, 385, 800, 470), box(930, 440, 1075, 545)], brows=[box(650, 300, 800, 358), box(945, 370, 1090, 430)], mouth=[box(670, 470, 970, 800)]),
    'scowl': dict(eyes=[box(415, 325, 655, 470), box(765, 300, 1015, 460)], brows=[box(440, 230, 590, 305), box(750, 230, 890, 300)], mouth=[box(595, 445, 820, 685)]),
}
ALL = ('eyes', 'brows', 'mouth')


def face(on, of, at, take=ALL, erase=ALL):
    """The face of drawing of on the body of drawing on. at: (a point of of, where it lands on on, size, turn)."""
    return dict(on=on, of=of, cut=FEATURES[on].get('cut', False), soft=FEATURES[of].get('soft', []),
                erase=[q for part in erase for q in FEATURES[on][part]], lay=[([q for part in take for q in FEATURES[of][part]], *at)])


def brows(on, angle, up):
    """The drawing's own brows, each turned by angle (mirrored) and lifted."""
    moved = []
    for outline, side in zip(FEATURES[on]['brows'], (1, -1)):
        x, y = (sum(v) / len(outline) for v in zip(*outline))
        moved.append(([outline], (x, y), (x, y - up), 1, side * angle))
    return dict(on=on, of=on, cut=False, soft=[], erase=FEATURES[on]['brows'], lay=moved)


def borrow(body, recipe, **more):
    """A drawing with another face: the body's joints and match points, and no eyes to move."""
    return dict(DRAWINGS[body], eye=[], face=recipe, **more)


DRAWINGS.update({
    'refuse': borrow('wide', face('wide', 'scowl', ((710, 400), (885, 640), 1.0, 0))),
    'love_sit': borrow('wide', face('wide', 'love', ((760, 395), (885, 640), 1.04, .02))),
    'beg_sit': borrow('glare', face('glare', 'beg', ((860, 580), (690, 690), .98, 0))),
    'cry_sit': borrow('wide', face('wide', 'cry', ((830, 480), (885, 650), 1.05, 0))),
    'yawn_sit': borrow('wide', face('wide', 'yawn', ((860, 455), (885, 610), 1.0, -.16)), mouth=(630, 830, 790, 980)),
    'swoon': borrow('shock', face('shock', 'love', ((760, 395), (850, 375), .95, .02), take=('eyes', 'mouth'))),
    'smug': borrow('arms', face('arms', 'hug', ((774, 580), (768, 455), 1.12, 0))),
    # the same body and eyes, so these two still look about and blink
    'worried': dict(DRAWINGS['wide'], face=brows('wide', -1.0, 6)),
    'hope': dict(DRAWINGS['wide'], face=brows('wide', -.9, 20)),
})

VIEW = (33, 8, 41, 2)  # pupils turned to the viewer


# Poses put together from whole parts (parts.py): nothing bends, so each face stays where the artist drew it.
# A limb is what a drawing has outside its body (out), plain fur of the colour at `fur` reaching in under the body
# (root), and the line from its joint to its tip. A pose sets it at `to`, heading `angle` degrees (0 right, 90 up).
SIDE_ARM = dict(of='side', out=[(100, 640), (232, 645), (322, 700), (329, 716), (320, 737), (295, 812), (279, 869), (272, 892), (100, 892)],
                root=[(318, 722), (420, 770), (400, 830), (282, 872)], fur=(270, 790), joint=(309, 792), tip=(150, 672))
HUG_ARM = dict(of='hug', out=[(1192, 762), (1290, 766), (1345, 758), (1410, 786), (1406, 838), (1305, 920), (1232, 940), (1197, 934)],
               root=[(1080, 800), (1196, 770), (1200, 930), (1095, 895)], fur=(1215, 850), joint=(1192, 848), tip=(1378, 808))
HOP_MARKS = dict(of='hop', out=box(150, 622, 278, 780), ink=110, joint=(262, 700), tip=(206, 700), name='marks')
WINK_ARM = [(1383, 628), (1565, 600), (1565, 830), (1397, 830), (1389, 800), (1379, 762), (1368, 712), (1374, 660)]
LAUGH_ARM = [(590, 800), (760, 800), (890, 915), (880, 1045), (700, 1075), (590, 1030)]  # one paw off the chest

DRAWINGS.update({
    'pointing': dict(k=.92, cx=860, foot=1515, parts=[
        dict(SIDE_ARM, name='arm', to=(1335, 745), angle=6, length=345, mirror=True),
        dict(body='wink', drop=WINK_ARM)]),
    'waving': dict(k=.95, cx=640, foot=1530, parts=[
        dict(SIDE_ARM, name='arm', to=(1062, 752), angle=52, length=262, mirror=True),
        dict(body='laugh', main=True, fill=LAUGH_ARM),
        dict(HOP_MARKS, to=(1330, 545), angle=12, length=70)]),
    'running': dict(k=.92, cx=740, foot=1600, tilt=(12, (750, 1150)), parts=[
        dict(HUG_ARM, name='legL', to=(485, 1338), angle=-122, length=258),
        dict(HUG_ARM, name='legR', to=(884, 1362), angle=-62, length=262),
        dict(SIDE_ARM, name='arm', to=(362, 795), angle=170, length=272),
        dict(body='side', drop=SIDE_ARM['out']),
        dict(HOP_MARKS, to=(1500, 960), angle=-68, length=78.4),
        dict(HOP_MARKS, to=(1530, 1090), angle=-68, length=61.6),
        dict(HOP_MARKS, to=(1180, 330), angle=-68, length=56)]),
})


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


def feeling(draw, live, *events, turn=(.1, .24), **more):
    """An expression: one drawing, a movement it keeps making and its sounds, with Haru in the middle."""
    return dict(draw=draw, turn=turn, gentle=True, live=live, rows=more.pop('rows', []), events=list(events), camera=[(.15, (650, 370, 2600), 'smooth')], **more)


ACTIONS.update({
    'beg': feeling('beg', 'plead', (0, 'caught')),
    'cry': feeling('cry', 'sob', (.05, 'turn'), (.5, 'huff'), (1.0, 'huff')),
    'bliss': feeling('bliss', 'bliss', (0, 'blink'), (.2, 'watch')),
    'love': feeling('love', 'loaf', (0, 'boing')),
    'yawn': feeling('yawn', 'yawn', (0, 'turn'), (1.0, 'snore')),
    'furious': feeling('furious', 'rage', (0, 'no'), (.4, 'nono')),
    'hug': feeling('hug', 'hug', (0, 'hello')),
    'wink': feeling('wink', 'wink', (0, 'idea'), (.35, 'tock')),
    # Whole-part poses. A moving limb sits a little deeper behind the body (a negative jab) than at rest, so the
    # end where it was cut never shows. The arm swings out from behind the body and jabs twice.
    'point': dict(draw='pointing', turn=(0, 0), rigid=True, live='point', first=dict(arm=-.8, arm_jab=-100),
                  rows=[(.35, .3, dict(arm=0), 'back'), (.35, .3, dict(arm_jab=-30), 'out'), (1.2, .1, dict(arm_jab=2), 'out'),
                        (1.34, .2, dict(arm_jab=-30), 'io'), (1.9, .1, dict(arm_jab=2), 'out'), (2.04, .2, dict(arm_jab=-30), 'io')],
                  events=[(.35, 'turn'), (1.2, 'tock'), (1.9, 'tock')]),
    'greet': dict(draw='waving', turn=(0, 0), rigid=True, live='flap', rows=[], events=[(0, 'hello'), (1.5, 'hello')]),
    # runs from right to left across the place
    'run': dict(draw='running', turn=(0, 0), rigid=True, live='run', stride=2.6, first=dict(travel=1100),
                rows=[(0, 3.4, dict(travel=-1100), 'lin')], events=[(round((i + .5) / 5.2, 3), 'step') for i in range(18)]),
    'doubt': feeling('doubt', 'doubt', (0, 'glare'), (.5, 'dart'),
                     rows=[(.3, .07, dict(look=(-22, 0, -22, 0)), 'out'), (.8, .07, dict(look=(18, 4, 18, 4)), 'out')]),
    'refuse': feeling('refuse', 'huffy', (0, 'glare'), (.5, 'huff')),
    'love_sit': feeling('love_sit', 'loaf', (0, 'boing')),
    'beg_sit': feeling('beg_sit', 'plead', (0, 'caught')),
    'cry_sit': feeling('cry_sit', 'sob', (.05, 'turn'), (.5, 'huff'), (1.0, 'huff'), first=dict(earL=-.16, earR=.16)),
    'yawn_sit': feeling('yawn_sit', 'yawn', (0, 'turn'), (1.0, 'snore')),
    'swoon': feeling('swoon', 'swoon', (0, 'laugh'), turn=(.08, .24)),
    'smug': feeling('smug', 'smug', (0, 'hear')),
    'worried': feeling('worried', 'fret', (0, 'caught'), first=dict(earL=-.34, earR=.34, look=(-20, 30, 20, 30)),
                       rows=[(.45, .07, dict(look=(-90, 24, -50, 24)), 'out'), (.85, .07, dict(look=(20, 30, 80, 30)), 'out')]),
    'hope': feeling('hope', 'hoping', (0, 'dart0'), blinks=[.6],
                    rows=[(.06, .07, dict(look=(-70, -45, 0, -45), earL=-.1, earR=.1), 'out')]),
})
