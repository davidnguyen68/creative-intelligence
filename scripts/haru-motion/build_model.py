"""Download the open weights and convert them to fit a 16 GB Mac.

Wan 2.2 TI2V-5B with FastVideo's FastWan distillation merged in (both Apache 2.0),
so a clip takes a few steps without a second guidance pass. Run through setup.sh.
"""

import json
from pathlib import Path
import shutil
import subprocess
import sys

import mlx.core as mx
import mlx.nn as nn
from mlx.utils import tree_flatten
import torch
from huggingface_hub import hf_hub_download
from mlx_video.models.wan_2 import convert
from mlx_video.models.wan_2.config import WanModelConfig
from mlx_video.models.wan_2.vae22 import sanitize_wan22_vae_weights
from mlx_video.models.wan_2.wan_2 import WanModel
from safetensors import safe_open

from home import BUILD_MARK, MODEL, in_the_way, model_home
import memory

# Kijai's single-file copies: a third of the download of the original checkpoints.
WEIGHTS = ('Kijai/WanVideo_comfy', '8260d429d19fd7a72304cad059160b95d843913f')
TRANSFORMER = 'FastWan/Wan2_2-TI2V-5B-FastWanFullAttn_bf16.safetensors'
TEXT_ENCODER = 'umt5-xxl-enc-fp8_e4m3fn.safetensors'
VAE = 'Wan2_2_VAE_bf16.safetensors'
TOKENIZER = ('Wan-AI/Wan2.2-TI2V-5B', '921dbaf3f1674a56f47e83fb80a34bac8a8f203e')
TOKENIZER_FILES = ('special_tokens_map.json', 'spiece.model', 'tokenizer.json', 'tokenizer_config.json')
QUANT = {'bits': 8, 'group_size': 64}


def to_mlx(tensor):
    """A 16-bit tensor keeps its size; widening the word table alone would take 4 GB."""
    if tensor.dtype == torch.bfloat16:
        return mx.array(tensor.view(torch.int16).numpy()).view(mx.bfloat16)
    return mx.array(tensor.float().numpy())


def build_transformer(source, building, config):
    """Quantize one tensor at a time: the whole 10 GB model never sits in memory."""
    weights = convert.sanitize_wan_transformer_weights(mx.load(source))
    linear = nn.Linear(1, 1)
    packed = {}
    for name in list(weights):
        value = weights.pop(name)
        stem = name.removesuffix('weight')
        if name.endswith('.weight') and convert._quantize_predicate(stem.removesuffix('.'), linear):
            packed[name], packed[stem + 'scales'], packed[stem + 'biases'] = \
                mx.quantize(value, QUANT['group_size'], QUANT['bits'])
            mx.eval(packed[name], packed[stem + 'scales'], packed[stem + 'biases'])
        else:
            packed[name] = value
            mx.eval(packed[name])
        del value
    check_names(packed, config)
    save(building / 'model.safetensors', packed)


def check_names(packed, config):
    """The library loads these leniently: a misnamed weight would silently stay random."""
    model = WanModel(config)  # Unevaluated, so it costs no memory.
    nn.quantize(model, **QUANT, class_predicate=convert._quantize_predicate)
    wanted = {name for name, _ in tree_flatten(model.parameters())}
    missing, extra = wanted - set(packed), set(packed) - wanted
    if missing - {'freqs'} or extra - {'freqs'}:
        raise SystemExit(f'Converted names do not match the model. Missing {sorted(missing)[:5]}, '
                         f'unexpected {sorted(extra)[:5]}')


def build_text_encoder(source, building, _config):
    """Write the encoder in 8 bits, one tensor at a time.

    The published file is in a float format MLX cannot read, so PyTorch reads it.
    """
    packed = {}
    with safe_open(source, framework='pt') as weights:
        names = convert.sanitize_wan_t5_weights({key: key for key in weights.keys()})
        for name, key in names.items():
            value = to_mlx(weights.get_tensor(key))
            # Only the linear layers: the word table and the position tables stay 16-bit.
            if name.endswith('.weight') and value.ndim == 2 and 'embedding' not in name:
                stem = name.removesuffix('weight')
                packed[name], packed[stem + 'scales'], packed[stem + 'biases'] = \
                    mx.quantize(value, QUANT['group_size'], QUANT['bits'])
                mx.eval(packed[name], packed[stem + 'scales'], packed[stem + 'biases'])
            else:
                packed[name] = value.astype(mx.bfloat16)
                mx.eval(packed[name])
            del value
    save(building / 't5_encoder.safetensors', packed)


def build_vae(source, building, _config):
    # float32, because decoding in 16 bits loses colour precision; and one tensor at
    # a time, widened first, as the library's renaming goes through NumPy (no bfloat16).
    weights = mx.load(source)
    packed = {}
    for name in list(weights):
        for renamed, value in sanitize_wan22_vae_weights(
                {name: weights.pop(name).astype(mx.float32)}, include_encoder=True).items():
            mx.eval(value)
            packed[renamed] = value
    save(building / 'vae.safetensors', packed)


def save(path, weights):
    """A file under its final name is complete, so a rerun may skip its step."""
    partial = path.with_name('partial.safetensors')
    mx.save_safetensors(str(partial), weights)
    partial.replace(path)


STEPS = {'model': (build_transformer, TRANSFORMER), 't5_encoder': (build_text_encoder, TEXT_ENCODER),
         'vae': (build_vae, VAE)}


def run_step(name, source, building):
    mx.set_cache_limit(0)
    peak = memory.guard()
    STEPS[name][0](source, Path(building), WanModelConfig.wan22_ti2v_5b())
    print(f'  peak memory {peak():.1f} GB', flush=True)
    return 0


def main():
    home = model_home()
    target = home / MODEL
    if (target / 'READY').exists():
        print(f'Already installed: {target}')
        return 0
    found = in_the_way(home)
    if found:
        print(f'{found} was not made by this setup and is left alone.', file=sys.stderr)
        return 2
    # Everything this writes or removes before the model has its name is in this one folder.
    building = home / f'{MODEL}.building'
    downloads = building / 'downloads'
    free = shutil.disk_usage(home).free / 1e9
    held = sum(f.stat().st_size for f in building.rglob('*') if f.is_file()) / 1e9
    if free + held < 45:
        print(f'{free:.0f} GB free at {home}; the download and conversion need 45 GB.', file=sys.stderr)
        return 2
    building.mkdir(parents=True, exist_ok=True)
    (building / BUILD_MARK).touch()

    def fetch(repo, revision, name):
        print(f'Downloading {name}...', flush=True)
        # Public files: a sign-in saved on this computer is not sent with the request.
        return hf_hub_download(repo, name, revision=revision, local_dir=downloads, token=False)

    sources = {step: fetch(*WEIGHTS, name) for step, (_, name) in STEPS.items()}
    tokenizer = [fetch(*TOKENIZER, f'google/umt5-xxl/{name}') for name in TOKENIZER_FILES]

    (building / 'tokenizer').mkdir(parents=True, exist_ok=True)
    for path in tokenizer:
        shutil.copy(path, building / 'tokenizer')
    config = {**WanModelConfig.wan22_ti2v_5b().to_dict(), 'quantization': QUANT}
    (building / 'config.json').write_text(json.dumps(config, indent=2))
    for step, source in sources.items():
        if (building / f'{step}.safetensors').exists():
            continue
        print(f'Converting {step}...', flush=True)
        # Its own process, so one step's memory is gone before the next begins.
        done = subprocess.run([sys.executable, '-B', __file__, step, source, str(building)])
        if done.returncode:
            return done.returncode

    (building / 'READY').write_text(
        ''.join(f'{WEIGHTS[0]}@{WEIGHTS[1]} {name}\n' for name in (TRANSFORMER, TEXT_ENCODER, VAE)))
    shutil.rmtree(downloads)
    building.rename(target)
    size = sum(f.stat().st_size for f in target.rglob('*') if f.is_file()) / 1e9
    print(f'Installed {size:.1f} GB at {target}')
    return 0


if __name__ == '__main__':
    sys.exit(run_step(*sys.argv[1:]) if len(sys.argv) > 1 else main())
