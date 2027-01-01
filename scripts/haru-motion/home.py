"""Where the installed model lives. It is about 15 GB, so never inside the repository."""

import os
from pathlib import Path
import sys


def model_home(environ=os.environ):
    if environ.get('VIDEO_MODELS_HOME'):
        return Path(environ['VIDEO_MODELS_HOME']).expanduser()
    # A computer that moved its Hugging Face cache to a big disk wants this there too.
    if environ.get('HF_HUB_CACHE'):
        return Path(environ['HF_HUB_CACHE']).expanduser().parent / 'video-models'
    return Path.home() / '.cache' / 'video-models'


MODEL = 'wan2.2-ti2v-5b-fastwan-q8'
# Setup leaves these so that it never writes into or removes a folder it did not make:
# the first beside the Python environment, the second inside the model being built.
VENV_MARK = 'venv.haru-motion'
BUILD_MARK = 'HARU_MOTION'


def in_the_way(home):
    """The first folder under one of setup's names that setup did not make, or None."""
    venv, model, building = home / 'venv', home / MODEL, home / f'{MODEL}.building'
    if venv.exists() and not (home / VENV_MARK).exists():
        return venv
    # Setup moves a model to its name only once READY is in it.
    if model.exists() and not (model / 'READY').exists():
        return model
    if building.exists() and any(building.iterdir()) and not (building / BUILD_MARK).exists():
        return building
    return None


if __name__ == '__main__':
    found = in_the_way(model_home())
    if found:
        print(f'{found} was not made by this setup and is left alone. Move it, or set VIDEO_MODELS_HOME '
              'to another folder.', file=sys.stderr)
        sys.exit(2)
    print(model_home())
