"""Estimate tempo, local keys, stereo and bandwidth from a recording."""

import argparse

import librosa
import numpy as np
import soxr
from audio import RATE, db, emit, info, read
from detect_phrases import rhythm

# Krumhansl-Kessler pitch-class profiles, C through B.
PROFILES = [
    [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
]
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


def key(chroma):
    if np.std(chroma) < 1e-5:
        return None
    ranked = []
    for mode, profile in enumerate(PROFILES):
        for root, name in enumerate(NAMES):
            score = np.corrcoef(chroma, np.roll(profile, root))[0, 1]
            number = (7 * root + 7 - 3 * mode) % 12 + 1
            ranked.append(
                (score, name + ("m" if mode else ""), f"{number}{'A' if mode else 'B'}")
            )
    ranked.sort(reverse=True)
    score, name, wheel = ranked[0]
    return {
        "key": name,
        "camelot": wheel,
        "fit": round(float(score), 3),
        "margin": round(float(score - ranked[1][0]), 3),
    }


def analyze(path, start=0, duration=None):
    stream = info(path)["streams"][0]
    audio = read(path, start, duration)
    if len(audio) < RATE:
        raise ValueError("Select at least one second")
    grid = rhythm(audio)
    beats = grid.pop("beats_s")
    mono = soxr.resample(audio.mean(1), RATE, 22050)
    chroma = librosa.feature.chroma_stft(
        y=mono, sr=22050, n_fft=8192, hop_length=1024, tuning=0
    )
    sections = []
    for i in range(0, len(audio), 16 * RATE):
        block = audio[i : i + 16 * RATE]
        a, b = i // 2048, (i + len(block) + 2047) // 2048
        level = np.sqrt(np.mean(block**2))
        high = np.abs(np.fft.rfft(block.mean(1))) ** 2
        freq = np.fft.rfftfreq(len(block), 1 / RATE)
        power = high.sum()
        sections.append(
            {
                "at_s": round(i / RATE, 3),
                "rms_db": db(level),
                "mono_change_db": db(block.mean(1).std() / max(block.std(), 1e-8)),
                "above_13k_relative_db": db(
                    np.sqrt(high[freq > 13000].sum() / max(power, 1e-12))
                ),
                "tonality": key(chroma[:, a:b].mean(1)) if level > 1e-4 else None,
            }
        )
    return {
        "file": str(path),
        "offset_s": start,
        "length_s": len(audio) / RATE,
        "source": {
            k: stream.get(k)
            for k in ("channels", "sample_rate", "codec_name", "bit_rate")
        },
        **grid,
        "first_beats_s": beats[:8],
        "sections": sections,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file")
    parser.add_argument("--start", type=float, default=0)
    parser.add_argument("--duration", type=float)
    args = parser.parse_args()
    emit(analyze(args.file, args.start, args.duration))
