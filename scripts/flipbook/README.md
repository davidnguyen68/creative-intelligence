# Flipbook: preview clips from the studio's own drawings

Make a short, lively clip of Haru, Kuku and Yuki from a list of what they do, where, when and how fast. No video model, no upload, no cost. No character is redrawn: each picture is a studio sticker with its ears, paws, tail, eyes, wings or feet turned a little, plus in-between pictures that warp one sticker toward the next.

## Make a clip

On the Mac mini, from the repository folder:

```sh
uv run scripts/flipbook/make.py scripts/flipbook/clips/sample.json -o ~/Movies/sample.mp4
```

It takes two to three minutes for ten seconds of film: 1080 × 1920, 60 pictures a second, sound at about −14 LUFS. Add `--sheet sheet.png` for a contact sheet. The first run lets `uv` download its Python packages. FFmpeg and `ffprobe` must be installed.

The art, sounds and clock are private and never go into Git. They live in a `flipbook-art` folder in `Projects` on the Mac mini's external drive, with a note of where each file came from. Elsewhere, pass `--art FOLDER` or set `FLIPBOOK_ART`. The whistled notes use a macOS system font.

Six clips come with the tool:

| Clip | Place | What happens | Length |
| --- | --- | --- | --- |
| `clips/sample.json` | board | Haru and the alarm clock | 10.7 s |
| `clips/haru-and-kuku.json` | board | Kuku says no, then does it | 9.8 s |
| `clips/haru-and-yuki.json` | board | The turtle Yuki arrives slowly and ends up on its back | 10.6 s |
| `clips/moon-jump.json` | moon | Haru jumps too high and is gone for a while | 11 s |
| `clips/meadow-nap.json` | meadow | Haru wants a nap, Kuku will not stop giggling | 11 s |
| `clips/kitchen-hot-seat.json` | kitchen | Haru gets comfortable too close to the stove | 10.5 s |

## Write your own

Copy a clip file and change it:

```json
{
  "length": 6,
  "cast": {
    "haru": {"x": 665, "does": [[0, "sulk"], [1.3, "idea"], [1.94, "poke"], [3.26, "stare", 0.8]]}
  }
}
```

Each row is `[start in seconds, action, speed]`; speed is 1 when left out, 2 is twice as fast. An action lasts until the next row, so cut it short or leave it running by moving the next start. A character is not on screen before its first row. `x` is where it stands, from about 150 (left) to 750 (right). An optional `"camera": [[time, x, y, distance], ...]` replaces the camera moves the actions bring; a clip with two friends needs one.

`"scene"` picks the place: `board` (when left out), `meadow`, `moon` or `kitchen`. The last three are single stills cut from the studio's story animations, kept in the art folder's `scenes/`; each adds its own quiet background sound. The camera never looks past the still. Another place needs its still there and a line in `SCENES` in `clip.py`: how wide it is and where feet stand.

The clock appears when anyone pokes or shoves it. It falls at the first shove and hits the floor 0.9 s later.

| Haru | What happens | About |
| --- | --- | --- |
| `sulk` | Lies and hears the clock | 1.3 s |
| `idea` | Sits up with a plan | 0.6 s |
| `poke` | Turns and pokes the clock twice | 1.3 s |
| `stare` | Stares at you | 1.2 s |
| `shove` | Winds up and shoves the clock off | 0.9 s |
| `peek` | Peeks over the ledge | 0.5 s |
| `jump` | Jumps and lands | 0.4 s |
| `shock` | Shakes, mouth open | 0.7 s |
| `caught` | Wide eyes, looking around | 1.1 s |
| `whistle` | Whistles, as if nothing happened | 1.4 s |
| `laugh` | Laughs | 1.1 s |
| `sideeye` | Looks hard to the left | 1.3 s |
| `wait` | Holds still, only the eyes move | 2 s |
| `gasp` | Caught by surprise | 0.7 s |
| `leap` | Jumps four times as high | 0.4 s |
| `soar` | Flies up out of the picture | 0.8 s |
| `fall` | Drops back in from above and lands | 1.1 s |
| `smoulder` | Lies still while smoke creeps out underneath | 1.4 s |

| Kuku | What happens | About |
| --- | --- | --- |
| `drop` | Falls in from above | 0.6 s |
| `no` | Holds up the NO sign and shakes it | 1.4 s |
| `watch` | Huffs and keeps an eye on Haru | 1.3 s |
| `flick` | Flicks the clock off with one wing | 1.2 s |
| `laugh` | Giggles | 1.9 s |
| `duck` | Drops into the shell | 1 s |

| Yuki (the turtle) | What happens | About |
| --- | --- | --- |
| `walk` | Waddles in from the side | 1.6 s |
| `wave` | Says hello with one arm | 1.3 s |
| `think` | Thinks for a long while, hand on chin | 2 s |
| `gasp` | Caught by surprise | 0.7 s |
| `laugh` | Laughs | 1.3 s |
| `flip` | Tumbles onto the back and cannot get up | 1.5 s |
| `hide` | Ducks down and trembles | 1 s |
| `sleep` | Snores, on the back | 2 s |

A story works best with one want, one obstacle, a still wait and one surprise.

## What it checks

Each run ends with a report and fails if any line does:

- the picture count matches the length;
- a friend is squashed or stretched by at most 4% inside a pose;
- in the few pictures between two poses, height or width changes by at most 16%;
- no picture shows a torn-off piece;
- loudness is within 1 LUFS of −14.

These do not judge whether a clip is funny or looks right. Watch it.

## Add an action or a friend

An action is a few lines in `haru.py`, `kuku.py` or `yuki.py`: which drawing, what moves when, what sounds (`sound.py`) and, for Haru, where the camera goes. A new drawing also needs its joints and sixteen match points; a new friend needs a file like `kuku.py` and a line in `clip.py`. Keep turns small: a large one tears the outline, and Kuku's eyes are not closed because a lid would mean redrawing the lashes.
