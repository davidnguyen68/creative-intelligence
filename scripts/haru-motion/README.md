# Haru motion

Animate one approved Haru Cats drawing with a video model that runs on your own Mac, and lay the result over a game screen for an ad preview. Nothing is uploaded and nothing costs money. It is separate from both research workflows and the skill package.

**Use it for previews, and look at every clip.** The first frame is the drawing itself and the game screen is never changed, but the model redraws the character in every later frame. Small details of the face drift.

## Set up once

You need an Apple silicon Mac with 16 GB of memory, [uv](https://docs.astral.sh/uv/), FFmpeg and 45 GB of free disk space.

```sh
scripts/haru-motion/setup.sh
```

It downloads about 18 GB, converts the model to fit the memory and removes the downloads. The installed model takes 15.5 GB and its Python environment 1.6 GB. They go in `video-models` beside your Hugging Face cache (`HF_HUB_CACHE`), or else in `~/.cache/video-models`. Set `VIDEO_MODELS_HOME` to choose another place, and use the same value every time. To remove the model, delete that folder.

## Animate a drawing

```sh
python3 -B scripts/haru-motion/animate.py DRAWING.png "The cat blinks and its tail sways." OUT_DIR \
  --over SCREEN.png --at 308,900,420
```

- `DRAWING.png` is the original character drawing with a transparent background.
- `OUT_DIR` is a new folder. Keep it outside the repository: drawings, screens and clips stay private.
- `--over` and `--at X,Y,HEIGHT` place the drawing's top left corner and height on a game screen, in the screen's pixels. Without them the preview has a grey background.
- A clip is one second: 25 frames at 24 frames a second.
- `--seed` gives another take of the same movement.
- `--recut` redoes the cut-out and preview from frames already made.

The folder then holds `preview.mp4`, the character alone as transparent PNGs in `layers/`, `contact.png` (the drawing beside eight frames) and `fidelity.json`.

Exit code 0 means no automatic flags, 1 means look at the listed frames and 2 means no clip was made.

## What to expect

On an Apple M1 with 16 GB, a clip took about 4 minutes and held at most 8.3 GB of memory.

- Clips are not longer than one second. In every two-second try, even of a calm movement, the model swapped the backdrop after a few frames, so the character could not be cut out.
- Ask for small movements: a blink, a swaying tail, a bob. Asked to bounce, a sitting cat stood up and grew arms.
- The mouth and nose can come out redrawn, colours can shift, and a drawing with detailed eyes can get different eyes.
- The automatic flags catch new colours, a large change of size or pose and a character leaving the frame. They do not check faces or paws.
- The run stops itself above 9 GB, so a busy Mac does not run out of memory. `VIDEO_MEMORY_LIMIT_GB` changes the limit.
- Only a 512 pixel frame has been tried. `--size` changes it.

## How it keeps the art and stays private

- The model only sees the character on a flat backdrop, never a game screen. The backdrop is cut away and the character is laid over the untouched screen.
- Colours are matched to the drawing using the first frame.
- Generation runs in a macOS sandbox that refuses every network connection. Only setup downloads anything.

## Model and code

- [Wan 2.2 TI2V-5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B) with [FastVideo's FastWan distillation](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers), both Apache 2.0, from [Kijai's single-file copies](https://huggingface.co/Kijai/WanVideo_comfy).
- [mlx-video](https://github.com/Blaizzy/mlx-video) (MIT) runs it on Apple silicon. `decode.py` and `sampler.py` replace two of its steps, to fit 16 GB and to sample the way the distilled model was trained.
- Versions are pinned in `requirements.txt` and `build_model.py`.
