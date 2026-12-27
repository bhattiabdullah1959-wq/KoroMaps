#!/usr/bin/env python3
"""Lane guidance: the guidance banner shows the lane strip (parts: UI)."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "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"
)

patch = gzip.decompress(base64.b64decode(PATCH))
res = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=patch)
if res.returncode != 0:
    sys.exit(res.returncode)
print("applied")
