"""Exercise the additional preset mechanisms with real SimEngine contact reports."""

import subprocess
from pathlib import Path


def test_extension_contacts():
    subprocess.run(
        ["node", "--test", "tests/extension-contacts.mjs"],
        cwd=Path(__file__).resolve().parents[1],
        check=True,
        timeout=60,
    )
