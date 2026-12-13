"""Separate a bounded cue into aligned float WAVs with Demucs."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import soundfile as sf
import torch
from audio import RATE, emit, read
from demucs.apply import apply_model
from demucs.pretrained import get_model

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("file")
parser.add_argument("directory", type=Path)
parser.add_argument("--start", type=float, default=0)
parser.add_argument("--duration", type=float, required=True)
parser.add_argument(
    "--models", type=Path, default=Path.home() / ".local/share/dj-pro/models"
)
args = parser.parse_args()
if args.directory.exists():
    parser.error("Choose a new directory")
audio = read(args.file, args.start, args.duration)
torch.set_num_threads(4)
mix = torch.from_numpy(audio.T.copy())
ref = mix.mean(0)
scale = ref.std()
if not torch.isfinite(scale) or scale < 1e-6:
    parser.error("Insufficient mid signal")
model = (
    get_model("955717e8", repo=args.models)
    if (args.models / "955717e8-8726e21a.th").is_file()
    else get_model("htdemucs")
)
if model.samplerate != RATE or model.audio_channels != 2:
    raise ValueError("Expected stereo 44.1 kHz model")
with torch.inference_mode():
    stems = apply_model(
        model, ((mix - ref.mean()) / scale)[None], shifts=0, overlap=0.25
    )[0]
    stems = stems * scale + ref.mean() / len(model.sources)
with TemporaryDirectory(dir=args.directory.parent) as temp:
    folder = Path(temp) / "stems"
    folder.mkdir()
    for name, stem in zip(model.sources, stems):
        if stem.shape != mix.shape or not torch.isfinite(stem).all():
            raise ValueError("Invalid stem")
        sf.write(folder / (name + ".wav"), stem.numpy().T, RATE, subtype="FLOAT")
    folder.rename(args.directory)
emit({"sources": list(model.sources), "origin_s": args.start, "frames": len(audio)})
