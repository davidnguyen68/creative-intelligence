#!/bin/sh
# Build the upload from the same skill directory used by local clients.
set -eu
if [ "$#" -ne 1 ]; then echo 'Usage: scripts/package-creative-intel.sh /absolute/path/creative-intel.zip' >&2; exit 2; fi
case "$1" in /*) output=$1 ;; *) echo 'Use an absolute output path.' >&2; exit 2 ;; esac
if [ -e "$output" ]; then echo 'Output already exists.' >&2; exit 2; fi
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"
git ls-files -- skills/creative-intel/SKILL.md skills/creative-intel/references skills/creative-intel/bin skills/creative-intel/lib skills/creative-intel/package.json skills/creative-intel/package-lock.json | sed 's|^skills/||' | (cd skills && zip -q "$output" -@)
