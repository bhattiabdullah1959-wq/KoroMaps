#!/usr/bin/env python3
"""Road groups on each route span (network, fastgraph, transit)."""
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
