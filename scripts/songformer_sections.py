"""SongFormer worker for detect_phrases. Read mono 24 kHz float32 from stdin."""

import json
import os
import sys
from contextlib import redirect_stdout
from pathlib import Path

import numpy as np
import torch


def sections(audio):
    root = Path.home() / ".local/share/dj-pro/models/songformer"
    os.environ["SONGFORMER_LOCAL_DIR"] = str(root)
    os.environ["HF_HUB_OFFLINE"] = "1"
    sys.path.insert(0, str(root))
    import modeling_songformer as sf

    torch.set_num_threads(min(4, torch.get_num_threads()))
    # Bound quadratic attention memory. The two encoders emit 25 frames/s
    # before stride 3. Rounding to 8.333 loses a frame at window joins.
    sf.AFTER_DOWNSAMPLING_FRAME_RATES = 25 / 3
    config = sf.SongFormerConfig(win_size=120, hop_size=120, frame_rates=25 / 3)
    model, loading = sf.SongFormerModel.from_pretrained(
        root,
        config=config,
        local_files_only=True,
        low_cpu_mem_usage=False,
        output_loading_info=True,
    )
    if any(loading.values()):
        raise ValueError(f"Incomplete SongFormer weights: {loading}")

    # A partial output frame can stall the final window or be too short for
    # the convolution. The caller extends the final label to the exact end.
    rate = sf.INPUT_SAMPLING_RATE
    tail = len(audio) % (30 * rate)
    if 0 < tail < rate / config.frame_rates:
        audio = audio[:-tail]
    # Upstream divides unused, zero-padded frames before slicing them off.
    with torch.inference_mode(), np.errstate(invalid="ignore"):
        segments = model.eval()(audio)
    return [{"label": s["label"], "start_s": round(s["start"], 4)} for s in segments]


if __name__ == "__main__":
    audio = np.frombuffer(sys.stdin.buffer.read(), dtype="<f4")
    with redirect_stdout(sys.stderr):
        result = sections(audio)
    print(json.dumps(result, allow_nan=False))
