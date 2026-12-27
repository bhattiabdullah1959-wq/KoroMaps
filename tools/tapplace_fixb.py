#!/usr/bin/env python3
"""Corrects one wrong character in tools/tapplace_b_fix.py fetched from main, then checks its SHA-256."""
import hashlib
import urllib.request
from pathlib import Path

URL = "https://raw.githubusercontent.com/bhattiabdullah1959-wq/KoroMaps/main/tools/tapplace_b_fix.py"
WANT = "54e7f28efeebbf21fcfa73fac3f6a46df93226e1f1661255473a79b933794625"
s = urllib.request.urlopen(URL, timeout=30).read().decode("utf-8")
fixed = s[:1418] + "R" + s[1419:]
if hashlib.sha256(fixed.encode("utf-8")).hexdigest() != WANT:
    raise SystemExit("helper B is not the expected text")
Path("tools/tapplace_b_fix.py").write_text(fixed, encoding="utf-8")
print("corrected")
