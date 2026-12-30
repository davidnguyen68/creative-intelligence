"""The three stories as data: the spoken lines, the shots, and the sounds.

Times are cues, not seconds, so a shot moves with the voice. A cue is a line (`look3`), a word in it
(`look8.boom`), the end of a line (`look9$`) or the start of the film (`start`), plus or minus seconds.
Points are (x, y) in the 1080 by 1920 film, except button points, which are on the app's own 1620 pixel wide page.
"""

YELLOW, ORANGE, PINK, ROSE = (255, 214, 48), (255, 170, 28), (255, 96, 150), (240, 60, 130)
PURPLE, VIOLET, DUSK = (124, 70, 240), (94, 40, 200), (70, 30, 160)
BLUE, CYAN, GREEN, LEAF = (40, 110, 240), (56, 200, 250), (60, 214, 130), (24, 180, 110)
RED, CRIMSON = (255, 70, 60), (214, 30, 50)
TAG_PINK, TAG_GREEN, STAR_RED, STAR_GOLD, STAR_BLUE = (214, 40, 110), (30, 150, 90), (240, 40, 70), (255, 190, 20), (56, 150, 250)

SHUTTER, HEART, FEED, COOKIE = (810, 3223), (810, 3213), (317, 2950), (633, 2752)


# The recorded camera takes its photo here. It waits just before, so the picture is taken when the button is pressed.
WAIT, SNAP = 1.40, 1.46


def phone(recording, second, speed=1, middle=(540, 1130), width=670, tilt=0, taps=(), jumps=(), stop=None):
    """An app recording in a phone. A tap is (cue, button); a jump is (cue, second) to another part.
    The recording waits at `stop` until a jump."""
    return dict(recording=recording, second=second, speed=speed, middle=middle, width=width, tilt=tilt, taps=taps,
                jumps=jumps, stop=stop)


def pet(name, feet, scale, second=.4, flip=False, lunge=0, bob=1, dark=0, enter=None, leap_from=None):
    """A pet in front of the phone. It leaps from a point and scale when the cue `enter` comes."""
    return dict(name=name, feet=feet, scale=scale, second=second, flip=flip, lunge=lunge, bob=bob, dark=dark,
                enter=enter, leap_from=leap_from)


def badge(kind, cue, middle, scale, *words, until=None):
    return dict(kind=kind, cue=cue, middle=middle, scale=scale, words=words, until=until)


def shot(cue, colours=None, phones=(), pets=(), badges=(), bursts=(), enter=None, push=.035, shake=0,
         flash=False, photo=None, mug=None, faces=(), spotlight=(), ending=False):
    """`enter` is how the phone arrives: up, pop or None. A burst is (cue, point, pieces, kind).
    `faces` are two (pet, colours) staring at each other on a split screen. A spotlight swings between two points."""
    return dict(cue=cue, colours=colours, phones=phones, pets=pets, badges=badges, bursts=bursts, enter=enter, push=push,
                shake=shake, flash=flash, photo=photo, mug=mug, faces=faces, spotlight=spotlight, ending=ending)


def ending(line, colours, recording, second, *pets):
    return shot(line + '-.12', colours, [phone(recording, second, middle=(540, 945), width=500)], pets, enter='pop',
                bursts=[(line + '-.05', (540, 700), 60, 'confetti')], ending=True)


# Each line has the pause before it, in seconds, and its captions. | is a line break.
STORIES = {
    'look': dict(
        tempo=126, chords='bounce', question='What will you|bring to life?', asks='look10.what',
        lines=[
            ('look1', 0, ['Look at|your mug.']),
            ('look2', .12, ['Now look|at mine!']),
            ('look3', .2, ['Mine|has legs.']),
            ('look4', .22, ['Mine eats|cookies.']),
            ('look5', .75, ['Mine|has friends!']),
            ('look6', .35, ['How?', 'I took|one photo.']),
            ('look7', .38, ['I gave it|a face,', 'and legs.']),
            ('look8', .22, ['And boom!', "It's alive!"]),
            ('look9', .62, ['Now, look at|your mug again.']),
            ('look10', 1.35, [])],
        shots=[
            shot('start', (YELLOW, ORANGE), [phone('mug', 3.3, middle=(745, 1170), width=520, tilt=4)],
                 photo=('Your mug', (258, 1130), 'look2-.06')),
            shot('look2-.06', (PINK, ROSE), [phone('empty-blue', 0)],
                 [pet('mug', (540, 1760), 1.02, enter='look2+.12', leap_from=(540, 1300, .42))], enter='pop'),
            shot('look3-.08', (CYAN, BLUE), [phone('mug', .62)], push=.05),
            shot('look4-.1', (YELLOW, ORANGE), [phone('mug', 8.05, 1.9, taps=[
                ('look4+.03', HEART), ('look4+.48', FEED), ('look4+.97', COOKIE)])]),
            shot('look5-.1', (PURPLE, VIOLET), [phone('mug-mango', 4.3)], push=.05),
            shot('look6-.1', (GREEN, LEAF), [phone('make-mug', .45, stop=WAIT, taps=[('look6$-.1', SHUTTER)], jumps=[('look6$-.1', SNAP)])], enter='up'),
            shot('look6$+.06', (GREEN, LEAF), [phone('make-mug', 5.3)], flash=True),
            shot('look7-.06', (CYAN, BLUE), [phone('make-mug', 7.25)], push=.05),
            shot('look8-.06', (PINK, ROSE), [phone('make-mug', 11.5)], push=.05),
            shot('look8.its-.08', (YELLOW, ORANGE), [phone('mug', .6)], push=.05,
                 bursts=[('look8.its-.05', (540, 1150), 60, 'confetti')]),
            shot('look9-.1', mug=(1.15, 1.42, 'look9$-.1')),
            ending('look10', (PURPLE, VIOLET), 'three', .55, pet('mug', (190, 1480), .62),
                   pet('mango', (890, 1480), .58, flip=True))],
        sounds=[
            ('look2-.06', 'whoosh'), ('look2+.12', 'boing'), ('look2+.4', 'sparkle'), ('look3+.1', 'pop'),
            ('look4+1.6', 'crunch'), ('look5-.1', 'sparkle'), ('look7.a', 'pop'), ('look7.legs', 'pop'),
            ('look8.boom-.05', 'thud'), ('look8.its-.05', 'sparkle'), ('look9$-.1', 'pop'), ('look9$-.02', 'boing'),
            ('look9$+.35', 'giggle'), ('look10-.1', 'sparkle')]),
    'fight': dict(
        tempo=132, chords='bright', question='Who will fight|in your room?', asks='fight9.who',
        sly_until='fight4', drum_roll=[('fight6-.1', 'fight7-.15', 'hits', 6)], hush=[('fight4-2.3', 'fight4.fight')],
        lines=[
            ('fight1', 0, ['My shoe is about|to fight a mango!']),
            ('fight2', .3, ['In this corner,', 'Clog!', 'Four legs,|and always angry!']),
            ('fight3', .25, ['In that corner,', 'Mango!', 'Small, sweet,|and very cheeky!']),
            ('fight4', 2.4, ['Ready?', 'Fight!']),
            ('fight5', 1.1, ['Ooh!', 'Not the face!']),
            ('fight6', .65, ['And the|winner is...']),
            ('fight7', 1.5, ['Wait.', 'Are they|hugging?']),
            ('fight8', .8, ['I made them both', 'with one|photo each.']),
            ('fight9', .45, [])],
        shots=[
            shot('start', (PURPLE, VIOLET), [phone('empty-red', 0, width=640)],
                 [pet('clog', (300, 1560), .86, 10.75, lunge=60, bob=0),
                  pet('mango', (805, 1560), .74, 10.75, flip=True, lunge=-60, bob=0)],
                 [badge('star', 'start+.12', (540, 1010), .62, 'VS', 190, STAR_RED)]),
            shot('fight2-.12', (PINK, ROSE), [phone('clog', 2.95, jumps=[('fight2.always-.05', 3.2)])], enter='up', push=.05,
                 badges=[badge('tag', 'fight2.clog-.05', (540, 1600), .95, 'CLOG', 'Grumpy · 4 legs', TAG_PINK)]),
            shot('fight3-.12', (YELLOW, ORANGE), [phone('mango', .45, jumps=[
                ('fight3.mango-.05', 3.0), ('fight3.sweet-.05', .6), ('fight3.very-.05', 3.15)])], enter='up', push=.05,
                 badges=[badge('tag', 'fight3.mango-.05', (540, 1600), .95, 'MANGO', 'Cheeky · 2 legs', TAG_GREEN)]),
            shot('fight4-2.3', (PURPLE, DUSK), [phone('fight', 2.2)], enter='pop', push=.05),
            shot('fight4-1.3', faces=(('clog', (PINK, ROSE)), ('mango', (YELLOW, ORANGE)))),
            shot('fight4-.12', (PURPLE, DUSK), [phone('fight', 3.2)], push=.05),
            shot('fight4.fight-.1', (RED, CRIMSON), [phone('empty-red', 0, width=640)],
                 [pet('clog', (420, 1430), 1, 10.75, bob=0, enter='fight4.fight-.1', leap_from=(60, 1640, .8)),
                  pet('mango', (690, 1430), .92, 10.75, flip=True, bob=0, enter='fight4.fight-.1', leap_from=(1020, 1640, .7))]),
            shot('fight4.fight+.18', (YELLOW, RED), [phone('empty-red', 0, width=640)],
                 [pet('clog', (330, 1450), 1, 10.75, bob=0), pet('mango', (770, 1450), .92, 10.75, flip=True, bob=0)],
                 [badge('star', 'fight4.fight+.18', (450, 730), 1, 'POW!', 150, ORANGE)],
                 [('fight4.fight+.18', (540, 1150), 70, 'star'), ('fight4.fight+.18', (540, 1150), 1, 'ring')], shake=26, flash=True),
            shot('fight4.fight+.72', (RED, CRIMSON), [phone('fight', 8.0)], shake=11, push=.05,
                 badges=[badge('star', 'fight5+.1', (250, 820), .72, 'OUCH!', 118, STAR_BLUE)],
                 bursts=[('fight5+.15', (400, 1200), 34, 'star')]),
            shot('fight6-.12', (PURPLE, DUSK), [phone('fight', 11.4)], push=.05, spotlight=((330, 1250), (765, 1210))),
            shot('fight7-.1', (PINK, ROSE), [phone('fight', 24.35)], push=.05,
                 bursts=[('fight7.hugging', (540, 1150), 44, 'heart')]),
            shot('fight8-.12', (GREEN, LEAF), [
                phone('make-clog', .3, stop=WAIT, middle=(276, 1080), width=476, tilt=-3,
                      taps=[('fight8.one-.05', SHUTTER)], jumps=[('fight8.one-.05', SNAP), ('fight8.one+.12', 13.75)]),
                phone('make-mango', .3, stop=WAIT, middle=(790, 1080), width=476, tilt=3,
                      taps=[('fight8.photo', SHUTTER)], jumps=[('fight8.photo', SNAP), ('fight8.photo+.17', 14.0)])], enter='up', push=.03),
            ending('fight9', (CYAN, BLUE), 'fight', 28.9, pet('clog', (205, 1480), .60),
                   pet('mango', (890, 1480), .58, flip=True))],
        sounds=[
            ('start+.12', 'thud'), ('start+.2', 'zap'), ('fight2.clog-.05', 'ring'), ('fight3.mango-.05', 'ring'),
            ('fight4-2.2', 'zap'), ('fight4-1.95', 'heart'), ('fight4-1.3', 'thud'), ('fight4-1.2', 'heart'), ('fight4-.55', 'heart'),
            ('fight4.fight-.05', 'whoosh'), ('fight4.fight+.18', 'crash'), ('fight4.fight+.72', 'scuffle'), ('fight5+.1', 'boing'),
            ('fight7-.15', 'thud'), ('fight7-.12', 'slide'), ('fight7.hugging', 'sparkle'), ('fight9-.1', 'sparkle')]),
    'three': dict(
        tempo=128, chords='bounce', question='What will you|bring to life?', asks='three8.what',
        drum_roll=[('three4-.1', 'three5-.12', 'effects', 1)],
        lines=[
            ('three1', 0, ['Three things in|my house are alive!', 'Wait for|number three.']),
            ('three2', .25, ['One! My mug.', 'He loves|cookies.']),
            ('three3', .45, ['Two! My shoe.', 'Always angry.']),
            ('three4', .35, ['And number|three...']),
            ('three5', .95, ['My alarm|clock!', 'Nobody|likes him.']),
            ('three6', .55, ['Until the|party starts!']),
            ('three7', .95, ['It takes|one photo.']),
            ('three8', .4, [])],
        shots=[
            shot('start', (CYAN, BLUE), [phone('empty-purple', 0, width=640)],
                 [pet('mug', (200, 1430), .66), pet('clog', (850, 1430), .68, flip=True), pet('clock', (540, 1850), .64, dark=1)],
                 [badge('dot', 'start+.05', (120, 930), .75, '1', PINK), badge('dot', 'start+.16', (950, 1060), .75, '2', ORANGE),
                  badge('star', 'start+.28', (540, 1600), .6, '?', 300, STAR_GOLD)]),
            shot('three2-.12', (YELLOW, ORANGE), [phone('mug', 3.6, jumps=[('three2.he-.12', 9.75)],
                                                       taps=[('three2.he+.22', COOKIE)])], enter='up',
                 badges=[badge('dot', 'three2-.05', (150, 560), .95, '1', PINK)]),
            shot('three3-.12', (PURPLE, VIOLET), [phone('clog', 2.95)], enter='up', push=.05,
                 badges=[badge('dot', 'three3-.05', (930, 560), .95, '2', ORANGE)]),
            shot('three3.always-.1', (PURPLE, VIOLET), [phone('make-clog', 13.3)], push=.05),
            shot('three4-.12', (RED, CRIMSON), [phone('make-clock', .3, stop=WAIT, taps=[('three5-.42', SHUTTER)],
                                              jumps=[('three5-.42', SNAP)])], enter='up', push=.05,
                 badges=[badge('dot', 'three4.three-.05', (150, 560), .95, '3', BLUE)]),
            shot('three5-.2', (YELLOW, ORANGE), [phone('make-clock', 13.55)], push=.05, flash=True,
                 bursts=[('three5-.15', (540, 900), 50, 'confetti')]),
            shot('three5.nobody-.1', (CYAN, BLUE), [phone('three', 9.6)], push=.05),
            shot('three6-.1', (PINK, ROSE), [phone('three', 2.2, jumps=[('three6.party', .9)])], push=.05,
                 bursts=[('three6.party', (540, 1000), 70, 'confetti'), ('three6.party+.45', (300, 900), 40, 'star')]),
            shot('three7-.1', (GREEN, LEAF), [phone('make-mug', .45, stop=WAIT, taps=[('three7$-.15', SHUTTER)],
                                             jumps=[('three7$-.15', SNAP)])], enter='up'),
            ending('three8', (PURPLE, VIOLET), 'three', .55, pet('mug', (190, 1480), .62), pet('clock', (885, 1480), .58))],
        sounds=[
            ('start+.05', 'pop'), ('start+.2', 'pop'), ('three1.wait-.1', 'boing'), ('three2-.1', 'whoosh'),
            ('three2.he+.75', 'crunch'), ('three3-.1', 'whoosh'), ('three3.always', 'thud'), ('three5-.15', 'alarm'),
            ('three5.nobody', 'sad'), ('three6.party', 'sparkle'), ('three8-.1', 'sparkle')]),
}
