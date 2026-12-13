"""Export one DJ Pro cue plan to a six-channel replay and its isolated inputs."""

import argparse
import base64
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from audio import RATE, frames
from render_session import prepare

BOOTH = Path(__file__).resolve().parents[1] / "booth"
PHOTOS = {
    "mixer": (
        "498/9328952f-6028-4d52-b675-2dbdf8ee8dac/djm-v10_1.png",
        "d25e861ac11e72ac809011718b721c3238c9349d318acd2191361bd930d801ed",
    ),
    "deck": (
        "1987/fd3058e7-9696-46c0-b0b2-1eb7306111c2/CDJ-3000_top.webp",
        "04fb33771db1268f991f4ee33b756c9755bb9a1cd14d4f4a4db49504aadbf1f8",
    ),
}


def encoded(path):
    return base64.b64encode(path.read_bytes()).decode("ascii")


def digest_file(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def photo(device):
    path, digest = PHOTOS[device]
    cache = Path.home() / ".local/share/dj-pro/panels"
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / f"{digest}.webp"
    if not target.is_file():
        with tempfile.TemporaryDirectory(dir=cache) as temp:
            raw = Path(temp) / Path(path).name
            subprocess.run(
                [
                    "curl",
                    "-fsSL",
                    "--retry",
                    "2",
                    "https://www.pioneerdj.com/product-images/" + path,
                    "-o",
                    raw,
                ],
                check=True,
            )
            if hashlib.sha256(raw.read_bytes()).hexdigest() != digest:
                raise ValueError(
                    f"Check the {device} panel image against the control map"
                )
            small = Path(temp) / "panel.webp"
            subprocess.run(
                ["magick", raw, "-resize", "x2200", "-quality", "94", small], check=True
            )
            os.replace(small, target)
    return "data:image/webp;base64," + encoded(target)


def lane(points, *, fader=False):
    def convert(db):
        if fader:
            if db > 0:
                raise ValueError("Use trim for boost above unity")
            return 10 ** (db / 20)
        return db

    if isinstance(points, (int, float)):
        return convert(points)
    return [[t, convert(db), "linear" if fader else "gain"] for t, db in points]


def export_clip(cue, index, base, out, global_controls):
    metadata = {"channel", "name", "bpm", "key", "stem", "controls", "input", "port"}
    edits = {
        "at",
        "file",
        "in",
        "duration",
        "source_duration",
        "pitch",
        "edge",
        "anchors",
        "width",
        "mono_below",
        "reverse",
        "repeat",
        "deck",
    }
    if extra := set(cue) - metadata - edits - {"gain", "low", "mid", "high"}:
        raise ValueError(f"Unknown clip fields {extra}")
    channel = cue.get("channel", {"A": 3, "B": 4}.get(cue.get("deck")))
    if "port" in cue:
        channel = 1
    if type(channel) is not int or not 1 <= channel <= 6:
        raise ValueError("Set channel 1–6 or deck A/B on each clip")
    prefix = f"ch{channel}."
    controls = cue.get("controls", {}).copy()
    for key, targets in {
        "gain": ["fader"],
        "low": ["low"],
        "mid": ["loMid", "hiMid"],
        "high": ["high"],
    }.items():
        if key in cue:
            for target in targets:
                if target in controls:
                    raise ValueError(f"Duplicate {key} on {cue['file']}")
                controls[target] = lane(cue[key], fader=key == "gain")
    if "port" not in cue and prefix + "fader" not in global_controls:
        controls.setdefault("fader", 1)
    count = frames(cue["duration"])
    repeat = cue.get("repeat", 1)
    if type(repeat) is not int or repeat < 1 or count < 64:
        raise ValueError("Expected a positive clip length and repeat count")
    source = {k: v for k, v in cue.items() if k in edits}
    data = prepare(base, source, count, out)
    scale = max(1.0, float(np.max(np.abs(data))))
    data = data / scale
    file = f"input-{index + 1:03}.s16"
    np.clip(np.rint(data * 32768), -32768, 32767).astype("<i2").tofile(out / file)
    return dict(
        file=file,
        sha256=digest_file(out / file),
        name=cue.get("name") or Path(cue["file"]).stem,
        channel=channel,
        scale=scale,
        at=cue["at"],
        duration=cue["duration"],
        repeat=repeat,
        controls=controls,
        input=cue.get("input", 2),
        speed=cue.get("source_duration", cue["duration"]) / cue["duration"],
        reversed=cue.get("reverse", False),
        **{k: cue[k] for k in ("bpm", "key", "stem", "port") if k in cue},
    )


def package(folder, portable):
    session = json.loads((folder / "performance.json").read_text())
    payload = {"session": session, **{key: photo(key) for key in PHOTOS}}
    if portable:
        payload["master"] = encoded(folder / "session.mp3")
        payload["inputs"] = [encoded(folder / c["file"]) for c in session["clips"]]
    template = (BOOTH / "dist/template.html").read_text()
    contents = json.dumps(payload, ensure_ascii=False, allow_nan=False).replace(
        "<", "\\u003c"
    )
    (folder / "Cabina.html").write_text(template.replace("__SESSION__", contents, 1))


def export(path, destination, portable):
    if destination.exists():
        raise FileExistsError("Choose a fresh output directory")
    plan = json.loads(path.read_text())
    if extra := set(plan) - {
        "duration",
        "title",
        "clips",
        "chapters",
        "controls",
        "transitions",
    }:
        raise ValueError(f"Unknown fields: {extra}")
    controls = plan.get("controls", {})
    with tempfile.TemporaryDirectory(dir=destination.parent) as temp:
        out = Path(temp) / "show"
        out.mkdir()
        clips = [
            export_clip(c, i, path.parent, out, controls)
            for i, c in enumerate(plan["clips"])
        ]
        session = {
            "version": 1,
            "title": plan.get("title") or path.stem,
            "duration": plan["duration"],
            "clips": clips,
            "controls": controls,
            "transitions": plan.get("transitions", []),
        }
        (out / "performance.json").write_text(json.dumps(session, allow_nan=False))
        subprocess.run(["node", BOOTH / "dist/render.cjs", out], check=True)
        raw = out / "mix.f32"
        if raw.stat().st_size != frames(plan["duration"]) * 8:
            raise ValueError("Unexpected mix length")
        wav = Path(temp) / "mix.wav"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-f",
                "f32le",
                "-ar",
                str(RATE),
                "-ac",
                "2",
                "-i",
                raw,
                "-c:a",
                "pcm_f32le",
                "-rf64",
                "auto",
                wav,
            ],
            check=True,
        )
        raw.unlink()
        subprocess.run(
            [
                sys.executable,
                "-B",
                Path(__file__).with_name("master_audio.py"),
                wav,
                out / "session.mp3",
                "--plan",
                path,
            ],
            check=True,
        )
        manifest = out / "performance.json"
        session = json.loads(manifest.read_text())
        session["masterSha256"] = digest_file(out / "session.mp3")
        manifest.write_text(json.dumps(session, allow_nan=False))
        package(out, portable)
        out.rename(destination)
    print(destination / "Cabina.html")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument(
        "--portable",
        action="store_true",
        help="Embed master and all channels for a short performance",
    )
    args = parser.parse_args()
    if not (BOOTH / "dist/template.html").is_file():
        parser.error("Build the booth first. See references/booth.md")
    export(args.plan.resolve(), args.destination.resolve(), args.portable)
