"""Encode a premaster with optional timed MP3 chapters. Always audit the encoded file."""

import argparse
import json
import subprocess
from pathlib import Path

import soundfile as sf
from audio import RATE, emit, frames, info, output


def escape(text):
    return "".join(
        ("\\" if c in "\\;#=" else "") + c
        for c in text.replace("\n", " ").replace("\r", " ")
    )


def metadata(plan):
    lines = [";FFMETADATA1"]
    if "title" in plan:
        lines.append("title=" + escape(plan["title"]))
    chapters = plan.get("chapters", [])
    ends = [c[0] for c in chapters[1:]] + [plan["duration"]]
    for (start, title), end in zip(chapters, ends):
        if not title.strip() or start < 0 or round(start * 1000) >= round(end * 1000):
            raise ValueError(f"Invalid chapter {title}")
        lines.extend(
            [
                "[CHAPTER]",
                "TIMEBASE=1/1000",
                f"START={round(start * 1000)}",
                f"END={round(end * 1000)}",
                "title=" + escape(title),
            ]
        )
    return "\n".join(lines) + "\n"


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("input", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--plan", type=Path)
parser.add_argument("--gain", type=float, default=0)
parser.add_argument("--ceiling", type=float, default=-2)
args = parser.parse_args()
formats = {
    ".mp3": ["-c:a", "libmp3lame", "-b:a", "320k", "-id3v2_version", "3"],
    ".flac": ["-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "24"],
    ".wav": ["-c:a", "pcm_s24le"],
}
ext = args.output.suffix.lower()
if not -20 <= args.ceiling <= 0 or ext not in formats or not -60 <= args.gain <= 24:
    parser.error("Expected MP3, FLAC or WAV, ceiling -20..0 dB and gain -60..24 dB")
audio = sf.info(args.input)
if audio.channels != 2 or audio.samplerate != RATE:
    parser.error("Use a stereo 44100 Hz premaster")
plan = (
    json.loads(args.plan.read_text())
    if args.plan
    else {"duration": audio.frames / RATE}
)
if frames(plan["duration"]) != audio.frames:
    parser.error("Plan duration differs from premaster")
if plan.get("chapters") and ext != ".mp3":
    parser.error("Use MP3 for chapters or omit --plan for the lossless copy")
with output(args.output) as dest:
    meta = dest.parent / "meta.txt"
    meta.write_text(metadata(plan))
    filters = (
        f"volume={args.gain}dB,aresample=176400:resampler=soxr:precision=28,"
        f"alimiter=limit={10 ** (args.ceiling / 20)}:attack=4:release=70:level=false:latency=true,"
        "aresample=44100:resampler=soxr:precision=28"
    )
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-xerror",
            "-i",
            str(args.input.resolve()),
            "-f",
            "ffmetadata",
            "-i",
            str(meta),
            "-map",
            "0:a:0",
            "-map_metadata",
            "1",
            "-map_chapters",
            "1",
            "-af",
            filters,
            *formats[ext],
            str(dest),
        ],
        check=True,
    )
    data = info(dest)
    chapters = data.get("chapters", [])
    if sf.info(dest).frames != audio.frames or len(chapters) != len(
        plan.get("chapters", [])
    ):
        raise ValueError("Unexpected output duration or chapters")
    for row, (at, title) in zip(chapters, plan.get("chapters", [])):
        if abs(float(row["start_time"]) - at) > 0.002 or row["tags"]["title"] != title:
            raise ValueError(f"Chapter mismatch for {title}")
    emit(
        {
            "frames": audio.frames,
            "chapters": len(chapters),
            "codec": data["streams"][0]["codec_name"],
        }
    )
