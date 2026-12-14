"""Content-verified DJM-V10 and CDJ-3000 panel sources."""

import hashlib
import os
import subprocess
import tempfile
from pathlib import Path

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


def digest_file(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def original_photo(device):
    path, digest = PHOTOS[device]
    cache = Path.home() / ".local/share/dj-pro/panels"
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / f"{digest}.original"
    if not target.is_file() or digest_file(target) != digest:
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
            if digest_file(raw) != digest:
                raise ValueError(
                    f"Check the {device} panel image against the control map"
                )
            os.replace(raw, target)
    return target
