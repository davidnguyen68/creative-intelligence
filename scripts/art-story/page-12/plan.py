"""Page 12: the times and the words of the film. Plain Python, so the tests read it without the render tools."""

# ---- the whole film, in seconds
PHONE = 3.0    # the book gives way to the phone
PUSH = 4.85    # the picture starts to move in on the phone
GAME = 5.9     # the game fills the picture

# ---- the game, in seconds from GAME
STEPS = ('mary', 'robin', 'hat')
TOUCH = {'mary': 1.0, 'robin': 5.2, 'hat': 9.0}
LAND = {'mary': 3.0, 'robin': 6.9, 'hat': 10.7}
FINISH = 11.7  # the finished picture grows
LIVE = 12.4    # it comes alive
LEAVE = 16.5   # the picture moves back out to the room

# ---- and the whole film again
ROOM = GAME + LEAVE
PULL = 0.9     # how long moving back out takes
END = ROOM + 3.9
LENGTH = END + 2.64 + 0.9  # the end card, and a rest on its last frame

# ---- where each generated clip is joined, in seconds of that clip
BOOK_FROM = 1.9    # the thumb strokes the unread pages
PHONE_AGAIN = 3.3  # the hand then pats the closed book
ALIVE_FROM = 1.0   # the first second redraws an arm, so it is left out
PATS = (1.42, 2.03)  # the two pats, in seconds from ROOM

# ---- words
OPENING = 'Still on page 12.'
TITLE = 'So I play the book.'
TASK = 'Drag each piece to its outline'
LINES = {  # Chapter VIII, word for word; each one appears once its piece has landed
    'mary': '\u201c\u2026swung aside some loose ivy trails\u2026\u201d',
    'robin': '\u201cMary had stepped close to the robin\u2026\u201d',
    'hat': '\u201cIt was the knob of a door.\u201d',
}
BOOK, AUTHOR = 'The Secret Garden', 'by Frances Hodgson Burnett'
CLOSING = 'Page 12 can wait.'
