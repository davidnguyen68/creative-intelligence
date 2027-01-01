"""The local listening models. Heavy imports stay inside the functions: the tests run without them."""

from array import array
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures.process import BrokenProcessPool
import contextlib
import fcntl
import hashlib
import multiprocessing
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
import wave

import measure
from measure import RATE

# GB that must be available before loading the audio model, which holds close to 7.
LISTENER_NEEDS = 8.0

# Pinned so that a report can be repeated, and so that a changed upload is never run unread.
# role: (Hugging Face repository, revision, files, what it is)
MODELS = {
    'listener': ('jmcgomes/MOSS-Audio-8B-Thinking-MLX-4bit', '12bd8b0bddf0ceeb59dc7667d0f3a6f405ea56c4',
                 None, 'MOSS-Audio 8B, 4-bit (Apache-2.0, 5.9 GB)'),
    'speech': ('mobiuslabsgmbh/faster-whisper-large-v3-turbo', '0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf',
               None, 'Whisper large-v3-turbo (MIT, 1.6 GB)'),
    'tags': ('MIT/ast-finetuned-audioset-10-10-0.4593', 'f826b80d28226b62986cc218e5cec390b1096902',
             ['*.json', 'model.safetensors'], 'AudioSet sound classifier (BSD-3-Clause, 0.35 GB)'),
}

# Splits a soundtrack into music, effects and speech. A PyTorch pickle, so it is checked against this
# digest and loaded with only the two classes it names allowed.
SPLITTER = ('https://github.com/ZFTurbo/MVSEP-CDX23-Cinematic-Sound-Demixing/releases/download/'
            'v.1.0.0/97d170e1-a778de4a.th')
SPLITTER_SHA256 = 'a778de4a72b90482a578bfb6ea6bf41462785d9136c11802c67a864a40f29434'
SPLITTER_NAME = 'CDX23 effects splitter (MIT, 0.05 GB)'


def fetch(role, download=False):
    """The model's folder. Only `download` may reach the network."""
    from huggingface_hub import snapshot_download
    repository, revision, files, name = MODELS[role]
    try:
        return snapshot_download(repository, revision=revision, allow_patterns=files,
                                 local_files_only=not download)
    except OSError as error:
        raise SystemExit(f'{name} is not available ({error}). Run `listen.py setup` first.')


def splitter(download=False):
    from huggingface_hub.constants import HF_HUB_CACHE
    path = Path(HF_HUB_CACHE) / 'cdx23' / SPLITTER.rpartition('/')[2]
    if not path.is_file():
        if not download:
            raise SystemExit(f'{SPLITTER_NAME} is not available. Run `listen.py setup` first.')
        path.parent.mkdir(parents=True, exist_ok=True)
        part = path.with_suffix('.part')
        urllib.request.urlretrieve(SPLITTER, part)
        part.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != SPLITTER_SHA256:
        raise SystemExit(f'{path} is not the pinned file. Delete it and run `listen.py setup`.')
    return path


def setup():
    """Download everything once."""
    for role, (repository, _, _, name) in MODELS.items():
        print(f'{name}: {repository}', flush=True)
        fetch(role, download=True)
    print(f'{SPLITTER_NAME}: {SPLITTER}', flush=True)
    splitter(download=True)


def available_gb(report=None):
    """Memory macOS can hand out without compressing or swapping, read from `vm_stat`."""
    report = report or subprocess.run(['vm_stat'], check=True, capture_output=True, text=True).stdout
    page = int(re.search(r'page size of (\d+) bytes', report)[1])
    # Inactive pages are left out: programs' own memory among them has to be compressed first.
    pages = sum(int(re.search(rf'{kind}:\s+(\d+)', report)[1])
                for kind in ('Pages free', 'Pages speculative', 'Pages purgeable', 'File-backed pages'))
    return pages * page / 2 ** 30


def apart(function, *args):
    """Run a model in its own process, so that all its memory is returned before the next one loads."""
    with ProcessPoolExecutor(1, mp_context=multiprocessing.get_context('spawn')) as pool:
        try:
            return pool.submit(function, *args).result()
        except BrokenProcessPool:
            raise SystemExit('A model was stopped before it answered, most likely for lack of memory.')


def room(needed, minutes=10, read=available_gb, sleep=time.sleep):
    """Wait for `needed` GB, so that a model does not push the computer into running out of memory."""
    for attempt in range(round(minutes * 3) + 1):
        free = read()
        if free >= needed:
            return
        if attempt == 0:
            print(f'Waiting for memory: {needed:g} GB needed, {free:.1f} GB available.', file=sys.stderr, flush=True)
        if attempt < round(minutes * 3):
            sleep(20)
    raise SystemExit(f'Only {free:.1f} GB of memory is available and {needed:g} GB is needed. '
                     'Run again later, or add --no-describe to a report to leave out the audio model.')


@contextlib.contextmanager
def turn(lock=Path.home() / '.cache' / 'creative-intel-listen.lock'):
    """One listening run at a time on this computer: two would load the large model twice."""
    lock.parent.mkdir(parents=True, exist_ok=True)
    with open(lock, 'a') as held:
        try:
            fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print('Waiting for another listening run to finish.', file=sys.stderr, flush=True)
            fcntl.flock(held, fcntl.LOCK_EX)
        yield


def speech(samples, language=None):
    """(language, lines) where a line is (start, end, text, unsure)."""
    return apart(_speech, samples, language)


def effects(video):
    """The video's sound with music and speech taken out, as samples like measure.decode's."""
    return apart(_effects, video)


def tags(samples):
    """(start, end, {label: score}) for each 2-second slice."""
    return apart(_tags, samples)


def hear(clips, prompt):
    """The audio model's answer to `prompt` for each clip of samples."""
    room(LISTENER_NEEDS)
    return apart(_hear, clips, prompt)


def _speech(samples, language):
    from faster_whisper import WhisperModel
    import numpy
    model = WhisperModel(fetch('speech'), device='cpu', compute_type='int8')
    # Without the voice filter and with carried context, Whisper writes words over plain music.
    segments, found = model.transcribe(numpy.asarray(samples, dtype='float32') / 32768, language=language,
                                       vad_filter=True, condition_on_previous_text=False)
    lines = [(s.start, s.end, s.text.strip(), s.avg_logprob < -1 or s.no_speech_prob > .5) for s in segments]
    return found.language, lines


def _effects(video):
    import fractions
    from demucs.apply import apply_model
    from demucs.htdemucs import HTDemucs
    import julius
    import numpy
    import torch
    with torch.serialization.safe_globals([fractions.Fraction, HTDemucs]):
        package = torch.load(splitter(), map_location='cpu', weights_only=True)
    model = package['klass'](*package['args'], **package['kwargs'])
    model.load_state_dict(package['state'])
    model.eval()
    stereo = measure.decode(video, rate=model.samplerate, channels=2)
    audio = torch.from_numpy(numpy.asarray(stereo, dtype='float32').reshape(-1, 2).T / 32768)
    with torch.no_grad():
        stems = apply_model(model, audio[None], shifts=0, overlap=.25, device='cpu')[0]
    mono = julius.resample_frac(stems[model.sources.index('sfx')].mean(0), model.samplerate, RATE)
    return array('h', (mono.clamp(-1, 1) * 32767).round().short().numpy().tobytes())


def _tags(samples, seconds=2.0):
    import numpy
    import torch
    from transformers import ASTFeatureExtractor, ASTForAudioClassification
    folder = fetch('tags')
    extract = ASTFeatureExtractor.from_pretrained(folder)
    model = ASTForAudioClassification.from_pretrained(folder).eval()
    audio = numpy.asarray(samples, dtype='float32') / 32768
    size, slices = int(seconds * RATE), []
    for first in range(0, len(audio), size):
        part = audio[first:first + size]
        if len(part) < RATE // 2 and slices:
            break
        with torch.no_grad():
            scores = model(**extract(part, sampling_rate=RATE, return_tensors='pt')).logits.sigmoid()[0]
        slices.append((first / RATE, (first + len(part)) / RATE,
                       {model.config.id2label[i]: score for i, score in enumerate(scores.tolist())}))
    return slices


def _hear(clips, prompt):
    from mlx_audio.stt import load
    import mlx.core
    # MLX otherwise keeps freed buffers, on top of the weights.
    mlx.core.set_cache_limit(256 * 1024 * 1024)
    model = load(Path(fetch('listener')))
    answers = []
    with tempfile.TemporaryDirectory() as folder:
        for i, samples in enumerate(clips):
            path = Path(folder) / f'{i}.wav'
            with wave.open(str(path), 'wb') as out:
                out.setnchannels(1)
                out.setsampwidth(2)
                out.setframerate(RATE)
                out.writeframes(samples.tobytes())
            # The cap stops the model's occasional endless repetition.
            answers.append(model.generate(str(path), prompt=prompt, max_tokens=1500).text.strip())
    return answers
