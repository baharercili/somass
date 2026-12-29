#!/usr/bin/env python3
"""Apply reviewed group rotation and wall-height code after prior planner overlays."""
import argparse
import hashlib
import json
from pathlib import Path

ALLOWED = {'app.js', 'editor/index.html', 'wall-height.css', 'editor/multiselect.js', 'editor/multiselect.css', 'wall-height-core.js', 'editor/multiselect-core.js', 'design-materials.js', 'space-3d.js', 'wall-height.js', 'view/index.html', 'customer-share.js', 'decor-elements.js'}
ROOT = Path(__file__).resolve().parent

def sha(data):
    return hashlib.sha256(data).hexdigest()

def no_links(root, relative):
    path = root
    if root.is_symlink():
        raise ValueError('Symlink root is not allowed')
    for component in Path(relative).parts:
        path = path / component
        if path.is_symlink():
            raise ValueError('Symlink is not allowed: ' + relative)
    return path

def apply(site):
    site = Path(site)
    if not site.is_dir() or site.is_symlink():
        raise ValueError('An existing assembled site directory is required')
    manifest = json.loads((ROOT / 'manifest.json').read_text())
    entries = manifest.get('files', [])
    if manifest.get('schemaVersion') != 1 or len(entries) != len(ALLOWED) or {e['path'] for e in entries} != ALLOWED:
        raise ValueError('Unexpected planner extension files')
    writes = []
    for entry in entries:
        name = entry['path']
        payload = no_links(ROOT / 'files', name).read_bytes()
        payload.decode('utf-8')
        if len(payload) != entry['bytes'] or sha(payload) != entry['sha256'] or len(payload) > 100000:
            raise ValueError('Planner extension checksum differs: ' + name)
        target = no_links(site, name)
        current = sha(target.read_bytes()) if target.exists() else None
        if current not in (entry['baseSha256'], entry['sha256']):
            raise ValueError('Existing planner source changed: ' + name)
        writes.append((target, payload))
    # Preflight every file before any write; other pages, plans and SOFF assets
    # are never opened for writing.
    for target, payload in writes:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(payload)
    print(json.dumps({'passed': True, 'plannerFiles': len(writes),
                      'existingPlansAndCataloguesChanged': False}))

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--site', required=True, type=Path)
    apply(parser.parse_args().site)
