# Hearing a reference video

An agent that cannot take in sound uses this before planning an ad from a reference or rival video. It runs on an Apple Silicon Mac, reads a local video and writes what is on the soundtrack: speech, music and sound effects. It is a tool for this repository, not part of either research skill.

Nothing is uploaded. `setup` is the only step that uses the network. No person listens, so the report says how far each part can be trusted.

```mermaid
flowchart LR
    V[Local video] --> S[Measurements: loudness, tempo, jumps, silence]
    V --> W[Speech with times]
    V --> L[Sound labels every 2 seconds]
    V --> E[Effects track: music and speech taken out] --> F[Labels and jumps]
    V --> D[Audio model's description and answers]
    S & W & L & F & D --> R[listen.md and listen.json]
```

## Use

It needs FFmpeg and [uv](https://docs.astral.sh/uv/), which installs the pinned Python packages on the first run. From the repository root:

```sh
uv run scripts/listen/listen.py setup
uv run scripts/listen/listen.py report "$VIDEO" --out "$OUTPUT"
uv run scripts/listen/listen.py ask "$VIDEO" "What makes the sound here?" --from 5 --to 8
```

1. `setup` downloads about 8 GB of models once, into the Hugging Face cache (`HF_HUB_CACHE`). Ask the person before the first download.
2. `report` writes `listen.md` to read and `listen.json` to search. Keep the output folder and the video outside Git. Add `--language hi`, for example, when the spoken language is known.
3. `ask` puts one question about up to 30 seconds to the audio model.

Read the whole report before drafting. Check any detail the ad plan depends on, such as which sound lands on a hit, with `ask`.

## What each part uses

| Part | Model or method | Why |
| --- | --- | --- |
| Measurements | Loudness as in the [film check](../../README.md#check-each-appbiz-film-before-the-story-card), and level readings every 10 ms | Exact times of hits and silences, and a tempo estimate. |
| Speech | [Whisper large-v3-turbo](https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo) (MIT) | Words with times, in many languages. A line the sound labels hear no voice for is marked unsure. |
| Sound labels | [Audio Spectrogram Transformer](https://huggingface.co/MIT/ast-finetuned-audioset-10-10-0.4593) (BSD-3-Clause) | Names kinds of sound on a timeline. |
| Effects track | [CDX23 cinematic separation](https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing) (MIT code and release) | Brings out short effects that music hides. |
| Description and questions | [MOSS-Audio 8B, 4-bit](https://huggingface.co/jmcgomes/MOSS-Audio-8B-Thinking-MLX-4bit) (Apache-2.0, a community conversion of [OpenMOSS's model](https://huggingface.co/OpenMOSS-Team/MOSS-Audio-8B-Thinking)) | Instruments, mood, changes and what a sound seems to be. |

Every download is pinned to one revision or digest.

## Memory

The audio model holds close to 7 GB. Each model runs in its own process, one after another, and only one run at a time uses them. The audio model loads only when 8 GB is available and waits up to 10 minutes for that. The report is saved before it loads, so if memory stays short the other four parts are kept and the report says why the description is missing. On a busy 16 GB computer, `report --no-describe` does not try it. `ask` always needs it. A report on a 25-second video takes a few minutes.

## Limits

- A test mix of a music track, a spoken line, a cat's meow, a cork pop, an extinguisher spray and a splash was reported with the music, meow, line, spray and water in the right places. The cork came out as a “ding”.
- The audio model can misname or miss a short effect under music, and its times can be a second or two off. The sound labels are exact only to 2 seconds.
- On finished ads with layered sound, its description was often one general line about the music. For the moments that matter, use `ask`, the effects track and the measured jumps in level.
- Speech-to-text once wrote “Thank you.” over music with no voice in it.
- The effects track can keep some music, and its labels are guesses about a processed sound.
- A report is not a person listening. The [normal listening step](../../README.md#check-each-appbiz-film-before-the-story-card) for our own films is unchanged.
- The separated sound and anything heard in a rival's video are for study. Do not put them in our ads.
