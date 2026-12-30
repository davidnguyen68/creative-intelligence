# Norna films

The source for three private vertical films, not a research skill. Norna is a tarot app. Each story has a male and a female narrator, so it makes six films. All footage of people is free stock video, and no video model is used.

```mermaid
flowchart LR
    A1[After the rain: a deleted message] --> B[A finger taps Draw 3 cards]
    A2[Ask together: two friends, one phone] --> B2[The button is pressed]
    A3[Think of one person: three closed cards] --> C
    B --> C[Three cards turn, one per beat group]
    B2 --> C
    C --> D[What the cards meant to them]
    D --> E[The cards close again: Get Norna]
    F[Narrator, original music and effects] --> G[Private MP4]
    E --> G
    G --> QC[Check film and play with sound] --> Story[Story card]
```

## Words

| Story | Spoken and shown |
| --- | --- |
| `rain`, 23.5 seconds | You deleted the message. But you still think about them. So tonight, ask the cards. Your past. Your present. Your future. A big chapter is turning, toward hope renewed. Maybe it is time to let the light back in. Norna. What will your cards say? |
| `friends`, 21.5 seconds | There is one friend who knows everything about him. So sit down together, and ask the cards. Your past. Your present. And the one you both want to see. The Star! It means hope. And look who is smiling now. Norna. Who will you draw with? |
| `person`, 22.3 seconds | Think of one person. Don’t say the name. This card is your past. This one is right now. And this one, is where it may go. Did someone come to mind? These were our cards. Now, draw yours. Norna. Tarot, on your phone. |

“A big chapter is turning, toward hope renewed” is the app’s own reading for these three cards, so it shows on the app’s page and not as a caption. The films promise nothing about another person’s feelings or a certain future.

## Rebuild privately

1. Use the private input pack, `Norna-three-stories-inputs.zip`, which is kept with the private review copies. Unpack it outside the checkout.

   | Files | Content |
   | --- | --- |
   | `hand/`, `hand.npy` | the clip of a finger pressing a phone, and its screen’s four corners in every frame |
   | `close/`, `close.npy` | the same for a clip of a hand holding a phone |
   | `clips/` | frames of the woman in the rain, the two friends, the woman with a candle bowl and the smiling woman |
   | `app/` | the app’s waiting page, button press, card deal and reading, frame by frame; the three backs and faces, large; the wordmark |
   | `voice/male/`, `voice/female/` | 12 spoken lines each, 24 kHz mono, and `words.json` with the start and end of every word |
   | `fonts/` | Cormorant Garamond and Manrope (SIL Open Font License 1.1) |

   The clips are Pexels videos [39362160](https://www.pexels.com/video/39362160/) (rain), [8811006](https://www.pexels.com/video/8811006/) (friends), [8811009](https://www.pexels.com/video/8811009/) (candle bowl), [13929582](https://www.pexels.com/video/13929582/) (smile), [6279147](https://www.pexels.com/video/6279147/) (finger) and [6279146](https://www.pexels.com/video/6279146/) (held phone). The [Pexels license](https://www.pexels.com/license/) allows free use and editing, advertising included, without credit. It does not allow unaltered copies to be sold, or people or brands in the footage to appear to endorse a product.

   A local text-to-speech model speaks the lines in two invented voices, not copies of real people’s.
2. Use Python 3 with NumPy, SciPy, OpenCV (`opencv-python-headless`), Pillow and SoundFile, and FFmpeg with libx264 and AAC. The production versions were Python 3.12, NumPy 2.5, SciPy 1.18, OpenCV 5.1, Pillow 13.0, SoundFile 0.14 and FFmpeg 8.1. From the repository root, name the story and the voice, and give the input directory and a new output file, both private:

   ```sh
   python3 -B scripts/norna/render.py rain female "$INPUTS" "$OUTPUT/Norna-After-the-rain-female.mp4"
   ```

   The stories are `rain`, `friends` and `person`; the voices are `male` and `female`. Each film needs about 3 GB of free disk space while it runs.
3. **Before the story card**, run the [shared film check](../../README.md#check-each-appbiz-film-before-the-story-card) with the same `--story`, `--voice`, inputs and export. Use the render tools plus Pillow and `ffprobe`. Review the reported times and sound levels; fix confirmed faults and verify the corrected export.

   ```sh
   python3 -B scripts/check_film.py norna "$INPUTS" "$OUTPUT/Norna-After-the-rain-female.mp4" --story rain --voice female
   ```

4. Play the export with sound. The fingertip must be on **Draw 3 cards** at 5.3 seconds in `rain` and at 16.7 in `person`. In `friends` a ring marks the press at 5.3, because no finger is in that view. No light line may show between the app and the phone’s black frame.

## How it is made

- `stories.py` sets the shots, camera moves, cuts and card turns of each story.
- `phone.py` puts the app into the two filmed phones. The clips show a white screen, and its light would glow around Norna’s dark page, so everything between the page and the phone’s frame is painted black, except the finger.
- `cards.py` redraws the app’s card turn from the app’s own pictures, because a browser’s recording of it is too coarse for close-ups.
- `ending.py` closes the three cards again and adds one new thing at a time.
- `script.py` holds the words, when each is said, and the captions, which appear word by word with the voice.
- `score.py` synthesizes the music and effects without recordings or samples, and mixes in the narrator.

The music runs at 90 beats a minute, so one beat is 20 film frames. Cuts, taps and card turns are on beats: change picture and music together. Every stock frame is shown at most once in a row, never slowed; 24 and 25 frame clips therefore play slightly faster.

## Before a film runs as an ad

- The screens come from the web app. Record them again from the Android app.
- The card draw was chosen; a user’s own cards are random.
- The app shows Past, Present and Future twice on the empty places; the films show them once.
- The app empties its page for a moment after **Draw 3 cards** is pressed; the films fade across that gap.
- The clock, battery, navigation buttons, camera hole and chat message are drawn.
- The films name no store and no price.

Nothing in the films uses another ad’s footage, sound, name or claims. The source does not include or grant rights to the private inputs. Keep inputs and output out of Git. A private review copy is not a release or permission to run ads.
