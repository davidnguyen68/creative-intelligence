# Palm Reader films

Two private vertical films, not research skills: the [labelled palm](#labelled-palm) cut and the [glowing line](#glowing-line) cut.

## Labelled palm

This is the source for one private 23-second vertical film, not a research skill. A moving hand from a video model fills the frame; the heart, head and life lines are drawn on its real creases and follow the skin as the fingers spread and curl. The phone plays recordings of the web prototype: the scan of its own sample hand and one guided Heart line choice being made. It ends on that session’s full result summary. The outline and loading bar are ad graphics, not camera controls. The scan alone does not produce a reading.

```mermaid
flowchart LR
    A[Sample answer] --> B[Outline and loading bar] --> C[Gray cut]
    C --> D[Heart, Head and Life lines] --> E[Sample scan and app choice] --> F[Result and Read my palm]
    G[Original music] --> H[Private MP4]
    F --> H
    H --> QC[Check film and play with sound] --> Story[Story card]
```

### Rebuild privately

1. Use the private input pack, `Palm-Reader-moving-hand-inputs.zip`, which is handed over and kept with the private review copy of the film. Unpack it outside the checkout. They are production files, not separately approved artwork.

   | File | Content |
   | --- | --- |
   | `open.mp4` | 144 frames, 720 × 1280: the half-closed hand opening on the table |
   | `hold.mp4` | 240 frames, 720 × 1280: the same open palm while its fingers spread, curl and settle |
   | `hand-mask.png` | 720 × 1280 silhouette of the open hand in `open.mp4`, for the outline |
   | `scan.mp4` | 27 frames, 720 × 1560: the prototype’s sample scan drawing its lines |
   | `choice.mp4` | 112 frames, 720 × 1560: four Heart line choices, then one picked in the last half second |
   | `result.png` | 720 × 1560 result screen reached after that pick |

   The hand clips run at 24 frames per second, and so does the film. They were generated from written descriptions with Google Flow (Omni 1.2 Flash); nobody was filmed. `open.mp4` ends in the pose that starts and ends `hold.mp4`, so one set of line points serves both and the hand plays as one shot from 4 to 16 seconds. The clips carry Google’s visible star mark; keep it uncovered and in frame. Their own near-silent sound is not used. Both app recordings run at 30 frames per second, in real time and without sound. The line points fit this specific hand; new footage needs new points in `LINES`. Do not substitute a comparison board, competitor asset or personal photo.
2. Use macOS with Avenir Next Bold, Python 3, Pillow, NumPy, OpenCV (`opencv-python-headless`) and FFmpeg with libx264 and AAC. The production versions were Python 3.12, Pillow 13.0, NumPy 2.5, OpenCV 5.1 and FFmpeg 8.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/palm-reader/render.py "$INPUTS" "$OUTPUT/Palm-Reader-moving-hand.mp4"
   ```

3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py palm-reader "$INPUTS" "$OUTPUT/Palm-Reader-moving-hand.mp4" --story labelled
   ```

4. Play the export with sound. Check that the answer is visible immediately, the hand opens into the outline from 4 seconds and the bar fills before the cut to gray at 6 seconds. The colored lines must stay on the creases while the fingers move, with no jumps. The music dips at the outline and lifts before the gray. The Heart, Head and Life lines start at 7, 10 and 13 seconds with one label each, and nothing interrupts the hand between them. The phone appears at 16 seconds: the scan must keep moving, then the four Heart line choices must be readable before one is picked near 18.5 seconds. The music softens around 18.5 seconds. The complete result and **Read my palm** must stay visible from 20 seconds to the end.

`score.py` synthesizes an original instrumental score for this film without recordings, samples, narration or network access. No separate music file is needed. The source does not include or grant rights to the private artwork. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.

## Glowing line

A 22-second film shot like a phone video of a hand at home. The hand moves in close, the Heart line lights on its crease and the voice asks for a scan; an outline runs round the hand, then the Heart, Head and Life lines draw with the app’s own one-line meanings. The rest is the web prototype’s screens: the photo step, the scan of its sample hand, one Heart line choice, the reading that came out of it and **Read my palm**. The prototype is not in a store, so the film shows no store page or badge.

### Rebuild privately

1. Use the private input pack, `Palm-Reader-glowing-line-inputs.zip`, which is kept with the private review copy. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `close.mp4` | 144 frames, 720 × 1280: the raised hand as the camera moves in |
   | `open.mp4` | 192 frames, 720 × 1280: the same hand held open, opening from half curled |
   | `voice-0.wav` to `voice-5.wav` | The six spoken lines, 16-bit mono |
   | `photo.png`, `result.png`, `lines.png` | 720 × 1560 prototype screens: the photo step, the reading, the hand art used on the end card |
   | `scan.mp4` | 188 frames, 720 × 1560 at 30 per second: the scan of the prototype’s sample hand |
   | `choice.mp4` | 89 frames, 720 × 1560 at 30 per second: the Heart line question and one pick |

   The hand clips were generated with Google Flow (Omni 1.2 Flash) from a generated start picture; nobody was filmed. The clips carry Google’s visible star mark; keep it uncovered. The line points and hand tracing in `glow.py` fit this footage only; new footage needs new ones.
   The voice is one made-up woman, so it copies no person. It is made locally in two steps with [mlx-audio](https://github.com/Blaizzy/mlx-audio), which needs a Mac with Apple silicon:

   1. `mlx-community/Qwen3-TTS-12Hz-1.7B-VoiceDesign-8bit`, seed 41, speaks a reference once. Description: “A young woman of about twenty-five with a warm, clear, soft voice. She speaks close and relaxed, like a friend showing you something on her phone, quietly curious and pleased. Natural American accent.” Words: “Hold your hand up to the window. See that line under your fingers? Stay with me, and look closely. It starts here, and it curves like this. That is the part people miss. Now let me show you the rest.”
   2. `mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit` reads each line in that voice, given the reference and its words. The pack holds the chosen takes, trimmed of silence.
2. Use the same tools as the labelled-palm cut. From the repository root:

   ```sh
   python3 -B scripts/palm-reader/glow.py "$INPUTS" "$OUTPUT/Palm-Reader-glowing-line.mp4"
   ```

3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py palm-reader "$INPUTS" "$OUTPUT/Palm-Reader-glowing-line.mp4" --story glow
   ```

4. Play the export with sound. The lines must stay on the creases through the camera move and finger movement. The words are: “This is your heart line. Where it ends is your first clue.”, “Scan your palm.” and “Heart line: how you love. Head line: how you think. Life line: your energy.” Each label appears as its line is named. The scan screen is marked **Sample hand** and the reading **Sample reading**; **Read my palm** must stay visible to the end.

`glow_score.py` synthesizes the music and effects and mixes the spoken lines over them. Nothing in the film uses another ad’s footage, sound, name or claims, and it makes no prediction about age or life events. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
