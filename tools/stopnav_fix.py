#!/usr/bin/env python3
"""Stops in live guidance: pass a reached stop without routing back to it."""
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
