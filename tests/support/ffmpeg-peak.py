#!/usr/bin/env python3
"""Run the real ffmpeg or ffprobe and record its peak resident set."""

import os
import sys
import subprocess
import time
from pathlib import Path

name = Path(sys.argv[0]).name
real = os.environ["REAL_FFMPEG"] if name == "ffmpeg" else os.environ["REAL_FFPROBE"]
proc = subprocess.Popen([real, *sys.argv[1:]])
peak = 0
while True:
    try:
        status = Path(f"/proc/{proc.pid}/status").read_text()
    except FileNotFoundError:
        status = ""
    for line in status.splitlines():
        if line.startswith("VmHWM:"):
            peak = max(peak, int(line.split()[1]))
    if proc.poll() is not None:
        break
    time.sleep(0.001)
code = proc.wait()
peak_file = Path(os.environ["FFMPEG_PEAK_FILE"])
previous = 0
if peak_file.exists():
    raw = peak_file.read_text().strip()
    if raw:
        previous = int(raw)
peak_file.write_text(str(max(previous, peak)))
raise SystemExit(code)
