"""Estimate beat grids, structural changes and optional phrase and section maps."""

import argparse
import itertools
import json
import subprocess
from pathlib import Path

import librosa
import numpy as np
import soxr
from audio import RATE, emit, read
from scipy.signal import find_peaks

DATA = Path.home() / ".local/share/dj-pro"


def songformer(audio):
    python = DATA / "songformer-venv/bin/python"
    worker = Path(__file__).with_name("songformer_sections.py")
    if (
        not python.is_file()
        or not (DATA / "models/songformer/model.safetensors").is_file()
    ):
        raise ValueError("Missing SongFormer installation. See references/tools.md")
    mono = soxr.resample(audio.mean(axis=1), RATE, 24000)
    if len(mono) < 24000 or not np.any(mono):
        raise ValueError(
            "Select at least one second of audible mono audio for SongFormer"
        )
    output = subprocess.check_output(
        [python, "-B", worker], input=mono.astype("<f4", copy=False).tobytes()
    )
    sections = json.loads(output)
    end = len(audio) / RATE
    for section in reversed(sections):
        section["end_s"] = end
        end = section["start_s"]
    return sections


def change_times(levels, frames, times):
    if len(frames) < 20:
        return np.array([])
    energy = np.array(
        [levels[:, a:b].mean(axis=1) for a, b in itertools.pairwise(frames)]
    )
    changes = np.array(
        [
            np.linalg.norm(energy[i - 4 : i].mean(0) - energy[i : i + 4].mean(0))
            for i in range(4, len(energy) - 3)
        ]
    )
    peaks, _ = find_peaks(changes, distance=6, prominence=max(12, np.std(changes)))
    return times[peaks + 4]


def rhythm(audio, tracker=None):
    sr, hop = 22050, 256
    mono = soxr.resample(audio.mean(axis=1), RATE, sr)
    spectrum = np.abs(librosa.stft(mono, n_fft=2048, hop_length=hop))
    mel = librosa.feature.melspectrogram(S=spectrum**2, sr=sr, n_mels=48)
    levels = librosa.power_to_db(mel)
    onset = librosa.onset.onset_strength(S=levels, sr=sr, hop_length=hop)
    _, beats = librosa.beat.beat_track(onset_envelope=onset, sr=sr, hop_length=hop)
    times = beats * hop / sr
    result = {
        "beats_s": times.round(4).tolist(),
        "bpm": None,
        "changes_s": change_times(levels, beats, times).round(3).tolist(),
    }
    if tracker is not None:
        # Beat This! predicts on a 50 Hz clock. Only convert for slicing the mel bands.
        pulses, downbeats = tracker(mono, sr)
        frames = np.rint(pulses * sr / hop).astype(int)
        changes = change_times(levels, frames, pulses)
        result["beat_this"] = {
            "beats_s": pulses.tolist(),
            "downbeats_s": downbeats.tolist(),
            "changes_s": changes.tolist(),
            "downbeat_changes_s": changes[np.isin(changes, downbeats)].tolist(),
        }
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
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file")
    parser.add_argument(
        "--beat-this", action="store_true", help="Compare with local Beat This! small0"
    )
    parser.add_argument(
        "--hierarchy",
        action="store_true",
        help="Estimate nested phrases in 4/4 with Beat This! and TCN/CRF",
    )
    parser.add_argument(
        "--songformer", action="store_true", help="Label sections with local SongFormer"
    )
    args = parser.parse_args()
    tracker = None
    if args.beat_this or args.hierarchy:
        checkpoint = DATA / "models/beat_this-small0.ckpt"
        if not checkpoint.is_file():
            parser.error(
                f"Missing {checkpoint}. See the Beat This! setup in references/tools.md"
            )
        try:
            import torch
            from beat_this.inference import Audio2Beats
        except ImportError as error:
            parser.error(f"{error}. See the Beat This! setup in references/tools.md")
        torch.set_num_threads(min(4, torch.get_num_threads()))
        tracker = Audio2Beats(checkpoint_path=checkpoint, device="cpu", dbn=False)
    audio = read(args.file)
    if tracker is not None and len(audio) <= 1024:
        parser.error("Beat This! needs more than 512 samples at 22050 Hz")
    result = rhythm(audio, tracker)
    try:
        if args.hierarchy:
            from phrase_hierarchy import hierarchy, match_sections

            result["hierarchy"] = hierarchy(audio, result["beat_this"])
        if args.songformer:
            result["songformer"] = songformer(audio)
            if args.hierarchy:
                match_sections(
                    result["songformer"],
                    result["hierarchy"],
                    result["beat_this"]["beats_s"],
                )
    except (ImportError, ValueError, subprocess.CalledProcessError) as error:
        parser.error(str(error))
    emit(result)
