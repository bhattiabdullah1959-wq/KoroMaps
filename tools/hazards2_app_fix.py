#!/usr/bin/env python3
"""One-off: Find a new way passes the avoid point as a [lng, lat] pair."""
import base64
import gzip
import subprocess
import sys

# gzip + base64 of the git patch.
PATCH = (
    "H4sIACGiMGsC/42RzWoCMRSF9/MUZ9GFMs7411Y6UlCQ0kK1oNBFRTRmMjZ0mkhyxx8GoU/TB+uTNP7VQhc1m5zcnC+XcxPLJEEQ"
    "zCSBlXkqhaKyNbxsuRFC2XKXzQc7GZJdYfqvxZMqFivUanzaEDwM47h+Vb+JUa1Uri8vvSAIzujj+b5/Tq9WC0G1Wm+UGvAPuyuJ"
    "1VwbQpIpTlIr/DCFHJYYCWwiHGSE/dVgXy8i97BdVlCPLXqaJBeFyaPWb1LNkGgDhiVbgxmdqRj0KnCRp2wq0s3Xx+ek2NzjZNbH"
    "lwCulSUYYbOUcAu2ZHJ75Czld0a/F4aJXIWpmpWwE4xGJQcHBxpzLRXZCMMczhQ5chtvDzjzqcAIm1HJ8/+Aw9/IyT1y5qMXhsUy"
    "s90I9+2Xdr8zbj8/PXTG3SPq4scn++aYE1Bs0RduGOTm0xdJyDNj3Ke5nAlLrWh6340HNlhhAgAA"
)

patch = gzip.decompress(base64.b64decode(PATCH))
res = subprocess.run(["git", "apply", "--whitespace=nowarn", "-"], input=patch)
if res.returncode != 0:
    sys.exit(res.returncode)
print("applied")
