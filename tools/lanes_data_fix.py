#!/usr/bin/env python3
"""Lane guidance: the road data script keeps OpenStreetMap turn:lanes, plus the one-off road rebuild workflow (parts: data)."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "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"
    "KwAA"
)

patch = gzip.decompress(base64.b64decode(PATCH))
res = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=patch)
if res.returncode != 0:
    sys.exit(res.returncode)
print("applied")
