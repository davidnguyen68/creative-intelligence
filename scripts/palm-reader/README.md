# Palm Reader · labelled palm

This is the source for one private 23-second vertical film, not a research skill. The phone shows the web prototype’s own sample hand, a guided choice and the full result summary. The outline and loading bar are ad graphics, not camera controls. The scan alone does not produce a reading.

```mermaid
flowchart LR
    A[Sample answer] --> B[Outline and sample scan] --> C[Gray cut]
    C --> D[Heart line and app choice] --> E[Head and Life lines] --> F[Result and Read my palm]
    G[Original music] --> H[Private MP4]
    F --> H
```

## Rebuild privately

1. Use the approved input pack outside the checkout. It contains `hand.png` (492 × 750 transparent cutout), `wood.png` (492 × 750 background) and `scan.png`, `choice.png`, `result.png` (297 × 629 web app crops). The line paths fit this specific hand. Do not substitute a comparison board, competitor asset or personal photo.
2. Use macOS with Avenir Next Bold, Python 3, Pillow, NumPy and FFmpeg with libx264 and AAC. The production versions were Python 3.14, Pillow 12.2, NumPy 2.4 and FFmpeg 8.1. From the repository root, give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/palm-reader/render.py "$INPUTS" "$OUTPUT/Palm-Reader-labelled-palm.mp4"
   ```

3. Play the export with sound. Check that the answer is visible immediately, the hand enters the outline at 4 seconds and the bar fills before the phone appears. The music dips at the scan and lifts before the cut to gray at 6 seconds. Check one label per line, with the four Heart line choices before the Head and Life lines. The music softens around 18.5 seconds. The complete result and **Read my palm** must stay visible from 20 seconds to the end.

`score.py` synthesizes an original instrumental score for this film without recordings, samples, narration or network access. No separate music file is needed. The source does not include or grant rights to the private artwork. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
