# Paperly film

The source for one private 13-second vertical film, not a research skill. It is a test of building an ad from free stock video: a real hand holds a real phone over a white desk, and everything that is ours is laid into that footage. A handwritten letter lies on the desk, Paperly’s prototype screens play on the phone held above it, and the index finger of the other hand, from a second clip, taps **Next**, **Create PDF** and **Share**. No video model is used.

```mermaid
flowchart LR
    A[Handwritten letter] --> B[Phone slides in] --> C[Page found and scanned]
    C --> D[Next] --> E[Create PDF] --> F[PDF created] --> G[Share]
    G --> H[White paint wipe] --> I[Create a PDF end card]
    J[Original music and effects] --> K[Private MP4]
    I --> K
    K --> QC[Check film and play with sound] --> Story[Story card]
```

## Rebuild privately

1. Use the private input pack, `Paperly-stock-clip-inputs.zip`, which is kept with the private review copy. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `phone-clip.mp4` | 202 frames, 1080 × 1920 at 25 per second: the clip of the phone, as downloaded |
   | `tap-clip.mp4` | 245 frames, 1920 × 1080 at 25 per second: the clip of the tapping hand, as downloaded |
   | `screens/0026.png` to `screens/0275.png` | 590 × 1277 prototype screens, one for each film frame from the phone’s entry to the wipe |
   | `end-icon.png`, `end-words.png`, `end-button.png` | 1080 × 1920 transparent layers of the end card |

   The clips are [Pexels video 7657446](https://www.pexels.com/video/7657446/) and [Pexels video 7657455](https://www.pexels.com/video/7657455/), both by Cup of Couple. The [Pexels license](https://www.pexels.com/license/) allows free use and editing, advertising included, without credit. It does not allow unaltered copies to be sold, or people or brands in the footage to appear to endorse a product. The film mirrors the first clip, changes its speed, replaces its green screen, lays the letter on its desk and leaves out the hand that rests there. From the second clip it takes only the tapping hand.

   The screens come from the web prototype with small edits: the letter replaces its sample page and gives the file its name, one loading screen is shorter, other companies’ apps are left out of the share sheet, and a file size saving and a scanner note are hidden. The words on screen and on the end card use Roboto Flex (SIL Open Font License 1.1).
2. Use Python 3 with NumPy, SciPy and OpenCV (`opencv-python-headless`), and FFmpeg with libx264 and AAC. The production versions were Python 3.14, NumPy 2.5, SciPy 1.18, OpenCV 5.1 and FFmpeg 8.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/paperly/render.py "$INPUTS" "$OUTPUT/Paperly-stock-clip.mp4"
   ```

   It needs about 3 GB of free disk space while it runs.
3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py paperly "$INPUTS" "$OUTPUT/Paperly-stock-clip.mp4"
   ```

4. Play the export with sound. The letter must lie still on the desk while the camera moves, with the phone held above it. The phone slides in at 1.1 seconds, the page is found at 3.3 and the flash comes at 4.5. The fingertip must be on **Next** at 5.6, on **Create PDF** at 6.5 and on **Share** at 9.2, and each button changes shade while it is touched. White paint covers the picture at 10.3 seconds, and **Create a PDF** must stay visible from 11.6 seconds to the end.

## How it is made

- `track.py` follows the green screen’s four corners and the specks in the desk, so the screens and the letter move with the footage.
- `letter.py` draws the invented letter with pen strokes. Every character has its own path and varies each time, so it is not a font.
- `shot.py` separates the holding hand and the phone from the desk by colour, puts the letter under them with a softened copy of the clip’s own shadow, and replaces the green screen.
- `tap.py` cuts the tapping hand out of the second clip and ties its fingertip to a point on each button, so it stays there while the phone moves.
- `endcard.py` draws the paint and the end card, with the holding hand cut out of the first clip.
- `score.py` synthesizes the music and effects without recordings or samples.

The track settings, the mattes and the timing in `TIMES` fit these clips only. In the first clip a thumb taps the middle of the screen, where the app has no button, so `TIMES` uses only the part without it. The button positions in `tap.py` belong to these screens: change them together.

Nothing in the film uses another ad’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
