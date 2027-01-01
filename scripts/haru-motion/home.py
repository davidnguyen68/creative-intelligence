"""Where the installed model lives. It is about 15 GB, so never inside the repository."""

import os
from pathlib import Path


def model_home(environ=os.environ):
    if environ.get('VIDEO_MODELS_HOME'):
        return Path(environ['VIDEO_MODELS_HOME']).expanduser()
    # A computer that moved its Hugging Face cache to a big disk wants this there too.
    if environ.get('HF_HUB_CACHE'):
        return Path(environ['HF_HUB_CACHE']).expanduser().parent / 'video-models'
    return Path.home() / '.cache' / 'video-models'


MODEL = 'wan2.2-ti2v-5b-fastwan-q8'

if __name__ == '__main__':
    print(model_home())
