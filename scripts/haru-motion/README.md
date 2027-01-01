# Haru motion

Animate one approved Haru Cats drawing with a video model that runs on your own Mac, and lay the result over a game screen for an ad preview. Nothing is uploaded and nothing costs money. It is separate from both research workflows and the skill package.

**The model only supplies the movement.** Every character pixel in a clip comes from your original drawing, bent to follow the way the model moved. The face, outline and colours stay yours, so a blink or a new mouth shape never appears. Use it for previews, and watch every clip.

## Set up once

You need an Apple silicon Mac with 16 GB of memory, [uv](https://docs.astral.sh/uv/), FFmpeg and 45 GB of free disk space.

```sh
scripts/haru-motion/setup.sh
```

It downloads about 18 GB, converts the model to fit the memory and removes the downloads. The installed model takes 15.5 GB and its Python environment 1.6 GB. They go in `video-models` beside your Hugging Face cache (`HF_HUB_CACHE`), or else in `~/.cache/video-models`. Set `VIDEO_MODELS_HOME` to choose another place, and use the same value every time. Before downloading anything, setup stops if there is too little space or if that place already has a folder of the same name that it did not make. To remove the model, delete `venv` and `wan2.2-ti2v-5b-fastwan-q8` there, and `wan2.2-ti2v-5b-fastwan-q8.building` if a setup was interrupted.

## Animate a drawing

```sh
python3 -B scripts/haru-motion/animate.py DRAWING.png "The cat bounces happily up and down." OUT_DIR \
  --over SCREEN.png --at 308,900,420
```

- `DRAWING.png` is the original character drawing with a transparent background.
- `OUT_DIR` is a new folder. Keep it outside the repository: drawings, screens and clips stay private.
- `--over` and `--at X,Y,HEIGHT` place the drawing's top left corner and height on a game screen, in the screen's pixels. Without them the preview has a grey background and the drawing keeps its own size.
- A clip is one second: 25 frames at 24 frames a second.
- `--seed` gives another take of the same movement.
- `--recut` makes the clip again from frames already made, for example at another place on the screen. It needs the same drawing and `--size`.

Each clip goes in its own numbered folder, `OUT_DIR/cut-1`, `cut-2` and so on, so an earlier preview is never replaced. It holds `preview.mp4`, the character alone as transparent PNGs in `layers/`, `contact.png` (the drawing beside eight frames) and `fidelity.json`.

Exit code 0 means no automatic flags, 1 means look at the listed frames and 2 means no clip was made, with the reason printed.

## What to expect

On an Apple M1 with 16 GB, a clip took about 4 minutes and held at most 8.3 GB of memory.

- Clips are not longer than one second. In every two-second try, even of a calm movement, the model swapped the backdrop after a few frames, so its movement could not be followed.
- A calm request, such as a blink or a swaying tail, gives very little movement: the model barely moves, and its blink is not part of the drawing.
- A lively request, such as a bounce, gives a squash-and-stretch bounce. The drawing changes proportion at the top of the jump, and that is flagged.
- The drawing cannot show anything it does not contain. Where the model grew arms or turned the character, the drawing only bends.
- The automatic flags report a drawing stretched out of size or proportion, movement the drawing could not follow, a character leaving the model's frame and one cut off by the screen edge. They do not judge how a clip looks.
- A run stops itself above 9 GB, so a busy Mac does not run out of memory. `VIDEO_MEMORY_LIMIT_GB` changes the limit.
- Only a 512 pixel model frame has been tried. `--size` changes it.

## How it keeps the art and stays private

- The model only sees the character on a flat backdrop, never a game screen.
- Its pictures are never shown. The drawing is resized once from the original file, bent by the movement and laid over the screen. Frames without movement are the drawing exactly.
- The screen is not changed outside the character before the MP4 is made. MP4 compression then alters every pixel slightly, and a screen with an odd width or height gets one repeated edge row or column.
- The whole command runs in a macOS sandbox that refuses every network connection, from before the drawing is opened. Only setup downloads anything, without using a saved sign-in.
- The folders and files a run makes are readable by you alone.

## Model and code

- [Wan 2.2 TI2V-5B](https://huggingface.co/Wan-AI/Wan2.2-TI2V-5B) with [FastVideo's FastWan distillation](https://huggingface.co/FastVideo/FastWan2.2-TI2V-5B-FullAttn-Diffusers), both Apache 2.0, from [Kijai's single-file copies](https://huggingface.co/Kijai/WanVideo_comfy).
- [mlx-video](https://github.com/Blaizzy/mlx-video) (MIT) runs it on Apple silicon. `decode.py` and `sampler.py` replace two of its steps, to fit 16 GB and to sample the way the distilled model was trained. `motion.py` follows the model's movement with OpenCV.
- Versions are pinned in `requirements.txt` and `build_model.py`.
