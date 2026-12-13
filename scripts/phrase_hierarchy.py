"""Decode music-x-lab hypermetrical levels on contiguous runs of 4/4 bars."""

import sys
from bisect import bisect_left
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import soxr
from audio import RATE
from scipy.ndimage import maximum_filter1d
from scipy.special import logsumexp


def phrase_boundaries(times, levels):
    """Count forward to the next boundary of at least the same level."""
    boundaries = []
    next_bar = {}
    for bar in reversed(range(len(times))):
        level = int(levels[bar])
        if not level:
            continue
        boundary = {"time_s": times[bar], "bar": bar + 1, "level": level}
        if level in next_bar:
            boundary["bars_to_next"] = next_bar[level] - bar
        boundaries.append(boundary)
        for layer in range(1, level + 1):
            next_bar[layer] = bar
    return boundaries[::-1]


def hierarchy(audio, grid):
    root = Path.home() / ".local/share/dj-pro/models/meter"
    checkpoint = root / "cache_data/tcn_audio_metrical_v1.0_crf.cp.sdict"
    if not checkpoint.is_file():
        raise ValueError(f"Missing {checkpoint}. See references/tools.md")
    sys.path.insert(0, str(root))
    import torch
    from crf import CRFDecoder
    from extractors.audio_helpers import BeatSyncEnergySpec
    from metrical_crf import get_ternary_transition
    from tcn_audio_metrical_structure import TCNClassifier

    beats = np.asarray(grid["beats_s"])
    downbeats = np.asarray(grid["downbeats_s"])
    indices = np.flatnonzero(np.isin(beats, downbeats))
    if len(indices) != len(downbeats):
        raise ValueError("Downbeats must fall on the Beat This! grid")
    counts = np.diff(indices)
    gaps = np.flatnonzero(counts != 4)
    result = {
        "irregular_bars": [
            {
                "start_s": downbeats[i],
                "end_s": downbeats[i + 1],
                "beats": int(counts[i]),
            }
            for i in gaps
        ],
        "runs": [],
    }
    runs = [run for run in np.split(np.arange(len(indices)), gaps + 1) if len(run) >= 3]
    if not runs:
        return result

    # Match the authors' audio evaluation clock: 4 subdivisions per beat,
    # each represented by eight spectra before the network's pooling layers.
    entry = SimpleNamespace(
        music=soxr.resample(audio.mean(axis=1), RATE, 22050),
        prop=SimpleNamespace(sr=22050, hop_length=256),
        beat=beats[:, None],
    )
    spectra = BeatSyncEnergySpec().extract(entry, beat_div=4, subbeat_div=8)
    features = np.pad(spectra.reshape(len(beats) * 4, -1), ((64, 64), (0, 0)))
    model = TCNClassifier(513, 256, 6, 9, 0.5, remap_offset=20)
    model.load_state_dict(
        torch.load(checkpoint, map_location="cpu", weights_only=True)["net"]
    )
    with torch.inference_mode():
        scores = model.eval().inference(torch.from_numpy(features))
    # Collapse all events at or below bar level into class zero.
    levels = np.column_stack((logsumexp(scores[:, :-4], axis=1), scores[:, -4:]))
    observations = maximum_filter1d(levels, size=5, axis=0)[
        indices * 4 + 64 - model.remap_offset
    ]
    transitions, states = get_ternary_transition(
        np.array([-5.0, -4.0, -3.0, -2.0]), np.array([-8.0, -7.0, -6.0, -5.0])
    )
    decoder = CRFDecoder(torch.from_numpy(transitions))
    # A missing pulse or a pickup must not shift all subsequent phrase counts.
    for run in runs:
        emissions = torch.from_numpy(observations[run][:, states])
        path = decoder.viterbi_decode(emissions.unsqueeze(0))[0].numpy()
        result["runs"].append(
            {
                "start_s": downbeats[run[0]],
                "end_s": downbeats[run[-1]],
                "bars": len(run) - 1,
                "boundaries": phrase_boundaries(downbeats[run], states[path]),
            }
        )
    return result


def match_sections(sections, hierarchy, beats):
    """Keep the original section clock and flag nearby phrase starts."""
    boundaries = [b for run in hierarchy["runs"] for b in run["boundaries"]]
    if not boundaries:
        return
    for section in sections[1:]:
        start = section["start_s"]
        cue = min(boundaries, key=lambda b: abs(b["time_s"] - start))
        time = cue["time_s"]
        index = bisect_left(beats, time)
        neighbor = index + 1 if start > time else index - 1
        if start == time or (
            0 <= neighbor < len(beats)
            and abs(time - start) <= abs(beats[neighbor] - time) / 2
        ):
            section["phrase"] = {
                "time_s": time,
                "level": cue["level"],
                "offset_ms": round(1000 * (time - start), 1),
            }
