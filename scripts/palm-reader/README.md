# Palm Reader · labelled palm

This is the source for one private 23-second vertical film, not a research skill. A moving hand from a video model fills the frame; the heart, head and life lines are drawn on its real creases and follow the skin as the fingers spread and curl. The phone plays recordings of the web prototype: the scan of its own sample hand and one guided Heart line choice being made. It ends on that session’s full result summary. The outline and loading bar are ad graphics, not camera controls. The scan alone does not produce a reading.

```mermaid
flowchart LR
    A[Sample answer] --> B[Outline and loading bar] --> C[Gray cut]
    C --> D[Heart, Head and Life lines] --> E[Sample scan and app choice] --> F[Result and Read my palm]
    G[Original music] --> H[Private MP4]
    F --> H
```

## Rebuild privately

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

3. Play the export with sound. Check that the answer is visible immediately, the hand opens into the outline from 4 seconds and the bar fills before the cut to gray at 6 seconds. The colored lines must stay on the creases while the fingers move, with no jumps. The music dips at the outline and lifts before the gray. The Heart, Head and Life lines start at 7, 10 and 13 seconds with one label each, and nothing interrupts the hand between them. The phone appears at 16 seconds: the scan must keep moving, then the four Heart line choices must be readable before one is picked near 18.5 seconds. The music softens around 18.5 seconds. The complete result and **Read my palm** must stay visible from 20 seconds to the end.

`score.py` synthesizes an original instrumental score for this film without recordings, samples, narration or network access. No separate music file is needed. The source does not include or grant rights to the private artwork. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
