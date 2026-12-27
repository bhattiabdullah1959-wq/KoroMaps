#!/usr/bin/env python3
"""Speed-scaled spoken bands: bands follow the device speed, else the posted limit, else 500/150/40 m."""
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
