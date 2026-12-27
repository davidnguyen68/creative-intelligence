# Palm Reader · labelled palm

This is the source for one private 23-second vertical film, not a research skill. The phone plays recordings of the web prototype: the scan of its own sample hand and one guided Heart line choice being made. It ends on that session’s full result summary. The outline and loading bar are ad graphics, not camera controls. The scan alone does not produce a reading.

```mermaid
flowchart LR
    A[Sample answer] --> B[Outline and sample scan] --> C[Gray cut]
    C --> D[Heart line and app choice] --> E[Head and Life lines] --> F[Result and Read my palm]
    G[Original music] --> H[Private MP4]
    F --> H
```

## Rebuild privately

1. Use the private input pack, `Palm-Reader-labelled-palm-inputs.zip`, which is handed over and kept with the private review copy of the film. Unpack it outside the checkout. Its pictures derive from the approved comparisons; they are production files, not separately approved artwork.

   | File | Content |
   | --- | --- |
   | `hand.png`, `wood.png` | 492 × 750 cutout and empty table, both from the one clean hand photo |
   | `scan.mp4` | 27 frames, 720 × 1560: the prototype’s sample scan drawing its lines |
   | `choice.mp4` | 112 frames, 720 × 1560: four Heart line choices, then one picked in the last half second |
   | `result.png` | 720 × 1560 result screen reached after that pick |

   Both recordings run at 30 frames per second, in real time and without sound. The line paths fit this specific hand. Do not substitute a comparison board, competitor asset or personal photo.
2. Use macOS with Avenir Next Bold, Python 3, Pillow, NumPy and FFmpeg with libx264 and AAC. The production versions were Python 3.14, Pillow 12.2, NumPy 2.4 and FFmpeg 8.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/palm-reader/render.py "$INPUTS" "$OUTPUT/Palm-Reader-labelled-palm.mp4"
   ```

3. Play the export with sound. Check that the answer is visible immediately, the hand enters the outline at 4 seconds and the bar fills before the phone appears. The music dips at the scan and lifts before the cut to gray at 6 seconds. The scan must keep moving in the phone. Check one label per line, with the four Heart line choices readable and one picked before the Head and Life lines. The music softens around 18.5 seconds. The complete result and **Read my palm** must stay visible from 20 seconds to the end.

`score.py` synthesizes an original instrumental score for this film without recordings, samples, narration or network access. No separate music file is needed. The source does not include or grant rights to the private artwork. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
