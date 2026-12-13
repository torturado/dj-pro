"""Audio decoding and safe output for DJ Pro."""

import json
import math
import os
import subprocess
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np

RATE = 44100


def frames(seconds):
    if not math.isfinite(seconds) or seconds < 0:
        raise ValueError(f"Invalid time in seconds: {seconds}")
    return round(seconds * RATE)


def db(amplitude):
    return round(20 * math.log10(max(float(amplitude), 1e-8)), 2)


def info(path):
    command = [
        "ffprobe",
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_streams",
        "-show_chapters",
        "-show_format",
        "-of",
        "json",
        str(Path(path).resolve()),
    ]
    data = json.loads(subprocess.check_output(command))
    if not data["streams"]:
        raise ValueError(f"Missing audio: {path}")
    return data


def decoder(path, start=0, duration=None):
    frames(start)
    args = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-ss",
        str(start),
        "-i",
        str(Path(path).resolve()),
        "-map",
        "0:a:0",
    ]
    if duration is not None:
        if frames(duration) == 0:
            raise ValueError("Empty clip")
        args += ["-t", str(duration)]
    return args + ["-ar", str(RATE), "-ac", "2", "-f", "f32le", "-"]


def read(path, start=0, duration=None):
    raw = subprocess.check_output(decoder(path, start, duration))
    audio = np.frombuffer(raw, "<f4").reshape(-1, 2)
    if not len(audio) or not np.isfinite(audio).all():
        raise ValueError(f"Invalid audio: {path}")
    return audio


@contextmanager
def output(path):
    path = Path(path).resolve()
    if path.exists():
        raise FileExistsError(f"Choose a fresh output: {path}")
    with TemporaryDirectory(dir=path.parent) as temp:
        result = Path(temp) / path.name
        yield result
        os.link(result, path)


def emit(result):
    print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
