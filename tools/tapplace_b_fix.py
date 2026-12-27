#!/usr/bin/env python3
"""Map taps, part 2: tap a place name to plan, tap open ground to drop a pin, double click to go there."""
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
