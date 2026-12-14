"""Render a DJ Pro booth export as a fixed, full-booth UHD video."""

import argparse
import json
import os
import shlex
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf
from audio import RATE, frames, info, output
from panels import digest_file, original_photo

BOOTH = Path(__file__).resolve().parents[1] / "booth"
PART_FRAMES = 7500  # Five minutes at 25 fps.


def prepare_panels(work):
    # Crop the transparent border before resampling the original 3300px photos.
    for device, source_width, width in [("mixer", 2811, 1462), ("deck", 2178, 1133)]:
        subprocess.run(
            [
                "magick",
                original_photo(device),
                "-crop",
                f"{source_width}x3000+150+150",
                "+repage",
                "-background",
                "#040508",
                "-alpha",
                "remove",
                "-alpha",
                "off",
                "-filter",
                "Lanczos",
                "-resize",
                f"{width}x1560!",
                "-unsharp",
                "0x0.95+0.85+0.015",
                "-depth",
                "8",
                f"PNG24:{device}-4k.png",
            ],
            cwd=work,
            check=True,
        )


def prepare_wave(clip, folder, work):
    source = folder / clip["file"]
    if digest_file(source) != clip["sha256"]:
        raise ValueError(f"Input checksum mismatch: {source}")
    if source.stat().st_size != frames(clip["duration"]) * 4:
        raise ValueError(f"Unexpected input length: {source}")
    # Bound memory for long stereo clips. Each envelope point spans 210 samples.
    pcm = np.memmap(source, mode="r", dtype="<i2").reshape(-1, 2)
    chunk = 210 * 8192
    with (work / (source.name + ".wave")).open("wb") as stream:
        for start in range(0, len(pcm), chunk):
            mono = pcm[start : start + chunk].mean(axis=1, dtype="f") / 32768
            if len(mono) % 210:
                mono = np.pad(mono, (0, 210 - len(mono) % 210))
            blocks = mono.reshape(-1, 210)
            rms = np.sqrt(np.mean(blocks**2, axis=1))
            attack = np.sqrt(np.mean(np.diff(blocks, axis=1) ** 2, axis=1))
            level = (rms * 1.72 + attack * 0.86) ** 0.78
            brightness = (attack * 5) ** 0.58
            wave = np.stack((level, brightness), axis=1)
            np.rint(255 * wave.clip(0, 1)).astype("u1").tofile(stream)


def render_parts(work, count):
    flags = subprocess.check_output(
        ["pkg-config", "--cflags", "--libs", "cairo", "libswscale", "x264", "json-c"],
        text=True,
    )
    renderer = work / "renderer"
    subprocess.run(
        [
            "c++",
            "-std=c++17",
            "-O3",
            BOOTH / "video.cpp",
            *shlex.split(flags),
            "-o",
            renderer,
        ],
        check=True,
    )

    def render(start):
        length = min(PART_FRAMES, count - start)
        name = f"{start}.h264"
        subprocess.run(
            [renderer, str(start), str(length), name],
            cwd=work,
            check=True,
        )
        return name

    workers = min(6, max(1, (os.cpu_count() or 1) // 3))
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(render, range(0, count, PART_FRAMES)))


def export_video(folder, destination):
    if destination.suffix.lower() != ".mp4":
        raise ValueError("Choose an MP4 destination")
    script = BOOTH / "dist/video.cjs"
    if not script.is_file():
        raise FileNotFoundError("Build the booth first. See references/booth.md")
    folder = folder.resolve()
    manifest = folder / "performance.json"
    master = folder / "session.mp3"
    session = json.loads(manifest.read_text())
    if session.get("masterSha256") and digest_file(master) != session["masterSha256"]:
        raise ValueError(f"Master checksum mismatch: {master}")
    audio = sf.info(master)
    if audio.samplerate != RATE or audio.frames != frames(session["duration"]):
        raise ValueError("Master and performance length differ")

    with output(destination) as movie:
        work = movie.parent
        subprocess.run(
            ["node", script, manifest, str(PART_FRAMES)], cwd=work, check=True
        )
        meta = json.loads((work / "session.json").read_text())
        for clip in session["clips"]:
            prepare_wave(clip, folder, work)
        prepare_panels(work)
        parts = render_parts(work, meta["count"])
        # The encoder emits presentation order without B-frames. Assign timestamps
        # across the joined stream. Keep chapter times absolute and reset only
        # the decoded MP3 clock, which includes the encoder's initial delay.
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-xerror",
                "-copyts",
                "-r",
                str(meta["fps"]),
                "-i",
                "concat:" + "|".join(parts),
                "-i",
                master,
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
                "-map_metadata",
                "1",
                "-map_chapters",
                "1",
                "-c:v",
                "copy",
                "-bsf:v",
                "setts=ts=N*DURATION",
                "-af",
                "asetpts=PTS-STARTPTS",
                "-c:a",
                "aac",
                "-b:a",
                "384k",
                "-ar",
                "48000",
                "-movflags",
                "+faststart",
                movie,
            ],
            cwd=work,
            check=True,
        )
        probe = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-show_streams",
                    "-show_chapters",
                    "-of",
                    "json",
                    movie,
                ]
            )
        )
        video, sound = probe["streams"][:2]
        chapters = info(master).get("chapters", [])
        if (
            (video["width"], video["height"]) != (3840, 2160)
            or int(video["nb_frames"]) != meta["count"]
            or video["avg_frame_rate"] != f"{meta['fps']}/1"
            or abs(float(sound["duration"]) - session["duration"]) > 0.04
            or len(probe["chapters"]) != len(chapters)
        ):
            raise ValueError("Unexpected video dimensions, duration or chapter count")
        for expected, actual in zip(chapters, probe["chapters"]):
            if (
                expected["tags"]["title"] != actual["tags"]["title"]
                or abs(float(expected["start_time"]) - float(actual["start_time"]))
                > 0.001
            ):
                raise ValueError("Chapter mismatch: " + expected["tags"]["title"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    export_video(args.folder, args.destination)
    print(args.destination)
