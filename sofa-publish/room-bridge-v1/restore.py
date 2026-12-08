#!/usr/bin/env python3
"""Five-text-file Room Planner bridge after the immutable v220 Sofa release."""
from pathlib import Path, PurePosixPath
import argparse
import hashlib
import json
import os
import tempfile

REVISION = 'room-bridge-1'
ALLOWED = {'index.html', 'room-state.js', 'room-export.html', 'room-export.js', 'room-placement.js'}
COUNTS = {'layouts': 100, 'products': 753, 'photos': 3469, 'studioSets': 14}
PREDECESSOR_MANIFEST_SHA256 = 'f8ab7bba358bfa304c422b959143e5150e51422ec583d7797caeff49a62f46ea'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':')).encode()


def safe(name):
    if not isinstance(name, str):
        raise ValueError('Publication path must be text')
    path = PurePosixPath(name)
    if not name or path.is_absolute() or path.as_posix() != name or '..' in path.parts or '.git' in path.parts or chr(92) in name:
        raise ValueError('Unsafe publication path')
    return Path(*path.parts)


def pin(file):
    if file.is_symlink() or not file.is_file():
        raise ValueError('Unsafe or missing publication file: ' + str(file))
    data = file.read_bytes()
    return {'bytes': len(data), 'sha256': sha(data)}


def inventory(root):
    if root.is_symlink() or not root.is_dir():
        raise ValueError('Unsafe or missing publication root')
    result = {}
    for file in sorted(root.rglob('*')):
        if file.is_symlink():
            raise ValueError('Symlink in publication target')
        if file.is_file():
            result[file.relative_to(root).as_posix()] = pin(file)
    return result


def contract(package):
    package = Path(package)
    if package.is_symlink() or not package.is_dir() or (package / 'files').is_symlink():
        raise ValueError('Unsafe bridge package')
    manifest_file = package / 'manifest.json'
    pin(manifest_file)
    manifest = json.loads(manifest_file.read_bytes())
    if manifest.get('schemaVersion') != 1 or manifest.get('revision') != REVISION or manifest.get('scope') != 'main':
        raise ValueError('Wrong Room Planner bridge release scope')
    if not manifest.get('publicationAuthorized') or not manifest.get('independentReviewAccepted'):
        raise ValueError('Reviewed bridge publication required')
    if manifest.get('maximumSiteBytes') != 1_000_000_000:
        raise ValueError('Fixed 1GB website byte limit differs')
    if manifest.get('catalogueStatePreserved') != COUNTS or not manifest.get('preserveAllNonChangedFiles'):
        raise ValueError('Catalogue preservation contract differs')
    predecessor = package.parent / 'clean-orders-v220-01' / 'manifest.json'
    predecessor_pin = pin(predecessor)
    if predecessor_pin['sha256'] != PREDECESSOR_MANIFEST_SHA256 or manifest.get('predecessorManifestSHA256') != PREDECESSOR_MANIFEST_SHA256:
        raise ValueError('Immutable v220 predecessor manifest differs')
    previous = json.loads(predecessor.read_bytes())
    if previous.get('revision') != '220-01' or previous.get('scope') != 'main':
        raise ValueError('Wrong predecessor release')
    base = previous['finalFiles']
    final = dict(base)
    records = manifest.get('files', [])
    if len(records) != 5 or set(manifest.get('changedSiteFiles', [])) != ALLOWED or {row['path'] for row in records} != ALLOWED:
        raise ValueError('Five-file bridge scope differs')
    payload = {}
    for row in records:
        name = row['path']
        source = package / 'files' / safe(name)
        if pin(source) != {'bytes': row['bytes'], 'sha256': row['sha256']}:
            raise ValueError('Bridge payload differs: ' + name)
        if row.get('expectedBase') != base.get(name):
            raise ValueError('Bridge predecessor differs: ' + name)
        payload[name] = source.read_bytes()
        final[name] = {'bytes': row['bytes'], 'sha256': row['sha256']}
    protected = {name: row for name, row in base.items() if name not in ALLOWED}
    if len(protected) != manifest.get('protectedFileCount') or sha(canonical(protected)) != manifest.get('protectedInventorySHA256'):
        raise ValueError('Protected Sofa inventory differs')
    delta = sum(row['bytes'] - base.get(row['path'], {}).get('bytes', 0) for row in records)
    if manifest.get('previousVerifiedFullSiteBytes') != previous['predictedFullSiteBytes'] or delta != manifest.get('expectedSiteByteDelta'):
        raise ValueError('Bridge website byte baseline differs')
    if manifest['previousVerifiedFullSiteBytes'] + delta != manifest.get('predictedFullSiteBytes') or manifest['predictedFullSiteBytes'] >= manifest['maximumSiteBytes']:
        raise ValueError('Bridge website byte guard differs')
    if len(final) != manifest.get('finalSofaFileCount') or sum(row['bytes'] for row in final.values()) != manifest.get('finalSofaBytes'):
        raise ValueError('Bridge final Sofa inventory size differs')
    return manifest, base, final, protected, payload


def restore(package, site, local_preview=False):
    manifest, base, final, protected, payload = contract(package)
    site = Path(site)
    sofa = site / 'sofa'
    current = inventory(sofa)
    outside_before = {name: row for name, row in inventory(site).items() if not name.startswith('sofa/')}
    before = sum(row['bytes'] for row in current.values()) + sum(row['bytes'] for row in outside_before.values())
    if before >= manifest['maximumSiteBytes']:
        raise ValueError('Website byte limit exceeded')
    if current == final:
        if not local_preview and before != manifest['predictedFullSiteBytes']:
            raise ValueError('Already-applied bridge website byte baseline differs')
        return {'pass': True, 'alreadyApplied': True, 'revision': REVISION, 'localPreviewOnly': local_preview, 'fullSiteBytes': before, 'candidateHashesVerified': 5}
    if current != base:
        raise ValueError('Complete Sofa predecessor differs; rebase required before any write')
    if not local_preview and before != manifest['previousVerifiedFullSiteBytes']:
        raise ValueError('Full website byte baseline differs; rebase required before any write')
    delta = manifest['expectedSiteByteDelta']
    if before + delta >= manifest['maximumSiteBytes']:
        raise ValueError('Website byte limit exceeded')
    # Replace directory entries so inherited hardlinked assets are never mutated.
    for name, data in payload.items():
        target = sofa / safe(name)
        with tempfile.NamedTemporaryFile(dir=target.parent, prefix='.room-bridge-', delete=False) as handle:
            handle.write(data)
            temporary = Path(handle.name)
        try:
            os.replace(temporary, target)
        finally:
            if temporary.exists():
                temporary.unlink()
    after = inventory(sofa)
    outside_after = {name: row for name, row in inventory(site).items() if not name.startswith('sofa/')}
    if after != final or {name: row for name, row in after.items() if name not in ALLOWED} != protected:
        raise ValueError('Written Sofa bridge inventory differs')
    if outside_after != outside_before:
        raise ValueError('An unrelated website file changed')
    after_bytes = sum(row['bytes'] for row in after.values()) + sum(row['bytes'] for row in outside_after.values())
    if after_bytes != before + delta:
        raise ValueError('Written bridge website byte delta differs')
    return {'pass': True, 'revision': REVISION, 'localPreviewOnly': local_preview, 'changedSiteFiles': sorted(ALLOWED), 'protectedFilesExact': len(protected), 'outsideFilesPreserved': len(outside_after), 'siteByteDelta': delta, 'fullSiteBytes': after_bytes, 'candidateHashesVerified': 5, **COUNTS}


def restore_after(predecessor_restore, predecessor_package, package, site, local_preview=False):
    # Validate every payload and the pinned predecessor before the old stage writes.
    _, _, final, _, _ = contract(package)
    if inventory(Path(site) / 'sofa') == final:
        return restore(package, site, local_preview=local_preview)
    previous = predecessor_restore(predecessor_package, site, local_preview=local_preview)
    result = restore(package, site, local_preview=local_preview)
    result['predecessorRevision'] = previous['revision']
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--site', type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(restore(Path(__file__).resolve().parent, args.site.resolve()), sort_keys=True))
