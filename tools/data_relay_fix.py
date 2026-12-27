#!/usr/bin/env python3
"""One-off: add the Your data list and delete-all-data controls (relay (account delete endpoint, friends and push cleanup))."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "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"
    "cD0nyVUaAAA="
)


def main():
    data = gzip.decompress(base64.b64decode(PATCH))
    r = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=data)
    if r.returncode != 0:
        sys.exit("git apply failed")
    print("your data change applied: relay")


if __name__ == "__main__":
    main()
