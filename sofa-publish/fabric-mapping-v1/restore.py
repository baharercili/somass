#!/usr/bin/env python3
"""Add the SO-MASS colour mapping page beside the existing material gallery."""
from pathlib import Path
import argparse
import hashlib
import json
import os
import re
import tempfile

TARGET = "fabric-mapping.html"
MAX_SITE_BYTES = 1_000_000_000

def digest(data):
    return hashlib.sha256(data).hexdigest()

def read_payload(html):
    match = re.search(r'<script id="so-mass-data" type="application/json">(.*?)</script>', html, re.S)
    if not match:
        raise ValueError("Missing source-bound material data")
    return json.loads(match.group(1))

def restore(package, site, baseline=False):
    sofa = site / "sofa"
    if not sofa.is_dir() or not (sofa / "material-gallery.html").is_file():
        raise ValueError("The existing SO-MASS gallery must be assembled first")
    manifest_name = "baseline-manifest.json" if baseline else "manifest.json"
    manifest = json.loads((package / manifest_name).read_text())
    record = manifest["files"][0]
    if record["path"] != TARGET or len(manifest["files"]) != 1:
        raise ValueError("Only the new colour mapping page may be written")
    source = package / ("baseline" if baseline else "files") / TARGET
    if source.is_symlink():
        raise ValueError("Symlinked mapping source")
    data = source.read_bytes()
    if digest(data) != record["sha256"] or len(data) != record["bytes"]:
        raise ValueError("Mapping page integrity differs")
    parsed = read_payload(data.decode("utf-8"))
    materials = parsed["materials"]
    if len(materials) != 37 or len({m["id"] for m in materials}) != 37 or len(parsed["families"]) != 4:
        raise ValueError("Material inventory differs")
    if sum(len(m["views"]) for m in materials) != 1147:
        raise ValueError("Source view count differs")
    references = []
    for material in materials:
        references += [material["swatch"], material["actual"]]
        for view in material["views"]:
            references += [view["src"], view["thumb"]]
    local_references = set()
    for value in references:
        if value.startswith("assets/"):
            relative = Path(value)
            if ".." in relative.parts:
                raise ValueError("Unsafe source reference")
            resolved = sofa / relative
            if not resolved.is_file() or resolved.is_symlink():
                raise ValueError("Missing existing gallery asset: " + value)
            local_references.add(value)
        elif not value.startswith("/somass-room-planner/material-gallery-v179-cfd55e91db46/"):
            raise ValueError("Unexpected external gallery reference: " + value)
    target = sofa / TARGET
    if target.is_symlink():
        raise ValueError("Symlinked target")
    before = sum(p.stat().st_size for p in site.rglob("*") if p.is_file() and not p.is_symlink())
    delta = len(data) - (target.stat().st_size if target.exists() else 0)
    if before + delta >= MAX_SITE_BYTES:
        raise ValueError("Website exceeds the existing byte guard")
    gallery_hash = digest((sofa / "material-gallery.html").read_bytes())
    with tempfile.NamedTemporaryFile(dir=sofa, prefix=".fabric-mapping-", delete=False) as handle:
        staged = Path(handle.name)
        handle.write(data)
    os.replace(staged, target)
    if digest(target.read_bytes()) != record["sha256"]:
        raise ValueError("Written mapping page differs")
    if digest((sofa / "material-gallery.html").read_bytes()) != gallery_hash:
        raise ValueError("Existing material gallery was changed")
    print(json.dumps({"pass": True, "newPage": TARGET, "stage": "snapshot-baseline" if baseline else "consumer-interface", "colours": 37, "families": 4,
        "views": 1147, "localMediaReferencesVerified": len(local_references),
        "existingGalleryPreserved": True, "siteBytesAfter": before + delta}, sort_keys=True))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--site", type=Path, required=True)
    parser.add_argument("--baseline", action="store_true", help="Restore the approved interface expected by frozen catalogue packages")
    args = parser.parse_args()
    restore(Path(__file__).resolve().parent, args.site.resolve(), baseline=args.baseline)

