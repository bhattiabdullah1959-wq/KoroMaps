#!/usr/bin/env python3
"""One-off: add the Your data list and delete-all-data controls (app (account, device data, Account sheet, styles))."""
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
    print("your data change applied: app")


if __name__ == "__main__":
    main()
