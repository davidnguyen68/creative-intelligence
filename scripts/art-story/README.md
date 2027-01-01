# Art Story “Guess the book” ad

The source for two private vertical cuts of one ad idea, not a research skill. The ad drops pieces of an Art Story scene into their white outlines and asks which book it is, under three covers: Dracula, Frankenstein and The Wonderful Wizard of Oz. The two cuts test two directions against each other. No video model is used.

| Cut | Length | What happens |
| --- | --- | --- |
| `rival` | 18.1 s | Close to what rival puzzle ads run: an axe, a girl and a lion arrive, the hand picks Frankenstein, **FAIL**, “Can you do better?” |
| `twist` | 22.4 s | At night an axe, a man made of metal and a girl in white all point to Frankenstein. Then a lion walks in, day breaks on The Wonderful Wizard of Oz, and the ad asks how many clues were needed |

```mermaid
flowchart LR
    A[Axe slams in: which book is this?] --> B[Clues dragged into their outlines]
    B --> R[rival: wrong cover, FAIL, can you do better?]
    B --> T[twist: Frankenstein, then a lion, then Oz]
    R --> E[End card: Art Story, play your favorite book]
    T --> E
```

The three covers, the clue labels, the headlines, the FAIL stamp and the night light are ad presentation, not game features. The scene, the pieces, the white outlines, the tray, the hand, the logo and the end card come from the studio’s earlier Art Story ads.

## Rebuild privately

1. Use the private input pack, `Art-Story-guess-the-book-inputs.zip`, which is kept with the private review copy. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `plate.png`, `meta.json` | The 1542 × 2008 room with its eight movable pieces taken out, rebuilt from earlier moments of the footage, and each piece’s place in it |
| `canon.png` | The finished scene, laid along the edges where settled pieces meet |
   | `sp_*.png`, `ol_*.png` | Each piece, and the white outline of its empty place. The `bench` piece is the group of bench, stool and loose metal parts |
   | `tray_*.png` | The pieces as the earlier ad’s tray shows them, where the piece itself is partly covered in the finished scene |
   | `hand.png`, `logo.png`, `cover_*.png` | The tutorial hand, the Art Story logo and the three book covers |
   | `end/0000.jpg` to `end/0065.jpg` | 1080 × 1920 frames of the earlier ad’s end card, at 25 per second |
   | `fonts/CrimsonText-*.ttf` | [Crimson Text](https://github.com/google/fonts/tree/main/ofl/crimsontext) Bold and SemiBold (SIL Open Font License 1.1) |

2. Use Python 3 with NumPy, OpenCV (`opencv-python-headless`) and Pillow, and FFmpeg with libx264 and AAC. The production versions were Python 3.12, NumPy 2.6, Pillow 13.0, OpenCV 5.1 and FFmpeg 9.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/art-story/render.py "$INPUTS" "$OUTPUT/art-story-rival.mp4" --cut rival
   python3 -B scripts/art-story/render.py "$INPUTS" "$OUTPUT/art-story-twist.mp4" --cut twist
   ```

   `--stills 0.5 7.6` writes those moments as pictures into the output folder instead, for checking a change.
3. Play each export with sound. In both, the axe lands at half a second, and every drag must start on the piece in the tray and end on its outline. In `rival`, the fingertip is on Frankenstein at 10.2 seconds, as **FAIL** appears. In `twist`, it is on Frankenstein at 6.7 seconds and on Oz at 11.4, and the music stops when the lion lands at 9.4.

## How it is made

- `story.py` holds both cuts’ timing: camera, hand, drags, headlines, covers and the end card.
- `render.py` draws them at 1080 × 1920 and 30 pictures a second.
- `score.py` synthesizes the music and effects without recordings or samples.

The pieces were cut from the footage of the studio’s [Oz zoom ad](https://youtu.be/mGWATg3S7CM) and the covers from its [book choice ad](https://youtu.be/9vXNR4PbHUM), by hand-traced outlines. Some outlines are partial, as the game draws them. Places that one piece hides in another stay hidden in both cuts: keep the girl landing before the lion, and the axe before the metal man. Sharper art from the game’s design file would replace the cut-outs file for file.

The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
