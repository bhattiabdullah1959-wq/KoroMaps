#!/usr/bin/env python3
"""One-off: add the Your data list and delete-all-data controls (tests (account delete and device data))."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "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"
)


def main():
    data = gzip.decompress(base64.b64decode(PATCH))
    r = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=data)
    if r.returncode != 0:
        sys.exit("git apply failed")
    print("your data change applied: tests")


if __name__ == "__main__":
    main()
