#!/usr/bin/env python3
"""Map taps, part 1: place destinations and the click position on the map."""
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
