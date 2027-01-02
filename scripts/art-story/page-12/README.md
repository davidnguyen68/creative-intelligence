# Art Story “Page 12” film

The source for one private 30-second vertical film, version 1, not a research skill. A reader is still on page 12 of a thick old book, puts it down and plays the book instead. On the phone, a finger drags three pieces of *The Secret Garden* to their outlines, slowly, and each piece that lands shows its line of the book. The finished picture comes alive, and the closed book gets two pats: page 12 can wait.

```mermaid
flowchart LR
    A[Still on page 12] --> B[So I play the book: the phone comes up]
    B --> C[The game fills the picture]
    C --> D[Drag a piece to its outline]
    D --> E[Its line of the book appears]
    E -->|two more pieces| D
    E --> F[The finished picture comes alive]
    F --> G[Page 12 can wait, then the end card]
    H[Original waltz, synthesized] --> I[Private MP4]
    G --> I
```

| Second | Picture | Sound |
| --- | --- | --- |
| 0 | Hands on a thick open book, near its first pages. A thumb strokes the unread ones. “Still on page 12.” | One low chord and the quiet of the room |
| 3 | The book is closed. A hand holds a phone with the puzzle on it. “So I play the book.” From 4.9 the picture moves in on the phone | A few bells, then a slow music-box waltz |
| 5.9 | The game screen fills the picture, with the first piece in the tray and a yellow arrow to its outline | The waltz goes on |
| 6.9 to 8.9 | Mary is dragged to the lit outline. 1 / 3, “…swung aside some loose ivy trails…” | A soft click, then bells |
| 11.1 to 12.8 | The robin. 2 / 3, “Mary had stepped close to the robin…” | The same, higher |
| 14.9 to 16.6 | The hat. 3 / 3, “It was the knob of a door.” | The same, highest |
| 17.6 to 22.4 | The finished picture grows, the book’s name comes under it, and at 18.3 it comes alive | Rising bells and a held chord |
| 22.4 | Back out to the hand with the phone. The other hand pats the closed book twice. “Page 12 can wait.” | Two soft thuds |
| 26.3 to 29.8 | The studio’s end card | Bells over a last chord |

The quotes are word for word from Chapter VIII of *The Secret Garden*. The quotes that appear with the pieces, the headlines, the moving picture and the room are ad presentation, not game features. The count is of the three pieces this scene shows, not of a whole level. The yellow light on the outline in play and the yellow arrow at the start point out what to do. The picture, the pieces and the end card are the game’s own art. The white outlines are drawn again here in the game’s chalk style.

## Rebuild privately

1. Use the private input pack, `Art-Story-page-12-inputs.zip`, which is kept with the private review copy. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `book.mp4`, `phone.mp4` | The two generated shots of hands, 8 seconds each. The phone’s screen is plain green |
   | `alive.mp4` | The finished picture, moving a little, 8 seconds, generated |
   | `s0.png` to `s3.png` | The board before the first piece and after each of the three, without outlines |
   | `sp_*.png`, `vis_*.png`, `meta.json` | The three pieces at board size, the part of each that the finished picture shows, and each one’s place |
   | `hand.png` | The tutorial hand |
   | `end/0000.jpg` to `end/0065.jpg` | 1080 × 1920 frames of the earlier ad’s end card, at 25 per second |
   | `fonts/` | [Crimson Text](https://github.com/google/fonts/tree/main/ofl/crimsontext) Bold and SemiBold and [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito), all under the SIL Open Font License 1.1 |
   | `how/` | For reference: the script that cut the boards and pieces from the earlier ad’s frames, and the start picture and the words each clip was generated from |

2. Use Python 3 with NumPy, Pillow and OpenCV, and FFmpeg with libx264, AAC and the `loudnorm` and `ebur128` filters. The production versions were Python 3.12, NumPy 2.6, Pillow 13.0, OpenCV 5.1 and FFmpeg 9.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/art-story/page-12/render.py "$INPUTS" "$OUTPUT/art-story-page-12-v1.mp4"
   ```

   It draws eight stretches of the film at the same time, and prints the finished loudness and true peak. `--sheet 4 8 13` writes those seconds as small pictures on one sheet instead, and `--frame 12` writes one full picture, for checking a change.
3. Play the export with sound. The screen must stay still inside the phone, with the fingers in front of it. The fingertip must be on the piece in the tray at 6.9, 11.1 and 14.9 seconds, and each piece must settle on its lit outline at 8.9, 12.8 and 16.6. Mary must have two arms while the picture moves, every hand five fingers, and the ribbon must stay in the first pages of the book.

   The [shared film check](../../../README.md#check-each-appbiz-film-before-the-story-card) does not cover this film.

## How it is made

- `plan.py` holds the times and the words. The tests read it without the render tools.
- `score.py` synthesizes the waltz and the effects without recordings, samples or borrowed tunes. The only recorded sound is the quiet room tone of the three clips.
- `render.py` draws the game’s screen at 1080 × 1920 and 30 pictures a second, lays it into the phone, and joins picture and sound.

The three clips were made with the Animate tool in Google Vids, each from one start picture: two generated photos of hands, a book and a phone, and the finished game picture. They are not footage of a real reader. Google’s sparkle stays on the clips. It falls outside the crop of the moving picture, so `render.py` draws it back on there. The moving picture redraws one of Mary’s arms in its first second, so the film starts it after that and hides the join with a soft white flash.

The art comes from the studio’s own [2023 ad](https://youtu.be/gGqSN_YeOJA) for the same scene, with that ad’s red outlines taken out. Only three pieces of the scene can be cut from it cleanly. Sharper art from the game’s design file would replace the pack file for file.

To change the pace, move `TOUCH` and `LAND` in `plan.py` together. The tests fail when a drag is shorter than 1.5 seconds or the rest after it shorter than 2.

Nothing in the film uses another company’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
