#!/usr/bin/env python3
"""Verify the published mapping document and representative source images."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urljoin
import hashlib
import json
import os
import re
import time

package = Path(__file__).resolve().parent
manifest = json.loads((package / "manifest.json").read_text())
base = os.environ["SOMASS_PAGES_URL"].rstrip("/") + "/"
page_url = urljoin(base, "sofa/fabric-mapping.html")
expected = manifest["files"][0]["sha256"]
page = None
for attempt in range(8):
    try:
        with urlopen(Request(page_url + "?verify=" + expected[:16], headers={"Cache-Control": "no-cache"}), timeout=15) as response:
            body = response.read()
        if hashlib.sha256(body).hexdigest() == expected:
            page = body.decode("utf-8")
            break
    except Exception:
        pass
    if attempt < 7:
        time.sleep(4)
if page is None:
    raise RuntimeError("Published mapping page does not match the verified source")
match = re.search(r'<script id="so-mass-data" type="application/json">(.*?)</script>', page, re.S)
data = json.loads(match.group(1))
images = []
for family in data["families"]:
    material = next(m for m in data["materials"] if m["family"] == family["id"])
    images += [material["swatch"], material["actual"]]
def check_image(value):
    url = urljoin(base, value) if value.startswith("/") else urljoin(base + "sofa/", value)
    with urlopen(Request(url, method="HEAD"), timeout=20) as response:
        if response.status != 200 or not response.headers.get("Content-Type", "").startswith("image/"):
            raise RuntimeError("Published image is unavailable: " + url)
    return url
with ThreadPoolExecutor(max_workers=4) as pool:
    verified = list(pool.map(check_image, images))
print(json.dumps({"pass": True, "url": page_url, "documentSHA256": expected,
    "colours": len(data["materials"]), "families": len(data["families"]),
    "representativeImagesVerified": len(verified)}, sort_keys=True))

