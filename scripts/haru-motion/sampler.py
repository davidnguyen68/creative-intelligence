"""FastWan's own sampling: each step predicts the clean video and noises it again.

The distilled model was trained for this. mlx-video has no such sampler, and with
its four-step Euler one a raised-paws drawing came out with another face and
backdrop from the second frame on.
"""

import mlx.core as mx

# FastVideo's dmd_denoising_steps for this model. A step's noise level is its timestep over 1000.
TIMESTEPS = (1000, 757, 522)


class FastWanScheduler:
    """Takes the place of mlx-video's Euler scheduler, whose caller re-pins the first frame."""

    def __init__(self, num_train_timesteps=1000):
        self.timesteps = mx.array(TIMESTEPS, dtype=mx.float32)
        self._index = 0

    def set_timesteps(self, num_steps, shift=1.0):
        self._index = 0

    def step(self, model_output, timestep, sample):
        clean = sample - TIMESTEPS[self._index] / 1000 * model_output
        self._index += 1
        if self._index == len(TIMESTEPS):
            return clean
        level = TIMESTEPS[self._index] / 1000
        return (1 - level) * clean + level * mx.random.normal(sample.shape)
