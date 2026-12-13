"""Check a proposed overlap using two aligned excerpts at the performance tempo."""

import argparse

import numpy as np
from analyze_track import analyze
from audio import RATE, emit, frames, read
from scipy.signal import butter, sosfiltfilt


def wheel(a, b):
    if not a or not b:
        return "unknown"
    if min(a["margin"], b["margin"]) < 0.035:
        return "ambiguous"
    x, y = a["camelot"], b["camelot"]
    distance = abs(int(x[:-1]) - int(y[:-1]))
    if distance == 0 or (distance in (1, 11) and x[-1] == y[-1]):
        return "neighbor"
    return "check_harmony"


def attacks(path, bpm, duration):
    signal = read(path, 0, duration).mean(1)
    bass = sosfiltfilt(
        butter(3, [35, 155], fs=RATE, btype="bandpass", output="sos"), signal
    )
    step = 44
    envelope = np.sqrt(
        np.mean(bass[: len(bass) // step * step].reshape(-1, step) ** 2, axis=1)
    )
    rise = envelope[8:] - envelope[:-8]
    threshold = max(0.002, np.percentile(rise, 98) * 0.4)
    result = []
    period = 60 / bpm
    for beat in np.arange(period, duration - period / 2, period):
        left = max(0, round((beat - period * 0.4) * RATE / step))
        window = rise[left : round((beat + period * 0.4) * RATE / step)]
        if len(window) and window.max() > threshold:
            result.append(
                round(((left + np.argmax(window) + 4) * step / RATE - beat) * 1000, 1)
            )
        else:
            result.append(None)
    return result


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("a")
parser.add_argument("b")
parser.add_argument("--bpm", type=float, required=True)
parser.add_argument("--voices", nargs=2, metavar=("STEM_A", "STEM_B"))
args = parser.parse_args()
if not 30 <= args.bpm <= 350:
    parser.error("Use a plausible BPM value")
a, b = [analyze(path) for path in (args.a, args.b)]
duration = min(a["length_s"], b["length_s"])
sections = [
    {
        "at_s": x["at_s"],
        "a": x["tonality"],
        "b": y["tonality"],
        "relation": wheel(x["tonality"], y["tonality"]),
    }
    for x, y in zip(a["sections"], b["sections"])
]
offset_a, offset_b = [attacks(path, args.bpm, duration) for path in (args.a, args.b)]
deltas = [
    round(y - x, 1) if x is not None and y is not None else None
    for x, y in zip(offset_a, offset_b)
]
report = {
    "sections": sections,
    "duration_s": duration,
    "first_measured_beat": 1,
    "kick_b_minus_a_ms": deltas,
    "check_beats": [
        i + 1 for i, d in enumerate(deltas) if d is not None and abs(d) > 20
    ],
}
if args.voices:
    active = []
    for path in args.voices:
        vocal = read(path, 0, duration)
        if len(vocal) < frames(duration) - 1:
            parser.error("Align the vocal stems with the full overlap")
        step = RATE // 4
        rms = np.sqrt(
            np.mean(
                vocal[: len(vocal) // step * step].reshape(-1, 2 * step) ** 2, axis=1
            )
        )
        active.append(rms > max(0.005, 0.15 * np.percentile(rms, 95)))
    count = min(map(len, active))
    report["possible_dual_voice_s"] = (
        np.flatnonzero(active[0][:count] & active[1][:count]) / 4
    ).tolist()
emit(report)
