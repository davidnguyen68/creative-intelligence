# Face Reader films

The source for private vertical films, not a research skill. Face Reader is an app that reads a selfie and tells a playful story about the face. All people are free stock video, and no video model is used.

```mermaid
flowchart LR
    A1[photo: a friend takes a picture] --> B[The phone scans a face]
    A2[angry: everyone asks him the same thing] --> B
    A3[guess: the viewer guesses first] --> B
    B --> C[The app names features one by one]
    C --> D[The app’s own sentence, marked as it is read]
    D --> E[The people react]
    E --> F[What does your face say?]
    G[Voices, original music and app sounds] --> H[Private MP4]
    F --> H
    H --> QC[Check film and play with sound] --> Story[Story card]
```

## Words

| Story | Spoken |
| --- | --- |
| `photo`, 24 seconds, two friends | Why are you taking my photo? Shh! It is going to read your face. Your eyes are calm. Your brows are gentle. Because you look so calm, people assume nothing bothers you. In reality, you feel things deeply. Okay. Who told it that? Your face did! Face Reader. What does your face say? |
| `angry`, 26 seconds, one narrator | Everyone asks him the same thing. Are you angry? No. That is just his face. So we let Face Reader take a look. Level brows. Soft eyes. A defined jaw. And then, it said this. You’re the friend who remembers. Birthdays. Favourite foods. So no, he is not angry. He is planning your birthday. Face Reader. What does your face say? |
| `guess`, 26.7 seconds, one narrator | This app is about to read her face. But you go first. Is she serious? Is she shy? Or, is she playful? Got your answer? Her eyes. Her brows. Her smile. Warm, playful, and impossible not to smile back at! Did you get it right? Now, try your own face. Face Reader. What does your face say? |

The sentences about feeling deeply, remembering birthdays and being playful are the app’s own, so they are marked on its page and not shown as captions. The films promise nothing about the future, work or marriage.

## Rebuild privately

1. Use the private input pack, `Face-Reader-inputs.zip`, which is kept with the private review copies. Unpack it outside the checkout.

   | Files | Content |
   | --- | --- |
   | `clips/` | frames of the people and of three hands holding a phone |
   | `garden.npy`, `warm.npy`, `wall.npy` | the four corners of each filmed phone screen in every frame |
   | `app/` | the app’s pages frame by frame, the position of every word on them, and the app icon |
   | `sounds/` | the app’s own interface sounds |
   | `voice/friends/`, `voice/male/`, `voice/female/` | spoken lines, 24 kHz mono, and `words.json` with the start and end of every word |
   | `fonts/` | Instrument Sans (SIL Open Font License 1.1) |

   | Clip | Pexels video |
   | --- | --- |
   | `talk`, `laugh` | [8811275](https://www.pexels.com/video/8811275/), [8811006](https://www.pexels.com/video/8811006/); the app’s photo is from [8811003](https://www.pexels.com/video/8811003/) |
   | `stare`, `sigh` | [8477555](https://www.pexels.com/video/8477555/), [8477569](https://www.pexels.com/video/8477569/) |
   | `smile` | [7684698](https://www.pexels.com/video/7684698/) |
   | `garden`, `warm`, `wall` | [12039562](https://www.pexels.com/video/12039562/), [6279146](https://www.pexels.com/video/6279146/), [8166023](https://www.pexels.com/video/8166023/) |

   The [Pexels license](https://www.pexels.com/license/) allows free use and editing, advertising included, without credit. It does not allow unaltered copies to be sold, or people or brands in the footage to appear to endorse a product.

   A local text-to-speech model speaks the lines in invented voices, not copies of real people’s.
2. Use Python 3 with NumPy, SciPy, OpenCV (`opencv-python-headless`), Pillow and SoundFile, and FFmpeg with libx264 and AAC. From the repository root, name the story and the voice, and give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/face-reader/render.py angry female "$INPUTS" "$OUTPUT/Face-Reader-angry-female.mp4"
   ```

   `photo` takes the voice `friends`; `angry` and `guess` take `male` or `female`. Each film needs about 3 GB of free disk space while it runs.
3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same `--story`, `--voice`, inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py face-reader "$INPUTS" "$OUTPUT/Face-Reader-angry-female.mp4" --story angry --voice female
   ```

4. Play the export with sound. In `photo` a ring marks the press on **Tap to see it** at 12.3 seconds, because no finger is in view. The marked words must follow the voice. In `guess` the woman is framed above the pot in her hands, because it carries a prayer; keep it out of view.

## How it is made

- `stories.py` sets the shots, camera moves and cuts of each story.
- `phone.py` puts the app into the three filmed phones. Two show a white screen, which is covered up to the phone’s black frame; one shows a green screen, which is keyed out. The dark phone gets the mint rim of the friends’ phone.
- `ending.py` closes every film in the app’s own colours.
- `script.py` holds the words, when each is said, and the captions, which appear word by word with the voice.
- `score.py` synthesizes the music and most effects, adds the app’s interface sounds, and mixes in the voices.

The music runs at 90 beats a minute, so one beat is 20 film frames. Cuts are on beats or half beats: change picture and music together. Stock frames are never slowed; 25 frame clips therefore play slightly faster.

## Before a film runs as an ad

- The screens come from the web app. Record them again from the Android app.
- Each face reading is one of the app’s sample readings, chosen because its features match the measured face. It is not the result of a real scan.
- The people in the clips are stock models. They have not used the app, and they do not speak the lines.
- The clock, signal, battery and camera hole on the phones, and the messages in `angry`, are drawn. The symbol on the man’s ring is painted over, in the clip and in his photo.
- The films name no store and no price.

Nothing in the films uses another ad’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
