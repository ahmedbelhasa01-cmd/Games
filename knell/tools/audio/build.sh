#!/bin/bash
# Everything from the recordings to public/audio. Needs python with numpy, scipy, soundfile (PY) and ffmpeg with libopus. The voice takes are kept in raw/,
# so VOICEVOX is only asked for lines whose text or style changed. About ten minutes on four cores.
set -e; cd "$(dirname "$0")"; PY="${PY:-python3}"
nice -n 10 "$PY" build.py sfx; "$PY" build.py pack; for s in space voice music; do nice -n 10 "$PY" build.py $s; done; "$PY" check.py
