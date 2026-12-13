"""Render an explicit cue plan to a 44.1 kHz stereo float WAV, or audition a window."""

import argparse
import itertools
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf
from audio import RATE, emit, frames, output, read
from scipy.signal import butter, sosfiltfilt


def envelope(points, count):
    if isinstance(points, (int, float)):
        return 10 ** (points / 20)
    seconds, values = np.asarray(points, dtype=float).T
    if (
        not len(seconds)
        or seconds[0] < 0
        or np.any(np.diff(seconds) <= 0)
        or seconds[-1] > count / RATE + 0.0001
    ):
        raise ValueError(f"Invalid automation points {points}")
    # Interpolate linear gain to keep the middle of a -90 dB ramp audible.
    return np.interp(np.arange(count), seconds * RATE, 10 ** (values / 20)).astype("f")[
        :, None
    ]


def filter_band(audio, freq, kind):
    sos = butter(2, freq, btype=kind, fs=RATE, output="sos")
    return sosfiltfilt(sos, audio, axis=0).astype("f")


def transform(audio, count, pitch, anchors, workspace):
    if len(audio) == count and pitch == 0 and not anchors:
        return audio.copy()
    with TemporaryDirectory(dir=workspace) as temp:
        src, dest = Path(temp) / "in.wav", Path(temp) / "out.wav"
        sf.write(src, audio, RATE, subtype="FLOAT")
        command = [
            "rubberband",
            "-q",
            "-3",
            "-F",
            "--centre-focus",
            "-D",
            str(count / RATE),
            "-p",
            str(pitch),
        ]
        if anchors:
            points = (
                [(0, 0)]
                + [(frames(x), frames(y)) for x, y in anchors]
                + [(len(audio), count)]
            )
            if any(a >= c or b >= d for (a, b), (c, d) in itertools.pairwise(points)):
                raise ValueError(
                    "Time map anchors must increase strictly inside the cue"
                )
            mapping = Path(temp) / "map.txt"
            # Rubber Band supplies the start and end from the total duration.
            mapping.write_text("".join(f"{a} {b}\n" for a, b in points[1:-1]))
            command += ["-M", str(mapping)]
        subprocess.run([*command, str(src), str(dest)], check=True)
        result, rate = sf.read(dest, dtype="float32", always_2d=True)
        if rate != RATE or abs(len(result) - count) > RATE * 0.005:
            raise ValueError(f"Check stretch output: {len(result)} vs {count} samples")
        return np.pad(result[:count], ((0, max(0, count - len(result))), (0, 0)))


def prepare(base, cue, length, workspace):
    duration = cue.get("source_duration", cue["duration"])
    audio = read(base / cue["file"], cue.get("in", 0), duration)
    if abs(len(audio) - frames(duration)) > 1:
        raise ValueError(
            f"Source too short for {cue['file']}: {len(audio) / RATE:.5f}s"
        )
    audio = transform(audio, length, cue.get("pitch", 0), cue.get("anchors"), workspace)
    if cue.get("reverse"):
        audio = audio[::-1].copy()
    if any(k in cue for k in ("low", "mid", "high")):
        low = filter_band(audio, 180, "lowpass")
        high = filter_band(audio, 4200, "highpass")
        mid = audio - low - high
        audio = (
            low * envelope(cue.get("low", 0), length)
            + mid * envelope(cue.get("mid", 0), length)
            + high * envelope(cue.get("high", 0), length)
        )
    if "width" in cue or "mono_below" in cue:
        side = (audio[:, 0] - audio[:, 1]) * 0.5
        if "mono_below" in cue:
            side = filter_band(side, cue["mono_below"], "highpass")
        side *= cue.get("width", 1)
        audio = audio.mean(1, keepdims=True) + np.column_stack((side, -side))
    audio *= envelope(cue.get("gain", 0), length)
    edge = min(frames(cue.get("edge", 0.002)), length // 2)
    if edge:
        ramp = np.sin(np.linspace(0, np.pi / 2, edge))[:, None] ** 2
        audio[:edge] *= ramp
        audio[-edge:] *= ramp[::-1]
    if not np.isfinite(audio).all():
        raise ValueError("Invalid sample in cue")
    return audio


def render(plan, base, dest, window, solo):
    total = frames(plan["duration"])
    first, last = (frames(x) for x in window) if window else (0, total)
    if not 0 <= first < last <= total:
        raise ValueError("Invalid preview window")
    if set(plan) - {"clips", "duration", "chapters", "title", "transitions"}:
        raise ValueError("Unknown plan field")
    allowed = {
        "file",
        "in",
        "at",
        "duration",
        "source_duration",
        "pitch",
        "gain",
        "low",
        "mid",
        "high",
        "width",
        "mono_below",
        "edge",
        "repeat",
        "reverse",
        "anchors",
        "deck",
    }
    used = 0
    bus = np.memmap(
        dest.parent / "bus.raw", mode="w+", shape=(last - first, 2), dtype="float32"
    )
    for cue in plan["clips"]:
        if extra := set(cue) - allowed:
            raise ValueError(f"Unknown cue fields {extra}")
        repeat = cue.get("repeat", 1)
        if not isinstance(repeat, int) or repeat < 1:
            raise ValueError("Repeat must be a positive integer")
        if solo and cue.get("deck") != solo:
            continue
        if (
            frames(cue["duration"]) < 64
            or frames(cue["at"] + repeat * cue["duration"]) > total
        ):
            raise ValueError(f"Cue outside plan or too short: {cue}")
        data = None
        for i in range(repeat):
            start = frames(cue["at"] + i * cue["duration"])
            end = frames(cue["at"] + (i + 1) * cue["duration"])
            left, right = max(first, start), min(last, end)
            if right <= left:
                continue
            if data is None or len(data) != end - start:
                data = prepare(base, cue, end - start, dest.parent)
            bus[left - first : right - first] += data[left - start : right - start]
            used += 1
    if not used:
        raise ValueError("No matching audio in window")
    maximum = 0
    container = "RF64" if len(bus) * 8 >= 2**32 - 4096 else "WAV"
    with sf.SoundFile(dest, "w", RATE, 2, subtype="FLOAT", format=container) as handle:
        for i in range(0, len(bus), RATE * 10):
            block = bus[i : i + RATE * 10]
            if not np.isfinite(block).all():
                raise ValueError("Invalid sum")
            maximum = max(maximum, float(np.abs(block).max()))
            handle.write(block)
    if not maximum:
        raise ValueError("Silent sum")
    emit(
        {
            "frames": last - first,
            "cues": used,
            "sample_peak_dbfs": round(20 * math.log10(maximum), 2),
        }
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--window", type=float, nargs=2, metavar=("START", "END"))
    parser.add_argument("--solo", help="Render just the specified deck")
    args = parser.parse_args()
    if args.output.suffix.lower() != ".wav":
        parser.error("Choose a .wav path for the float premaster")
    with output(args.output) as dest:
        render(
            json.loads(args.plan.read_text()),
            args.plan.parent,
            dest,
            args.window,
            args.solo,
        )
