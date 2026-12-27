#!/usr/bin/env python3
"""Lane guidance: tests for turn lanes and the lane strip (parts: tests)."""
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
