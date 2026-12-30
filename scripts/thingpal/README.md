# ThingPal films

The source for private vertical films, not a research skill. ThingPal is an app that turns a photo of an ordinary object into a pet with a face, legs and a personality. The objects are free stock video and the app’s own screens show the pets; no video model is used.

```mermaid
flowchart LR
    A1[look: look at your mug, now look at mine] --> B[The app’s rooms, whole phone in view]
    A2[fight: a shoe is about to fight a mango] --> B
    A3[three: three things alive, wait for the third] --> B
    B --> C1[The real mug wakes up]
    B --> C2[A stare, a crash, a drum roll, then a hug]
    B --> C3[The alarm clock joins a party]
    C1 --> D[What will you bring to life?]
    C2 --> D
    C3 --> D
    E[Voice, original music and effects] --> F[Private MP4]
    D --> F
    F --> QC[Check film and play with sound] --> Story[Story card]
```

## Words

One young woman’s voice tells every story.

| Story | Spoken |
| --- | --- |
| `look`, 21.8 seconds | Look at your mug. Now look at mine! Mine has legs. Mine eats cookies. Mine has friends! How? I took one photo. I gave it a face, and legs. And boom! It’s alive! Now, look at your mug again. ThingPal. What will you bring to life? |
| `fight`, 29.6 seconds | My shoe is about to fight a mango! In this corner, Clog! Four legs, and always angry! In that corner, Mango! Small, sweet, and very cheeky! Ready? Fight! Ooh! Not the face! And the winner is... Wait. Are they hugging? I made them both with one photo each. ThingPal. Who will fight in your room? |
| `three`, 22.8 seconds | Three things in my house are alive! Wait for number three. One! My mug. He loves cookies. Two! My shoe. Always angry. And number three... My alarm clock! Nobody likes him. Until the party starts! It takes one photo. ThingPal. What will you bring to life? |

The app holds at most three pets in a room, so `three` counts to three.

## Two looks

The ads use the `pastel` look. The first films were `bright`, and each story still renders in both with the same words, voice, music, shots and timing.

| Look | Colours |
| --- | --- |
| `pastel`, the default | pale rays, pale rooms, plum captions with a white outline, a white phone |
| `bright` | strong rays and rooms, white captions with a dark outline, a dark phone |

The pastel rooms are recordings too, not recoloured pictures: the same app scenes with the room colours set lighter, which a user can do with the app’s own slider. The app picks how a quarrel goes at random, so that scene was recorded with the same quarrel chosen. The pets and the app’s buttons keep their colours in both looks.

## Rebuild privately

1. Use the private input pack, `ThingPal-inputs.zip`, and unpack it outside the checkout. The pack is not archived for the long term. Without it, prepare the inputs in this table again; new recordings will not give identical pictures.

   | Files | Content |
   | --- | --- |
   | `app/<recording>/` | screen recordings of the app, frame by frame, and `times.json` with the second of every frame |
   | `app/empty-*.png` | the three rooms without a pet |
   | `app-pastel/` | the room recordings and empty rooms again, in pastel colours |
   | `pets/<name>/` | each pet recorded alone on one flat colour, in the same form |
   | `voice/` | spoken lines, 24 kHz mono, and `words.json` with the start of every word |
   | `mug.png`, `logo.png` | the real mug on a table and the app’s logo |
   | `fonts/` | Baloo 2 (SIL Open Font License 1.1) |

   | Object | Pexels video |
   | --- | --- |
   | mug | [31994496](https://www.pexels.com/video/31994496/) |
   | clog | [8798422](https://www.pexels.com/video/8798422/) |
   | mango | [34621060](https://www.pexels.com/video/34621060/) |
   | alarm clock | [8322052](https://www.pexels.com/video/8322052/); a small brand name on its face is painted over |

   The [Pexels license](https://www.pexels.com/license/) allows free use and editing, advertising included, without credit. It does not allow unaltered copies to be sold, or people or brands in the footage to appear to endorse a product.

   A local text-to-speech model speaks the lines in an invented voice, not a copy of a real person’s.
2. Use Python 3 with NumPy, SciPy, OpenCV (`opencv-python-headless`), Pillow and SoundFile, and FFmpeg with libx264 and AAC. From the repository root, name the story, and give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/thingpal/render.py fight "$INPUTS" "$OUTPUT/ThingPal-Shoe-versus-mango.mp4"
   ```

   Add `--look bright` for the first, brighter look.

3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same story, inputs and export. The check is the same for both looks. It also needs `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py thingpal "$INPUTS" "$OUTPUT/ThingPal-Shoe-versus-mango.mp4" --story fight
   ```

4. Play the export with sound. A dark ring marks every tap. It must sit on the button, and the app must answer as it goes: the camera takes its photo on the press, not before.

## How it is made

- `stories.py` holds each story as data: lines, captions, shots, taps and sounds. Its times are cues such as a word, so a shot moves with the voice.
- `timeline.py` turns the cues into seconds from the recorded voice.
- `film.py` draws one frame, with `stage.py` for the phone, the taps, the pets and the real mug, and `picture.py` for rays, words, badges and confetti.
- `looks.py` holds the colours of the two looks.
- `score.py` synthesizes the music and every effect and mixes in the voice. Bars are counted back from the ending, so the last word lands on a downbeat and the music is never cut short.

In `fight` the music holds back for three heartbeats before “Ready?”, and a drum roll fills the wait for the winner. The heartbeats, the hit and this roll are mixed on their own track, so they stand out without turning the music down.

Every pet repeats the happy or angry part of its recording, because its face goes blank after that part.

## Before a film runs as an ad

- The screens come from the web app. Record them again from the phone app.
- **Try ThingPal** is drawn. The ad needs a working link.
- Pets that leap out of the phone, stare on a split screen or crash together, the spotlight, and the real mug that wakes up are film effects. The app does not do this.
- The names, personalities and room colours were chosen in the app, and the fight, hug and party were started there for the recording. In use they come at the app’s own moments.
- The films name no store and no price.

Nothing in the films uses another ad’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
