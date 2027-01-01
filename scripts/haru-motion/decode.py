"""Decode the video one latent frame at a time, as Wan's own decoder does.

mlx-video decodes all frames at once, which does not fit a 16 GB Mac. Here each
temporal convolution keeps its last two input frames instead, which gives the
same pictures without ever holding the whole clip. A whole frame still does not
fit, so the library's own overlapping tiles split the picture, not the time.
"""

import mlx.core as mx
import mlx.nn as nn
from mlx_video.models.ltx_2.video_vae.tiling import SpatialTilingConfig, TilingConfig
from mlx_video.models.wan_2 import vae22

TILES = TilingConfig(spatial_config=SpatialTilingConfig(tile_size_in_pixels=256, tile_overlap_in_pixels=64),
                     temporal_config=None)


def _causal(conv, x, past):
    before = past.get(id(conv))
    seen = x if before is None else mx.concatenate([before, x], axis=1)
    past[id(conv)] = seen[:, -vae22.CACHE_T:] + 0  # A plain slice would keep every frame alive.
    mx.eval(past[id(conv)])  # Left lazy, it holds this layer's whole input until the frame is done.
    return conv(x, cache_x=before)


def _residual(block, x, past):
    layers = block.residual
    y = _causal(layers.layer_2, nn.silu(layers.layer_0(x)), past)
    mx.eval(y)
    y = _causal(layers.layer_6, nn.silu(layers.layer_3(y)), past)
    return y + (x if block.shortcut is None else block.shortcut(x))


def _upsample(block, x, past):
    batch, frames, height, width, channels = x.shape
    # The first latent frame stands for one picture, every later one for more, so
    # the first is not doubled in time and does not enter the time convolution.
    if block.mode == 'upsample3d':
        if id(block) in past:
            pairs = _causal(block.time_conv, x, past).reshape(batch, frames, height, width, 2, channels)
            frames *= 2
            x = pairs.transpose(0, 1, 4, 2, 3, 5).reshape(batch, frames, height, width, channels)
            mx.eval(x)
        past[id(block)] = True
    flat = block._conv2d(block._upsample2x(x.reshape(batch * frames, height, width, channels)))
    return flat.reshape(batch, frames, height * 2, width * 2, -1)


def _one(decoder, x, past, first):
    x = _causal(decoder.conv1, x, past)
    for layer in decoder.middle:
        x = _residual(layer, x, past) if isinstance(layer, vae22.ResidualBlock) else layer(x)
    mx.eval(x)
    for stage in decoder.upsamples:
        y = x
        for block in stage.upsamples:
            y = _upsample(block, y, past) if isinstance(block, vae22.Resample) else _residual(block, y, past)
            mx.eval(y)
        x = y if stage.avg_shortcut is None else y + stage.avg_shortcut(x, first)
        mx.eval(x)
    return _causal(decoder.head.layer_2, nn.silu(decoder.head.layer_0(x)), past)


def frame_by_frame(decoder, x, first_chunk=True):
    """Stands in for Decoder3d.__call__ on a clip that starts at its first frame."""
    past, frames = {}, []
    for index in range(x.shape[1]):
        frames.append(_one(decoder, x[:, index:index + 1], past, first=index == 0))
        mx.eval(frames[-1])
        mx.clear_cache()
    return mx.concatenate(frames, axis=1)


def install():
    """Take effect for a generation run with tiling='spatial'."""
    TilingConfig.spatial_only = classmethod(lambda cls: TILES)
    vae22.Decoder3d.__call__ = frame_by_frame
