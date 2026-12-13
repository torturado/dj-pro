# Audio tools and cue plan

Use a fresh session directory outside the skill. Budget about 1.27 GB per stereo float hour at 44.1 kHz for each copy, plus the temporary bus, sources, stems, and exports. Check free space and quotas. Give each render a fresh path.

## Setup

Install Git, [uv](https://docs.astral.sh/uv/), FFmpeg with ffprobe, SoXR and LAME, and the [Rubber Band 3 CLI](https://breakfastquay.com/rubberband/). These commands assume a POSIX shell and the default skill location. Adjust `S` for another checkout. Set `S` and `P` in each shell and create the environment once.

```bash
S="$HOME/.agents/skills/dj-pro/scripts"
P="$HOME/.local/share/dj-pro/venv/bin/python"
uv venv --python 3.12 "$HOME/.local/share/dj-pro/venv"
uv pip install --python "$P" librosa soundfile numpy scipy soxr
```

For optional stem separation, install Demucs with matching PyTorch and torchaudio builds. This example targets Linux CPU.

```bash
uv pip install --python "$P" --index-url https://download.pytorch.org/whl/cpu 'torch==2.8.0+cpu' 'torchaudio==2.8.0+cpu'
uv pip install --python "$P" demucs
```

The separator uses a local `955717e8-8726e21a.th` in `~/.local/share/dj-pro/models` if present. Otherwise Demucs loads its standard htdemucs model and needs network access the first time it fetches weights. Audio processing runs locally.

### Optional Beat This! setup

For a second beat grid and estimated downbeats, use the same CPU PyTorch and torchaudio pair as above. Install the tracker independently of Demucs. From a fresh working directory, fetch the [authors' small0 checkpoint](https://github.com/CPJKU/beat_this) once. Verify its digest before installing it.

```bash
uv pip install --python "$P" 'beat-this==1.1.0'
curl -fL 'https://cloud.cp.jku.at/public.php/dav/files/7ik4RrBKTS273gp/small0.ckpt' -o small0.ckpt
"$P" - <<'PY'
import hashlib
from pathlib import Path

data = Path("small0.ckpt").read_bytes()
if hashlib.sha256(data).hexdigest() != "6074be2c4d490c5f6101fcc374a1ec72ae93456e23bb6019783b849f5dc7d47b":
    raise SystemExit("Unexpected small0 checkpoint")
target = Path.home() / ".local/share/dj-pro/models/beat_this-small0.ckpt"
target.parent.mkdir(parents=True, exist_ok=True)
with target.open("xb") as output:
    output.write(data)
PY
```

Run `"$P" -B "$S/detect_phrases.py" B.wav --beat-this` to add a parallel analysis of one track. Inference uses the local checkpoint. See [model selection and interpretation](music-models.md).

### Optional phrase hierarchy

Install Beat This! first. Use a fresh destination for the [music-x-lab model](https://github.com/music-x-lab/Self-Supervised-Metrical-Structure) and its [audio checkpoint](https://drive.google.com/drive/folders/1uCPgijXKiYPHO9bxfr49hpuQtqJQerpy). The upstream Python modules import MIDI and HDF5 utilities even for audio inference.

```bash
M="$HOME/.local/share/dj-pro/models/meter"
uv pip install --python "$P" pretty-midi h5py pydub
git clone https://github.com/music-x-lab/Self-Supervised-Metrical-Structure.git "$M"
git -C "$M" checkout --detach bdabe679a9a5a5900dba56666b535af734e646b7
W="$M/cache_data/tcn_audio_metrical_v1.0_crf.cp.sdict"
curl -fL 'https://drive.usercontent.google.com/download?id=15icgxMypPTRyuc0xbYDCjmGVzkNBn8gh&export=download&confirm=t' -o "$W"
printf '%s  %s\n' abcb96c9c1aaf5191c660b98140262e6a9a43430c8209d4c19ab97b044bf8964 "$W" | sha256sum -c -
```

After the digest passes, run `"$P" -B "$S/detect_phrases.py" B.wav --hierarchy`. Use the estimated bar counts on 4/4 material.

### Optional SongFormer

Use an isolated Python 3.12 environment for the [ASLP-lab model](https://huggingface.co/ASLP-lab/SongFormer). The complete checkpoint includes both audio encoders and takes 2.76 GB on disk. MusicFM also reads a small Conformer configuration from the Hugging Face cache. Run the setup and inference as the same user. The worker runs the pinned snapshot's Python code locally with network access to the Hub disabled.

```bash
D="$HOME/.local/share/dj-pro"
Q="$D/songformer-venv/bin/python"
uv venv --python 3.12 "$D/songformer-venv"
uv pip install --python "$Q" --index https://download.pytorch.org/whl/cpu 'torch==2.8.0+cpu' 'torchaudio==2.8.0+cpu'
uv pip install --python "$Q" --index https://download.pytorch.org/whl/cpu \
  'torchvision==0.23.0+cpu' 'transformers==4.51.1' 'muq==0.1.0' 'omegaconf==2.3.0' \
  'x-transformers==2.4.14' 'ema-pytorch==0.7.7' 'loguru==0.7.3' 'librosa==0.11.0' \
  'numpy==1.26.4' 'scipy==1.15.2' 'msaf==0.1.80'
"$Q" - <<'PY'
import hashlib
from pathlib import Path
from huggingface_hub import hf_hub_download, snapshot_download

def verify(path, expected):
    with open(path, "rb") as source:
        if hashlib.file_digest(source, "sha256").hexdigest() != expected:
            raise SystemExit(f"Unexpected digest for {path}")

config = hf_hub_download("facebook/wav2vec2-conformer-rope-large-960h-ft", "config.json")
verify(config, "7a63cb5706c9a37483f1973a3c226d54eb504ce15cf62cb52637019540c8a75d")
root = Path.home() / ".local/share/dj-pro/models/songformer"
snapshot_download(
    "ASLP-lab/SongFormer",
    revision="a75880ed1b7375ac71860ec6c4fc9c899cf99515",
    allow_patterns=["*.py", "*.json", "model.safetensors", "*/LICENSE", "*README.md"],
    local_dir=root,
)
verify(root / "model.safetensors", "8dcabf4ea19973edd51b9e5794004775fa7e8de3ecfa07eb1dbce00f516ce7f7")
PY
```

Run `"$P" -B "$S/detect_phrases.py" B.wav --songformer` for sections alone. With both models installed, use `"$P" -B "$S/detect_phrases.py" B.wav --hierarchy --songformer` to [compare phrase and section times](music-models.md#compare-phrases-with-sections). Run one record at a time on CPU.

## Inspect the material

```bash
"$P" -B "$S/analyze_library.py" music > inventory.jsonl
"$P" -B "$S/analyze_track.py" A.wav --start 0 --duration 32
"$P" -B "$S/detect_phrases.py" B.wav
"$P" -B "$S/separate_stems.py" A.wav stems-A --start 4 --duration 16
```

Add `--deep` to the inventory command for full-track analysis. The last line reports coverage and failures. Analyze musical structure one song at a time and audit the finished set as a whole. Excerpt times start at zero. Add `offset_s` to locate them in the source. Stems start at `origin_s`. Check their actual length and leave handles for editing.

## Write the cue plan

For a session with a playable console, use the [DJM-V10 cue plan and export command](booth.md). That renderer models four EQ bands, independent channel and crossfaders, cue buses and effects. The following example uses the three-band audio renderer.

Save the following example as `plan.json` in the session directory. Times are decimal seconds. This eight-bar overlap at 120 BPM takes 32 seconds from A at 120 BPM and 30 seconds from B at 128 BPM. Both files start on the downbeat. B enters at 16 seconds and takes the bass at 24 seconds. Adapt the cues to the recordings.

```json
{
  "title": "Session",
  "duration": 48,
  "chapters": [[0, "A"], [16, "B"]],
  "transitions": [{"at": 24, "bars": 8, "technique": "bass swap"}],
  "clips": [
    {"deck":"A","file":"A.wav","at":0,"duration":32,
     "low":[[0,0],[23.97,0],[24,-90]],"mid":[[18,0],[27,-90]],"high":[[17,0],[30,-90]]},
    {"deck":"B","file":"B.wav","at":16,"duration":32,"source_duration":30,
     "low":[[0,-90],[7.97,-90],[8,0]],"mid":[[0,-90],[10,0]],"high":[[0,-90],[6,0]]}
  ]
}
```

- **Timing.** `file` can be absolute or relative to the plan. `at` starts the clip in the set. `in` starts reading the source, default zero. `duration` is output length per play. `source_duration` is input length, defaulting to `duration`. Derive both from real beats. `repeat` includes the first play. Align loop boundaries accurately.
- **Editing.** Use `deck` to group clips for solo previews. Layer independent clips for extra parts or processed effects. `anchors` takes increasing interior pairs of [source second, destination second] relative to the clip to correct drift. Rubber Band R3 retains pitch unless `pitch` specifies a shift in semitones. Verify attacks on both sides of each anchor. `reverse` reverses the processed clip before EQ.
- **Automation.** `gain`, `low`, `mid`, and `high` accept a constant dB value or increasing [local second, dB] pairs. Gain interpolates in linear amplitude and holds the endpoints. Band boundaries are 180 and 4200 Hz. `edge` eases each end in seconds, default 0.002. Set zero only for verified seamless joins. `width` multiplies side, default 1. `mono_below` attenuates side below the specified frequency in Hz.
- **Annotations.** Optional `chapters` mark the main track entries. Optional `transitions` describe each handoff, with `at` marking its critical moment and `bars` the overlap length in measures. The renderer follows `clips` for the actual audio. Budget the total `duration` through the final tail. Clips extending beyond the plan are rejected.

## Preview, export, and check

```bash
"$P" -B "$S/render_session.py" plan.json overlap.wav --window 12 36
"$P" -B "$S/render_session.py" plan.json a-solo.wav --solo A --window 16 32
"$P" -B "$S/render_session.py" plan.json b-solo.wav --solo B --window 16 32
"$P" -B "$S/check_compatibility.py" a-solo.wav b-solo.wav --bpm 120
"$P" -B "$S/render_session.py" plan.json premaster.wav
"$P" -B "$S/master_audio.py" premaster.wav session.mp3 --plan plan.json --ceiling -2
"$P" -B "$S/audit_session.py" session.mp3 --plan plan.json
```

Also compare unity-gain solo decks before cutting bass to measure timing. Pass `--voices vocalA.wav vocalB.wav` for aligned isolated vocals of equal length at performance level. Use `--gain` in dB on the master command to trim before limiting. MP3 at 320 kbps supports chapters. For a 24-bit WAV or FLAC copy, omit `--plan` if it contains chapters and check against a chapter-free plan. Review every warning even on a successful exit. To check an existing recording, run `audit_session.py FILE`.
