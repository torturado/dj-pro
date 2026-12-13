"""Beat grid and candidate structural changes. Peaks are not downbeat labels."""

import argparse
import itertools

import librosa
import numpy as np
import soxr
from audio import RATE, emit, read
from scipy.signal import find_peaks


def rhythm(audio):
    sr, hop = 22050, 256
    mono = soxr.resample(audio.mean(axis=1), RATE, sr)
    spectrum = np.abs(librosa.stft(mono, n_fft=2048, hop_length=hop))
    mel = librosa.feature.melspectrogram(S=spectrum**2, sr=sr, n_mels=48)
    levels = librosa.power_to_db(mel)
    onset = librosa.onset.onset_strength(S=levels, sr=sr, hop_length=hop)
    _, beats = librosa.beat.beat_track(onset_envelope=onset, sr=sr, hop_length=hop)
    times = beats * hop / sr
    result = {"beats_s": times.round(4).tolist(), "bpm": None, "changes_s": []}
    if len(beats) < 8:
        return result
    # Fit the whole grid so the tempo is not quantized to one analysis frame.
    period = np.polyfit(np.arange(len(times)), times, 1)[0]
    result["bpm"] = round(60 / period, 3)
    result["grid_residual_ms_p90"] = round(
        float(
            np.percentile(abs(times - times[0] - np.arange(len(times)) * period), 90)
            * 1000
        ),
        1,
    )
    if len(beats) >= 20:
        energy = np.array(
            [levels[:, a:b].mean(axis=1) for a, b in itertools.pairwise(beats)]
        )
        changes = np.array(
            [
                np.linalg.norm(energy[i - 4 : i].mean(0) - energy[i : i + 4].mean(0))
                for i in range(4, len(energy) - 3)
            ]
        )
        peaks, _ = find_peaks(changes, distance=6, prominence=max(12, np.std(changes)))
        result["changes_s"] = times[peaks + 4].round(3).tolist()
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file")
    emit(rhythm(read(parser.parse_args().file)))
