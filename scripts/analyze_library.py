"""Inventory a directory recursively. Preserve failures and count coverage."""

import argparse
import json
import subprocess
from pathlib import Path

from analyze_track import analyze
from audio import info

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument(
    "--deep", action="store_true", help="Run musical analysis on every file"
)
args = parser.parse_args()
if not args.directory.is_dir():
    parser.error("Expected a directory")
files = sorted(
    p
    for p in args.directory.rglob("*")
    if p.is_file()
    and p.suffix.lower()
    in [
        ".wav",
        ".flac",
        ".aiff",
        ".aif",
        ".m4a",
        ".aac",
        ".mp3",
        ".ogg",
        ".opus",
        ".wma",
        ".alac",
        ".mp4",
    ]
)
failed = 0
for path in files:
    try:
        if args.deep:
            row = analyze(path)
        else:
            data = info(path)
            row = {
                "file": str(path),
                "duration_s": data["format"].get("duration"),
                "tags": data["format"].get("tags"),
                "codec": data["streams"][0]["codec_name"],
            }
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        row = {"file": str(path), "error": str(error)}
        failed += 1
    print(json.dumps(row, ensure_ascii=False, allow_nan=False), flush=True)
print(
    json.dumps({"found": len(files), "failed": failed, "analyzed": len(files) - failed})
)
if failed or not files:
    raise SystemExit(1)
