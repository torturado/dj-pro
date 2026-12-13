"""Scan decoded audio and compare the delivered file to a cue plan."""

import argparse
import json
import re
import subprocess
from collections import Counter
from pathlib import Path

import numpy as np
from audio import RATE, db, decoder, emit, frames, info


def ebu(path):
    command = [
        "ffmpeg",
        "-v",
        "info",
        "-nostats",
        "-nostdin",
        "-xerror",
        "-i",
        str(path.resolve()),
        "-map",
        "0:a:0",
        "-af",
        "ebur128=peak=true:framelog=verbose",
        "-f",
        "null",
        "-",
    ]
    log = subprocess.run(command, check=True, capture_output=True, text=True).stderr
    summary = log.rsplit("Summary:", 1)[-1]
    result = {}
    for field, label in [("lufs", "I"), ("lra_lu", "LRA"), ("true_peak_dbtp", "Peak")]:
        value = float(re.search(rf"\b{label}:\s+([-+.\dinf]+)", summary)[1])
        result[field] = value if np.isfinite(value) else None
    return result


def spans(times, step=1):
    groups = []
    for t in times:
        if groups and groups[-1][1] == t:
            groups[-1][1] += step
        else:
            groups.append([t, t + step])
    return groups


def scan(path):
    count = 0
    peak = 0
    levels, bass, losses, balance, highs, quiet = [], [], [], [], [], []
    with subprocess.Popen(decoder(path), stdout=subprocess.PIPE) as proc:
        while raw := proc.stdout.read(8 * RATE):
            y = np.frombuffer(raw, "<f4").reshape(-1, 2)
            if not np.isfinite(y).all():
                raise ValueError(f"Invalid decoded sample near {count / RATE}s")
            peak = max(peak, float(np.abs(y).max()))
            step = RATE // 4
            for i in range(0, len(y) - step + 1, step):
                if db(np.sqrt(np.mean(y[i : i + step] ** 2))) < -46:
                    quiet.append((count + i) / RATE)
            count += len(y)
            if len(y) < RATE // 2:
                continue
            rms = np.sqrt(np.mean(y**2))
            levels.append(db(rms))
            mid = y.mean(1)
            losses.append(
                db(np.sqrt(np.mean(mid**2)) / max(rms, 1e-8)) if rms > 0.001 else 0
            )
            balance.append(db(y[:, 0].std()) - db(y[:, 1].std()) if rms > 0.001 else 0)
            power = np.abs(np.fft.rfft(mid * np.hanning(len(mid)))) ** 2
            hz = np.fft.rfftfreq(len(mid), 1 / RATE)
            bass.append(
                db(
                    np.sqrt(power[(hz >= 35) & (hz <= 140)].sum() * 2 / 0.375)
                    / len(mid)
                )
            )
            highs.append(db(np.sqrt(power[hz > 13000].sum() / max(power.sum(), 1e-12))))
        if proc.wait():
            raise ValueError("Decode failed")
    if not levels or not peak:
        raise ValueError("Silent or too short")
    index = int(np.argmin(losses))
    bass_floor = np.percentile(bass, 75) - 12
    warnings = {
        "quiet_250ms_s": spans(quiet, 0.25),
        "mono_loss_over_3db_s": spans([i for i, x in enumerate(losses) if x < -3]),
        "balance_over_2db_s": spans([i for i, x in enumerate(balance) if abs(x) > 2]),
        "weak_highs_8s": [
            p
            for p in spans(
                [i for i, x in enumerate(highs) if x < -55 and levels[i] > -40]
            )
            if p[1] - p[0] >= 8
        ],
        "bass_breaks_8s": [
            p
            for p in spans([i for i, x in enumerate(bass) if x < bass_floor])
            if p[1] - p[0] >= 8
        ],
    }
    return (
        {
            "frames_at_44100": count,
            "duration_s": count / RATE,
            "peak_dbfs": db(peak),
            "worst_mono_db": losses[index],
            "worst_mono_at_s": index,
            "warnings": warnings,
        },
        levels,
        bass,
    )


def check_plan(report, chapters, plan, levels, bass):
    if frames(plan["duration"]) != report["frames_at_44100"]:
        report["errors"].append("duration")
    if "chapters" in plan:
        expected = plan["chapters"]
        if len(chapters) != len(expected):
            report["errors"].append("chapter_count")
        for i, (row, (at, title)) in enumerate(zip(chapters, expected)):
            end = expected[i + 1][0] if i + 1 < len(expected) else plan["duration"]
            if (
                abs(float(row["start_time"]) - at) > 0.002
                or abs(float(row["end_time"]) - end) > 0.002
                or row.get("tags", {}).get("title") != title
            ):
                report["errors"].append(f"chapter_{i + 1}")
    transitions = plan.get("transitions", [])
    report["bars"] = dict(
        Counter(str(row["bars"]) for row in transitions if "bars" in row)
    )
    report["techniques"] = dict(Counter(row["technique"] for row in transitions))
    report["crossings"] = []
    for cue in transitions:
        if not 0 <= cue["at"] < plan["duration"]:
            raise ValueError("Transition outside audio")
        at = min(round(cue["at"]), len(levels) - 1)
        around = levels[max(0, at - 2) : at + 3]
        row = {"at_s": cue["at"], "min_rms_db": min(around)}
        if 4 <= at <= len(levels) - 4:
            row["bass_delta_db"] = round(
                float(np.median(bass[at : at + 4]) - np.median(bass[at - 4 : at])), 1
            )
        report["crossings"].append(row)
    for field in ("bars", "techniques"):
        observations = sum(report[field].values())
        if observations >= 4 and max(report[field].values()) >= 0.7 * observations:
            report["warnings"][f"repeated_{field}"] = True


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("file", type=Path)
parser.add_argument("--plan", type=Path)
args = parser.parse_args()
data = info(args.file)
stream = data["streams"][0]
report, levels, bass = scan(args.file)
report.update(ebu(args.file))
report["errors"] = []
report["format"] = {
    key: stream.get(key)
    for key in ("codec_name", "channels", "sample_rate", "bit_rate")
}
report["chapters"] = len(data.get("chapters", []))
if report["true_peak_dbtp"] is None or report["true_peak_dbtp"] >= 0:
    report["errors"].append("true_peak")
if args.plan:
    check_plan(
        report,
        data.get("chapters", []),
        json.loads(args.plan.read_text()),
        levels,
        bass,
    )
emit(report)
if report["errors"]:
    raise SystemExit(1)
