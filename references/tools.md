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

## Inspect the material

```bash
"$P" -B "$S/analyze_library.py" music > inventory.jsonl
"$P" -B "$S/analyze_track.py" A.wav --start 0 --duration 32
"$P" -B "$S/detect_phrases.py" B.wav
"$P" -B "$S/separate_stems.py" A.wav stems-A --start 4 --duration 16
```

Add `--deep` to the inventory command for full-track analysis. The last line reports coverage and failures. Analyze musical structure one song at a time and audit the finished set as a whole. Excerpt times start at zero. Add `offset_s` to locate them in the source. Stems start at `origin_s`. Check their actual length and leave handles for editing.

## Write the cue plan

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
