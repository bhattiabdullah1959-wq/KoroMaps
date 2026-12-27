#!/usr/bin/env python3
"""One-off: road report list in the drive plan, data list line and styles."""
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
