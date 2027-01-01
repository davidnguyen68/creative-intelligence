"""One image-to-video generation, frames out as PNGs. animate.py runs this offline."""

import argparse
from pathlib import Path

import mlx.core as mx
import mlx.nn as nn
from mlx.utils import tree_map
from PIL import Image
from transformers import AutoTokenizer
from mlx_video.models.wan_2 import generate, scheduler
from mlx_video.models.wan_2.text_encoder import T5Encoder

import decode
import memory
import sampler


def load_text_encoder(path, config):
    """Load the 8-bit encoder build_model.py wrote; the library's own widens it to 23 GB."""
    encoder = T5Encoder(vocab_size=config.t5_vocab_size, dim=config.t5_dim, dim_attn=config.t5_dim_attn,
                        dim_ffn=config.t5_dim_ffn, num_heads=config.t5_num_heads,
                        num_layers=config.t5_num_layers, num_buckets=config.t5_num_buckets, shared_pos=False)
    nn.quantize(encoder, group_size=64, bits=8, class_predicate=lambda _, module: isinstance(module, nn.Linear))
    encoder.load_weights(list(mx.load(str(path)).items()))
    mx.eval(encoder.parameters())
    evaluate_each(type(encoder.blocks[0]))
    return encoder


def evaluate_each(block):
    """Work out each layer before the next. As one lazy graph they hold 0.9 GB more."""
    call = block.__call__

    def evaluated(*args, **kwargs):
        out = call(*args, **kwargs)
        mx.eval(out)
        return out

    block.__call__ = evaluated


def free_before_decoding(library):
    """Drop the video model's weights before the decoder loads.

    The library still holds the model while it decodes, and both together do not
    fit under the limit on a 16 GB Mac.
    """
    models = []
    load_model, load_decoder = library.load_wan_model, library.load_vae_decoder

    def remember(*args, **kwargs):
        models.append(load_model(*args, **kwargs))
        return models[-1]

    def decoder(*args, **kwargs):
        for model in models:
            model.update(tree_map(lambda _: mx.array(0), model.parameters()))
        mx.clear_cache()
        return load_decoder(*args, **kwargs)

    library.load_wan_model, library.load_vae_decoder = remember, decoder


def main():
    parser = argparse.ArgumentParser()
    for name in ('model', 'image', 'prompt', 'frames-dir'):
        parser.add_argument(f'--{name}', required=True)
    for name in ('width', 'height', 'frames', 'seed'):
        parser.add_argument(f'--{name}', type=int, required=True)
    args = parser.parse_args()
    model, out = Path(args.model), Path(args.frames_dir)
    peak = memory.guard()

    load_tokenizer = AutoTokenizer.from_pretrained
    AutoTokenizer.from_pretrained = lambda _name: load_tokenizer(str(model / 'tokenizer'), local_files_only=True)
    generate.load_t5_encoder = load_text_encoder
    free_before_decoding(generate)
    decode.install()
    scheduler.FlowMatchEulerScheduler = sampler.FastWanScheduler

    def save_frames(frames, _path, fps):
        for index, frame in enumerate(frames):
            Image.fromarray(frame).save(out / f'{index:04d}.png')

    generate.save_video = save_frames
    mx.set_cache_limit(1 << 28)
    generate.generate_video(model_dir=str(model), prompt=args.prompt, image=args.image, width=args.width,
                            height=args.height, num_frames=args.frames, steps=len(sampler.TIMESTEPS), guide_scale=1.0,
                            seed=args.seed, scheduler='euler', tiling='spatial',
                            no_compile=True)  # A compiled model would keep its weights alive.
    print(f'Peak memory: {peak():.1f} GB of the {memory.limit_gb():.1f} GB limit')


if __name__ == '__main__':
    main()
