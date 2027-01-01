"""Where the installed model lives. It is about 15 GB, so never inside the repository."""

import os
from pathlib import Path
import shutil
import sys


def model_home(environ=os.environ):
    if environ.get('VIDEO_MODELS_HOME'):
        return Path(environ['VIDEO_MODELS_HOME']).expanduser()
    # A computer that moved its Hugging Face cache to a big disk wants this there too.
    if environ.get('HF_HUB_CACHE'):
        return Path(environ['HF_HUB_CACHE']).expanduser().parent / 'video-models'
    return Path.home() / '.cache' / 'video-models'


MODEL = 'wan2.2-ti2v-5b-fastwan-q8'
# Setup puts this file inside each folder it makes, and writes into or removes no other.
MARK = 'HARU_MOTION'
# The download, the conversion and the Python environment together, at their largest.
NEEDED_GB = 45


def in_the_way(home):
    """The first folder under one of setup's names that setup did not make, or None."""
    for folder in (home / 'venv', home / f'{MODEL}.building'):
        if folder.is_symlink() or folder.exists() and not folder.is_dir():
            return folder
        # An empty folder holds nothing to lose.
        if folder.exists() and any(folder.iterdir()) and not (folder / MARK).exists():
            return folder
    # Setup moves a model to its name only once READY is in it.
    model = home / MODEL
    if model.exists() and not (model / 'READY').exists():
        return model
    return None


def refusal(home, free=None):
    """Why setup must not start here, or None. free is in GB, read from the disk by default."""
    found = in_the_way(home)
    if found:
        return (f'{found} was not made by this setup and is left alone. Move it, or set VIDEO_MODELS_HOME '
                'to another folder.')
    if (home / MODEL / 'READY').exists():
        return None
    if free is None:
        free = shutil.disk_usage(next(folder for folder in (home, *home.parents) if folder.exists())).free / 1e9
    # What an interrupted setup already holds is not needed a second time.
    held = sum(file.stat().st_size for name in ('venv', f'{MODEL}.building')
               for file in (home / name).rglob('*') if file.is_file() and not file.is_symlink()) / 1e9
    if free + held < NEEDED_GB:
        return f'{free:.0f} GB free at {home}; setup needs {NEEDED_GB} GB.'
    return None


if __name__ == '__main__':
    reason = refusal(model_home())
    if reason:
        print(reason, file=sys.stderr)
        sys.exit(2)
    print(model_home())
