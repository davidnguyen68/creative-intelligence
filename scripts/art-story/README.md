# Art Story “Guess the book” ad

The source for two private vertical cuts of one ad idea, not a research skill. The ad drops pieces of an Art Story scene into their white outlines and asks which book it is, under three covers: Dracula, Frankenstein and The Wonderful Wizard of Oz. The two cuts test two directions against each other. No video model is used.

| Cut | Length | What happens |
| --- | --- | --- |
| `rival` | 16.6 s | Close to what rival puzzle ads run, with trouble at once: a girl’s friends are thrown out of the picture. The hand brings back her dog, tries the tin man on the wrong place, then fits him and the lion. Then the ad asks which book it is and answers |
| `twist` | 22.4 s | At night an axe, a man made of metal and a girl in white all point to Frankenstein. Then a lion walks in, day breaks on The Wonderful Wizard of Oz, and the ad asks how many clues were needed |

```mermaid
flowchart LR
    R1[rival: her friends are scattered] --> R2[Bring them back: one wrong try, three right]
    R2 --> R3[Which book is this? The Wizard of Oz]
    T1[twist: an axe, which book is this?] --> T2[Clues dragged into their outlines]
    T2 --> T3[Frankenstein, then a lion, then Oz]
    R3 --> E[End card: Art Story, play your favorite book]
    T3 --> E
```

The three covers, the clue labels and friend counter, the headlines, the pieces flying apart, the red cross and the night light are ad presentation, not game features. The scene, the pieces, the white outlines, the tray, the hand, the logo and the end card come from the studio’s earlier Art Story ads.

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
3. Play each export with sound. In both, every drag must start on the piece in the tray and end on its outline, except the one wrong try in `rival`. In `rival`, the friends fly apart at 0.35 seconds, the tin man is crossed out at 4.8 and the fingertip is on Oz at 11.5. In `twist`, the axe lands at half a second, the fingertip is on Frankenstein at 6.7 seconds and on Oz at 11.4, and the music stops when the lion lands at 9.4.

## How it is made

- `story.py` holds both cuts’ timing: camera, hand, drags, headlines, covers and the end card.
- `render.py` draws them at 1080 × 1920 and 30 pictures a second.
- `score.py` synthesizes the music and effects without recordings or samples.

The pieces were cut from the footage of the studio’s [Oz zoom ad](https://youtu.be/mGWATg3S7CM) and the covers from its [book choice ad](https://youtu.be/9vXNR4PbHUM), by hand-traced outlines. Some outlines are partial, as the game draws them. Places that one piece hides in another stay hidden in both cuts: keep the girl in place before the lion lands, and let the axe land no later than the metal man. Sharper art from the game’s design file would replace the cut-outs file for file.

The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
