# ClipKeep films

The source for three private 26-second vertical films, not a research skill. They share one story and differ in the animal: a dog, a cat and a raccoon. Each opens on the animal’s face, takes the video away, then shows how ClipKeep saves it. All moving footage is free stock video: one clip of a hand tapping a phone, and one clip of each animal. No video model is used.

```mermaid
flowchart LR
    A[Animal fills the screen] --> B[The video is gone] --> C[Rewind]
    C --> D[1 Copy the link] --> E[2 Tap Save video] --> F[Saved on your phone]
    F --> G[3 Watch with no internet] --> H[Video lifts off the phone] --> I[Get ClipKeep]
    J[Narrator, original music and tap sounds] --> K[Private MP4]
    I --> K
    K --> QC[Check film and play with sound] --> Story[Story card]
```

## Words

| Seconds | On screen |
| --- | --- |
| 0.0 | Dog: One look, and your bad day is over. Cat: He hates everyone. And you love him. Raccoon: The internet is in love with raccoons. |
| 3.1 | But tomorrow, this video could be gone. |
| 6.0 | 1 Copy the link |
| 9.0 | 2 Tap Save video |
| 12.6 | Saved on your phone. |
| 14.2 | 3 Watch any time |
| 17.0 | Even with no internet. |
| 19.2 | ClipKeep. Keep the videos you love. Get ClipKeep |

## Rebuild privately

1. Use the private input pack, `ClipKeep-animal-films-inputs.zip`, which is kept with the private review copies. Unpack it outside the checkout.

   | File | Content |
   | --- | --- |
   | `hand/` | the frames the films use from the hand and phone clip, 1600 × 2160 |
   | `corners.npy` | the phone screen’s four corners in every frame of that clip |
   | `dog/`, `cat/`, `raccoon/` | the frames the films use from each animal clip |
   | `faces.npz` | the middle of the animal’s face in every frame, as a share of the width |
   | `screens/dog/`, `screens/cat/`, `screens/raccoon/` | 989 × 2148 prototype screens in lossless WebP, numbered by film frame |
   | `layers/` | transparent layers: captions, video player, gone and rewind screens, share menu, app icon and button |
   | `voice/` | 11 narrator lines, 24 kHz mono |

   The clips are Pexels videos [6612338](https://www.pexels.com/video/6612338/) (hand and phone), [7802455](https://www.pexels.com/video/7802455/) (dog), [28739122](https://www.pexels.com/video/28739122/) (cat) and [16001772](https://www.pexels.com/video/16001772/) (raccoon). The [Pexels license](https://www.pexels.com/license/) allows free use and editing, advertising included, without credit. It does not allow unaltered copies to be sold, or people or brands in the footage to appear to endorse a product. The films crop the clips, change their speed and play parts of the animal clips backwards.

   The app screens come from version 7 of the web prototype, with each animal’s video in place of its sample video. The words use Plus Jakarta Sans (SIL Open Font License 1.1). A local text-to-speech model speaks the lines in an invented voice, not a copy of a real person’s.
2. Use Python 3 with NumPy, SciPy and OpenCV (`opencv-python-headless`), and FFmpeg with libx264 and AAC. The production versions were Python 3.14, NumPy 2.5, SciPy 1.18, OpenCV 5.1 and FFmpeg 8.1. From the repository root, name the animal and give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/clipkeep/render.py dog "$INPUTS" "$OUTPUT/ClipKeep-dog.mp4"
   ```

   Use `cat` or `raccoon` for the other films. Each needs about 1.5 GB of free disk space while it runs.
3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same animal as `--story`, inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py clipkeep "$INPUTS" "$OUTPUT/ClipKeep-dog.mp4" --story dog
   ```

4. Play the export with sound. The fingertip must be on **Copy link** at 7.5 seconds, on **Save video** at 10.2 and on the saved video at 14.7. The green check, its sound and its caption arrive together at 12.6. The ending begins on one clear beat at 19.2 seconds, with nothing rushing before it, and **Get ClipKeep** stays visible from 23 seconds to the end.

## How it is made

- `hand.py` sets the order and speed of the hand clip, moves the camera, replaces the phone’s white screen and puts the finger back over it.
- `screen.py` draws what the phone shows. The prototype’s screens start when the app opens at 8.4 seconds. The recording is white for one frame, 375, as the video opens, so the saved screen is held for it.
- `animals.py` picks the clip frames for each scene and keeps the face in the middle.
- `ending.py` lifts the playing video off the phone without a cut, then adds one new thing per beat.
- `score.py` synthesizes the music and tap sounds without recordings or samples, and mixes in the narrator.

The music runs at 100 beats a minute, so one beat is 15 film frames. The taps, the saved check and the ending are timed to it: change picture and music together. The loudness is set once for the whole film, because automatic levelling makes the music swell between the lines.

## Before a film runs as an ad

- The screens are a prototype. Record them again from the finished app.
- After a copied link, the prototype’s own design needs one more tap than the films show.
- “Even with no internet” is not tested on a real phone.
- The gone screen, share menu, site names, video titles and file details are invented, and no store is named.

Nothing in the films uses another ad’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
