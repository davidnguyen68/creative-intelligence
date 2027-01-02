# Art Story “Start the party” film

The source for one private 30-second vertical film, not a research skill. A fiddler plays alone in the Fezziwig ballroom of *A Christmas Carol*. A finger drags the seven guest pieces to their outlines, one at a time and slowly, and each guest who lands brings one more player into the same tune. Before the last guest the band stops for a bar and the fiddle is alone again. Then the picture is whole and everyone dances.

There are two versions, the same until 24 seconds and with the same sound. In version 2 a clip from a video model, made from the finished picture, plays the dance: guests step, kick and sway, and the fiddler bows. Version 1 uses no video model; its guests are cut out and hop whole. The renderer makes version 2 when the input folder holds `dance.mp4`, and version 1 when it does not.

```mermaid
flowchart LR
    A[One fiddle: he is playing to an empty room] --> B[Drag a guest to its outline]
    B --> C[One more player joins on the beat]
    C -->|six more guests| B
    C --> D[One guest is still missing: the band waits]
    D --> E[The last guest lands: now they dance]
    E --> F[A Christmas Carol, then the end card]
    G[Original jig, synthesized] --> H[Private MP4]
    F --> H
```

| Second | Picture | Sound |
| --- | --- | --- |
| 0 | The game screen with the empty room, its dark outlines and the first guest waiting in the tray | A fiddle alone, with an echo |
| 0.7 to 2.5 | The dancing couple is dragged to the lit outline. The count goes to 1 / 7 | A cello joins |
| 4.5 to 20 | Five more guests, one every 3.5 seconds: a 1.5-second drag, then 2 seconds to look and listen under a line such as “+ a drum” | A drum, clapping hands, a flute, an accordion and sleigh bells join in turn |
| 21.7 | “One guest is still missing.” | The band stops for the bar from 22.5 to 23.5, and the fiddle is alone again |
| 23.5 | Mr Fezziwig lands. 7 / 7, “+ a second fiddle” | A second fiddle joins, and all eight play |
| 24 to 27.5 | “Now they dance.” The guests dance in time with the tune, the picture grows and the book’s name comes under it | The full band |
| 27.5 to 30 | The studio’s end card | A last chord, then bells over a held chord |

The growing tune, the “+ a cello” lines, the notes that float from the fiddle, the headlines and the dancing are ad presentation, not game features. The yellow light on the outline in play and the yellow arrow at the start point out what the game already shows. The room, the guests, the dark outlines, the tray, the count and the end card are the game’s own.

## Rebuild privately

1. Use the private input pack, `Art-Story-start-the-party-inputs.zip`, which is kept with the private review copy of version 1, or `Art-Story-start-the-party-v2-inputs.zip`, which adds the dancing clip. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `st_0.png` to `st_7.png` | The game’s 900 × 1200 board before the first guest and after each of the seven, with its own outlines for the guests still missing |
   | `sp_*.png`, `meta.json` | The seven guest pieces at board size, with each one’s place, the order they land in and who stands in front of whom |
   | `plate.png` | The room with no guests and no outlines, seen only where a dancing guest has moved aside |
   | `hand.png` | The tutorial hand |
   | `end/0000.jpg` to `end/0065.jpg` | 1080 × 1920 frames of the earlier ad’s end card, at 25 per second |
   | `fonts/CrimsonText-Bold.ttf`, `fonts/Nunito.ttf` | [Crimson Text](https://github.com/google/fonts/tree/main/ofl/crimsontext) Bold and [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito), both under the SIL Open Font License 1.1 |
   | `dance.mp4` | Version 2 only: the dancing clip, 1080 × 1920 with the picture in its lower 1080 × 1440, already fitted to the beat |
   | `how/` | Version 2 only, for reference: the picture and the words given to the video model, the take as it came out, and the two small scripts that made `dance.mp4` from it |
   | `cut/` | The two scripts that made the boards, the pieces and the empty room from the earlier ad’s frames, for reference |

2. Use Python 3 with NumPy and Pillow, and FFmpeg with libx264, AAC and the `ebur128` loudness filter. The production versions were Python 3.12, NumPy 2.6, Pillow 13.0 and FFmpeg 9.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/art-story/start-the-party/render.py "$INPUTS" "$OUTPUT/art-story-start-the-party-v2.mp4"
   ```

   For version 1, use the first pack, or take `dance.mp4` out of the folder.

   It draws eight stretches of the film at the same time and takes a minute or two. It sets one gain for the whole film, to −14 LUFS, and prints the finished loudness and true peak. One gain keeps the growth from one fiddle to the full band.

   `--sheet 0.7 2.5 23.5` writes those seconds as small pictures on one sheet instead, and `--frame 12` writes one full picture, for checking a change.
3. Play the export with sound. The fingertip must be on the guest in the tray at 0.7, 4.5, 8.0, 11.5, 15.0, 18.5 and 22.0 seconds, and each guest must settle on its lit outline at 2.5, 6.0, 9.5, 13.0, 16.5, 20.0 and 23.5. Each landing must bring in a new sound that stays. With the sound off, the count, the “+” lines and the notes must still tell who joined, and the guests must be seen to dance from 24 seconds. In version 2, also look at the dance picture by picture: every guest must keep the face, clothes and number of limbs they have in the finished picture.

   The [shared film check](../../../README.md#check-each-appbiz-film-before-the-story-card) does not cover this film.

## How it is made

- `plan.py` holds the times, the words and the tune as notes, and says how many are playing at any second. The tests read it without the render tools.
- `score.py` synthesizes the jig and the effects without recordings, samples or borrowed tunes. The tune is original: two eight-bar parts in D major.
- `render.py` draws the screen at 1080 × 1920 and 30 pictures a second, and joins picture and sound.

The art comes from the studio’s own [Catch the hint ad](https://youtu.be/lywM50jIMzM) for the same level. The boards are that ad’s frames with its hand taken out, so they keep the game’s hand-drawn outlines. The game draws an outline only where the finished picture shows that guest’s edge. Each guest is cut from the ad’s tray, where nothing covers it, and matched to its place on the board. Where the finished picture shows a guest, the piece takes its edge and colours from that picture, so the guests at rest are the game’s finished picture again. The empty room is the first board with the outlines painted out. In version 1’s dance every guest moves whole: it hops, leans, steps or swells, and nothing is redrawn or bent. A guest the picture’s edge cuts through moves only in ways that keep the cut out of sight. The fiddler is part of the room and stays still.

Version 2’s dance was made with the Animate tool in Google Vids from one start picture, the finished board with a plain band above it to fill a tall screen. The video model redraws every picture, so the guests are close to the game’s art, not cut from it. Ten takes were made. The one in the film keeps every guest’s face and clothes, and everyone in it moves except the woman with crossed arms at the window; others turned a guest around and gave them a new face or dress, or left some guests still. The take starts two pictures in and plays 1.11 times as fast, which brings Mr Fezziwig’s bounce from 1.8 to 2 a second, and its low point onto the beat. The model dulled the reds and oranges and softened the lines, so the take’s colours are moved back toward the finished board’s and its lines sharpened a little. The film fades from the finished board into the clip over 0.2 seconds.

Sharper art from the game’s design file would replace the pack file for file.

To change the pace, move `TOUCH` and `LAND` in `plan.py` together and keep every landing on a beat: a whole or a half second. The tests fail when a landing leaves the beat, when a drag is shorter than 1.5 seconds or the rest after it shorter than 2, or when the waiting bar no longer sits before the last guest.

Nothing in the film uses another company’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
