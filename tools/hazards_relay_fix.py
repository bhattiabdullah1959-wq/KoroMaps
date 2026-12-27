#!/usr/bin/env python3
"""One-off: relay road reports (relay/hazards.mjs and its routes in relay/server.mjs)."""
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
