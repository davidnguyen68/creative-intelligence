#!/bin/sh
# Install the local video model. This is the only step that uses the network:
# it downloads code and open weights, and sends nothing of ours.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
# Says why not before anything is downloaded: a folder in the way, or too little disk space.
home=$(python3 -I "$here/home.py")
command -v uv >/dev/null || { echo "Install uv first: https://docs.astral.sh/uv/" >&2; exit 2; }
mkdir -p "$home/venv"
# Marked first, so an interrupted setup still knows the environment is its own.
touch "$home/venv/HARU_MOTION"
[ -x "$home/venv/bin/python" ] || uv venv --allow-existing --python 3.12 "$home/venv"
VIRTUAL_ENV="$home/venv" uv pip install -r "$here/requirements.txt"
# The hub's default chunked transfer measured ten times slower than a plain download.
HF_HUB_DISABLE_XET=1 HF_HUB_DISABLE_TELEMETRY=1 exec "$home/venv/bin/python" -B "$here/build_model.py"
