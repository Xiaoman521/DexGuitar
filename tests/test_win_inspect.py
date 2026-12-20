import json
import math
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "desktop" / "windows" / "inspect_media.py"


class WindowsMediaInspectorTests(unittest.TestCase):
    def test_motion_times_detects_energy_transient(self):
        sys.path.insert(0, str(SCRIPT.parent))
        import inspect_media

        # 2.0s of 24kHz mono PCM with low background floor and a loud burst at 1.2s.
        samples = [10] * 48000
        for i in range(28800, 29280):
            samples[i] = int(20000 * math.sin(2 * math.pi * 440 * i / 24000))
        pcm = struct.pack(f"<{len(samples)}h", *samples)
        times = inspect_media.motion_times_from_pcm(pcm, 2.0)
        self.assertTrue(times, "Expected motion timestamps around transient")
        self.assertTrue(any(1.1 <= t <= 1.3 for t in times), times)

    @unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"), "ffmpeg/ffprobe not installed")
    def test_inspect_and_excerpt_with_ffmpeg(self):
        with tempfile.TemporaryDirectory(prefix="dg-win-inspect-") as tmp:
            work = Path(tmp)
            clip = work / "clip.mp4"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error",
                    "-f", "lavfi", "-i", "color=c=black:s=320x240:d=2",
                    "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac",
                    str(clip),
                ],
                check=True,
            )
            out = work / "inspect"
            proc = subprocess.run([sys.executable, str(SCRIPT), str(clip), str(out)], capture_output=True, text=True, check=True)
            meta = json.loads(proc.stdout)
            self.assertGreater(meta["duration"], 1.8)
            self.assertGreaterEqual(len(meta["frames"]), 3)
            self.assertTrue((out / "audio.pcm").is_file())
            self.assertTrue((out / "frame-0.jpg").is_file())

            ex = work / "ex"
            subprocess.run([sys.executable, str(SCRIPT), str(clip), str(ex), "--excerpt", "200", "1500"], check=True)
            self.assertTrue((ex / "excerpt.mp4").is_file())


if __name__ == "__main__":
    unittest.main()
