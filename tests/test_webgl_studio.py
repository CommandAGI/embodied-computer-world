"""Offline renderer tests without a browser or network listener."""

import subprocess
from pathlib import Path


def test_webgl_studio_offline():
    subprocess.run(
        ["node", "--test", "tests/webgl_studio.mjs", "tests/polyhaven.mjs"],
        cwd=Path(__file__).resolve().parents[1],
        check=True,
        timeout=60,
    )
