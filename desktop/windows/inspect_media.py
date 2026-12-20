"""Windows media inspector matching desktop/macos/Inspect.swift using bundled FFmpeg."""
from __future__ import annotations

import json
import math
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


def fail(message: str) -> None:
    sys.stderr.write(message + "\n")
    raise SystemExit(2)


def tool(name: str) -> str:
    exe = f"{name}.exe" if os.name == "nt" else name
    for folder in (ROOT / "out", ROOT, ROOT / "ffmpeg" / "bin"):
        candidate = folder / exe
        if candidate.is_file():
            return str(candidate)
    found = shutil.which(name)
    if found:
        return found
    fail(f"Missing media tool: {name}")


def run_cmd(cmd: list[str], timeout: int = 120) -> subprocess.CompletedProcess[bytes]:
    return subprocess.run(
        cmd,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        timeout=timeout,
        creationflags=NO_WINDOW,
    )


def probe(video: Path) -> tuple[float, bool, bool]:
    ffprobe = tool("ffprobe")
    proc = run_cmd(
        [
            ffprobe,
            "-v",
            "error",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(video),
        ],
        timeout=30,
    )
    if proc.returncode:
        fail("Check media duration and audio track.")
    info = json.loads(proc.stdout.decode("utf-8", errors="replace"))
    streams = info.get("streams", [])
    has_video = any(s.get("codec_type") == "video" for s in streams)
    has_audio = any(s.get("codec_type") == "audio" for s in streams)
    raw_dur = info.get("format", {}).get("duration")
    if raw_dur is None:
        for s in streams:
            if s.get("duration") is not None:
                raw_dur = s["duration"]
                break
    try:
        total = float(raw_dur)
    except (TypeError, ValueError):
        total = 0.0
    return total, has_video, has_audio


def motion_times_from_pcm(pcm_bytes: bytes, seconds: float) -> list[float]:
    sample_count = len(pcm_bytes) // 2
    blocks = sample_count // 240
    if blocks < 16:
        return []
    regions = min(3, max(1, int(seconds)))
    samples = struct.unpack(f"<{sample_count}h", pcm_bytes[: sample_count * 2])
    times: list[float] = []
    for region in range(regions):
        best = 0
        peak = 0
        previous = 0
        start_b = region * blocks // regions
        end_b = (region + 1) * blocks // regions
        for j in range(start_b, end_b):
            chunk = samples[j * 240 : (j + 1) * 240]
            energy = sum(abs(v) for v in chunk)
            if previous > 0 and j >= 7 and j + 7 < blocks and energy - previous > best:
                best = energy - previous
                peak = j
            previous = energy
        if best > 0:
            for offset in (-6, 0, 6):
                times.append((peak + offset) / 100.0)
    return times


def main(argv: list[str]) -> None:
    args = argv[1:]
    backing = len(args) == 3 and args[2] == "--backing"
    preview = len(args) in (4, 6) and args[2] == "--identify"
    reference = len(args) == 5 and args[2] == "--reference"
    excerpt = reference or (len(args) == 5 and args[2] == "--excerpt")
    ranged = excerpt or (preview and len(args) == 6)
    classify = preview or (len(args) == 4 and args[2] == "--classify")

    if not (len(args) == 2 or backing or classify or excerpt):
        fail("Expected media and output directory")

    video = Path(args[0])
    out = Path(args[1])
    out.mkdir(parents=True, exist_ok=True)

    total, has_video, has_audio = probe(video)
    max_total = 300.05 if (backing or ranged) else 30.05
    if not (math.isfinite(total) and 0.15 < total <= max_total and has_audio and (backing or has_video)):
        fail("Check media duration and audio track.")

    start_sec = 0.0
    end_sec = total
    if ranged:
        try:
            start_ms = int(args[-2])
            end_ms = int(args[-1])
        except ValueError:
            fail("Invalid lesson interval")
        max_span = 300000 if reference else 30000
        if not (
            0 <= start_ms < end_ms <= 300050
            and 200 <= (end_ms - start_ms) <= max_span
            and float(end_ms) <= total * 1000.0 + 1.0
        ):
            fail("Invalid lesson interval")
        start_sec = start_ms / 1000.0
        end_sec = min(total, end_ms / 1000.0)

    seconds = end_sec - start_sec
    ffmpeg = tool("ffmpeg")

    if excerpt:
        output = out / "excerpt.mp4"
        cmd = [
            ffmpeg,
            "-y",
            "-v",
            "error",
            "-ss",
            f"{start_sec:.3f}",
            "-i",
            str(video),
            "-t",
            f"{seconds:.3f}",
            "-map",
            "0:v:0",
            "-map",
            "0:a:0",
        ]
        if reference:
            cmd += [
                "-vf",
                "scale='min(1280,iw)':'min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "26",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
            ]
        else:
            cmd += [
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-crf",
                "20",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
            ]
        cmd += ["-movflags", "+faststart", str(output)]
        proc = run_cmd(cmd, timeout=180 if reference else 120)
        if proc.returncode or not output.is_file():
            fail("Cannot export video")
        out_dur, out_v, out_a = probe(output)
        max_out = 300.05 if reference else 30.05
        if not (abs(out_dur - seconds) <= 0.12 and out_dur <= max_out and out_v and out_a):
            fail("Invalid exported interval")
        return

    motion_times: list[float] = []
    if not preview:
        rate = 44100 if backing else 24000
        channels = 2 if backing else 1
        pcm_path = out / "audio.pcm"
        proc = run_cmd(
            [
                ffmpeg,
                "-y",
                "-v",
                "error",
                "-i",
                str(video),
                "-vn",
                "-ac",
                str(channels),
                "-ar",
                str(rate),
                "-f",
                "s16le",
                "-acodec",
                "pcm_s16le",
                str(pcm_path),
            ],
            timeout=60,
        )
        if proc.returncode or not pcm_path.is_file() or pcm_path.stat().st_size == 0:
            fail("Cannot decode audio")
        if not backing:
            motion_times = motion_times_from_pcm(pcm_path.read_bytes(), seconds)

    if backing:
        return

    count = min(15, max(3, int(math.ceil(seconds * 1.5))))
    views = [start_sec + (i + 0.18) * seconds / float(count) for i in range(count)]
    targets = sorted(views + motion_times)
    stamps: list[float] = []

    for at in targets:
        if at < start_sec or at > end_sec:
            continue
        if stamps and abs(at - stamps[-1]) < 0.018:
            continue
        if not preview:
            frame_path = out / f"frame-{len(stamps)}.jpg"
            proc = run_cmd(
                [
                    ffmpeg,
                    "-y",
                    "-v",
                    "error",
                    "-ss",
                    f"{at:.3f}",
                    "-i",
                    str(video),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease",
                    "-q:v",
                    "4",
                    str(frame_path),
                ],
                timeout=20,
            )
            if proc.returncode or not frame_path.is_file() or frame_path.stat().st_size == 0:
                continue
        stamps.append(round(at, 4))

    if not stamps:
        fail("Video decoding failed")

    meta = {"duration": seconds, "frames": stamps, "guitarScores": []}
    sys.stdout.write(json.dumps(meta))


if __name__ == "__main__":
    main(sys.argv)
