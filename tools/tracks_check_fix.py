#!/usr/bin/env python3
"""4WD track check: same direction only, minor roads only."""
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
