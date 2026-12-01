"""Keep immutable historical 216-08 independent of later fabric-mapping edits.

The historical snapshot exists only during assembly. The independent mapping
restore must run after all newer catalogue restores and owns the deployed page.
"""
from pathlib import Path
import argparse
import hashlib
import json
import os

SNAPSHOT_BYTES = 611084
SNAPSHOT_SHA = '3e2180cfa5f5bc504b78256109de23dc2f4ea0c36d546a01ff830d6600403768'
PRE_MAIN, PRE_SOFA = 998228563, 649055027
POST_MAIN, POST_SOFA = 998840782, 649667246
SCOPE_MAIN, SCOPE_SOFA = 998229698, 649056162

def digest(data):
    return hashlib.sha256(data).hexdigest()

def size(root):
    return sum(p.stat().st_size for p in root.rglob('*') if p.is_file())

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--phase', choices=['before', 'after', 'owner-after'], required=True)
    parser.add_argument('--site', type=Path, required=True)
    parser.add_argument('--local-sofa-fixture', action='store_true')
    parser.add_argument('--owner-baseline-manifest', type=Path)
    args = parser.parse_args()
    folder = Path(__file__).resolve().parent
    site = args.site.resolve()
    assert not folder.is_relative_to(site), 'Build receipt must stay outside the website'
    target = site / 'sofa/fabric-mapping.html'
    receipt = folder / '.mapping-build-snapshot-receipt.json'
    gallery = site / 'sofa/assets/product-studio-v178/gallery-index.json'
    assert gallery.is_file() and not gallery.is_symlink()
    if args.phase == 'owner-after':
        assert not receipt.exists()
        if args.owner_baseline_manifest:
            assert args.local_sofa_fixture, 'Production owner contract has one fixed repository path'
            owner_manifest = args.owner_baseline_manifest.resolve()
        else:
            owner_manifest = folder.parents[1] / 'fabric-mapping-v1/baseline-manifest.json'
        owner = json.loads(owner_manifest.read_bytes())
        assert owner['sourceCommit'] == 'b1d6af22a36fc56441888bfc992dcc38c2a044c3'
        assert len(owner['files']) == 1
        record = owner['files'][0]
        assert record['path'] == 'fabric-mapping.html'
        assert record['bytes'] == SNAPSHOT_BYTES and record['sha256'] == SNAPSHOT_SHA
        source = owner_manifest.parent / 'baseline/fabric-mapping.html'
        assert source.is_file() and not source.is_symlink()
        assert source.stat().st_size == SNAPSHOT_BYTES and digest(source.read_bytes()) == SNAPSHOT_SHA
        assert size(site) == (POST_SOFA if args.local_sofa_fixture else POST_MAIN)
        assert target.is_file() and not target.is_symlink()
        data = target.read_bytes()
        assert len(data) == SNAPSHOT_BYTES and digest(data) == SNAPSHOT_SHA
        gallery_before = digest(gallery.read_bytes())
        target.unlink()  # Exact owner-staged historical snapshot, after unchanged 216-08 verification.
        assert digest(gallery.read_bytes()) == gallery_before
        assert size(site) == (SCOPE_SOFA if args.local_sofa_fixture else SCOPE_MAIN)
        result = {'phase': 'owner-after', 'ownerHistoricalBaselineVerified': True,
            'historicalSnapshotRemovedFromBuildScope': True,
            'currentIndependentMappingRestoreStillRequired': True}
    elif args.phase == 'before':
        assert not target.exists() and not target.is_symlink()
        assert not receipt.exists()
        expected = PRE_SOFA if args.local_sofa_fixture else PRE_MAIN
        assert size(site) == expected
        snapshot = folder / 'fabric-mapping-b1d6.html'
        assert snapshot.is_file() and not snapshot.is_symlink()
        data = snapshot.read_bytes()
        assert len(data) == SNAPSHOT_BYTES and digest(data) == SNAPSHOT_SHA
        temp = target.with_name('.mapping-compatibility-tmp')
        assert not temp.exists()
        temp.write_bytes(data)
        os.replace(temp, target)
        receipt.write_text(json.dumps({'site': str(site), 'localFixture': args.local_sofa_fixture,
            'snapshotSHA256': SNAPSHOT_SHA, 'gallerySHA256': digest(gallery.read_bytes())}) + '\n')
        assert size(site) == expected + SNAPSHOT_BYTES
        result = {'phase': 'before', 'historicalSnapshotSeeded': True}
    else:
        assert receipt.is_file()
        recorded = json.loads(receipt.read_bytes())
        assert recorded['site'] == str(site) and recorded['localFixture'] == args.local_sofa_fixture
        assert recorded['snapshotSHA256'] == SNAPSHOT_SHA
        assert digest(gallery.read_bytes()) == recorded['gallerySHA256']
        expected = POST_SOFA if args.local_sofa_fixture else POST_MAIN
        assert size(site) == expected
        assert target.is_file() and not target.is_symlink()
        data = target.read_bytes()
        assert len(data) == SNAPSHOT_BYTES and digest(data) == SNAPSHOT_SHA
        target.unlink()  # Only the exact snapshot created by this helper in this build.
        receipt.unlink()
        assert size(site) == (SCOPE_SOFA if args.local_sofa_fixture else SCOPE_MAIN)
        result = {'phase': 'after', 'historicalSnapshotRemovedFromBuildScope': True,
            'currentIndependentMappingRestoreStillRequired': True}
    assert size(site) < 1_000_000_000
    print(json.dumps({'pass': True, **result, 'historical21608Unchanged': True,
        'catalogueAndOriginalMediaUnchanged': True, 'actualFixtureBytes': size(site)}, sort_keys=True))

if __name__ == '__main__':
    main()
