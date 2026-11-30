from pathlib import Path, PurePosixPath
import argparse, hashlib, io, json, os, re, zipfile

sha = lambda b: hashlib.sha256(b).hexdigest()

def safe(name):
    p = PurePosixPath(name)
    assert name and not p.is_absolute() and p.as_posix() == name
    assert '..' not in p.parts and '.git' not in p.parts and chr(92) not in name
    return Path(*p.parts)

def total(root):
    return sum(p.stat().st_size for p in root.rglob('*') if p.is_file())

def names(root):
    return {p.relative_to(root).as_posix() for p in root.rglob('*') if p.is_file()}

def verify(root, records):
    for name, row in records.items():
        p = root / safe(name)
        assert p.is_file() and not p.is_symlink(), name
        b = p.read_bytes()
        assert len(b) == row['bytes'] and sha(b) == row['sha256'], name

def read_records(registry):
    match = re.search(rb'export const BICOLOUR_MEDIA_RECORDS=(\[.*\]);\s*$', registry, re.S)
    assert match, 'Compiled public media registry missing'
    rows = json.loads(match[1])
    assert len(rows) == 6 and len({r['row']['variantID'] for r in rows}) == 6
    expected = {'hero', 'front', 'right-rear', 'high-front', 'dimensioned-top'}
    for r in rows:
        assert r['agentReviewed'] and len(r['row']['gallery']) == len(r['assets']) == 5
        assert {p['viewId'] for p in r['row']['gallery']} == expected
        assert next(p for p in r['row']['gallery'] if p['viewId'] == 'hero')['label'] == 'Ön çapraz'
        assert r['row']['runtimeState']['moduleFabrics']['assignments']
    return rows

def verify_physical_configs(content):
    match=re.search(rb'export const BICOLOUR_VARIANTS=freeze\((\[.*\])\);\s*$',content,re.S);assert match
    configurations=json.loads(match[1]);assert len(configurations)==6
    for c in configurations:
        parts=c['canonicalParts'];g=c['woodPartition'];assert g['geometryKey']==c['sourceGeometryKey']==c['moduleFabrics']['geometryKey']
        seats={i for i,p in enumerate(parts)if p['kind']=='seat'};tables={i for i,p in enumerate(parts)if p['kind']=='table'};assert tables==set(g['tablePartIndices']) and tables
        adjacency={i:set()for i in range(len(parts))}
        for a,b in g['edges']:assert a in adjacency and b in adjacency and a!=b;adjacency[a].add(b);adjacency[b].add(a)
        pending=set(seats);components=[]
        while pending:
            queue=[min(pending)];component=[]
            while queue:
                i=queue.pop()
                if i not in pending:continue
                pending.remove(i);component.append(i);queue.extend(j for j in adjacency[i]if j in seats)
            components.append(sorted(component))
        components.sort();assert components==sorted(sorted(r)for r in g['seatComponents']) and len(components)>=2
        assignments={a['partIndex']:a for a in c['moduleFabrics']['assignments']};assert set(assignments)==seats
        bodies=[]
        for component in components:
            ids={assignments[i]['body']for i in component};assert len(ids)==1;bodies.extend(ids)
        assert len(set(bodies))==2
        assert c['sourceImageVersion']==(209 if c['variantID'].startswith('SOM-Y0050-')else 212)
    return {c['variantID']:c for c in configurations}

def run(site, fixture=False):
    folder = Path(__file__).resolve().parent
    m = json.loads((folder / 'manifest.json').read_bytes())
    media = m['scope'] == 'media'
    out = site if media else site / 'sofa'
    assert m['revision'] == '212-01' and m['publicationAuthorized']
    assert m['newVariants'] == 6 and m['newPhotos'] == 30 and m['rawTopPrivate']
    baseline_bytes = m['baselineFixtureBytes'] if fixture else m['previousVerifiedFullSiteBytes']
    assert total(site) == baseline_bytes
    assert names(out) == set(m['baseFiles'])
    verify(out, m['baseFiles'])
    verify(out, m['protectedFiles'])
    assert all(not (out / safe(n)).exists() for n in m['newPaths'])
    raw = b''
    for row in m['parts']:
        assert row['bytes'] < 2 * 1024 * 1024
        b = (folder / safe(row['name'])).read_bytes()
        assert len(b) == row['bytes'] and sha(b) == row['sha256']
        raw += b
    assert len(raw) == m['archiveBytes'] and sha(raw) == m['archiveSHA256']
    content = {}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        assert len(z.namelist()) == len(set(z.namelist())) == len(m['members'])
        assert set(z.namelist()) == {r['path'] for r in m['members']}
        for row in m['members']:
            n = row['path']
            safe(n)
            b = z.read(n)
            assert len(b) == row['bytes'] and sha(b) == row['sha256']
            if media:
                assert n.startswith(m['exactPrefix'] + '/photos/') and n.endswith('.avif')
                assert b[4:8] == b'ftyp'
            else:
                assert Path(n).suffix in ['.js', '.html', '.css', '.json']
                assert b'/Users/' not in b and b'127.0.0.1' not in b
            content[n] = b
    assert set(content) == set(m['changedPaths'])
    if media:
        assert len(content) == 30 and len(list(out.rglob('*.avif'))) == 1062
    else:
        rows = read_records(content['bicolour-media-registry-v212.js']);configurations=verify_physical_configs(content['bicolour-variant-registry-v212.js'])
        assert sha(content['bicolour-variant-registry-v212.js']) == m['configRegistrySHA256']
        assert sha(content['bicolour-media-registry-v212.js']) == m['mediaRegistrySHA256']
        for r in rows:
            for photo in r['row']['gallery']:
                c=configurations[r['row']['variantID']];assert r['row']['product']['woodPartition']==c['woodPartition'] and r['row']['product']['bodyColourTransitionsAtWoodOnly']
                version=c['sourceImageVersion'];assert photo['sourceImageVersion']==version
                method='existing-layout-bicolour-fixed-camera-v209' if version==209 else 'existing-layout-wood-separated-bicolour-fixed-camera-v212'
                assert photo['existingLayoutBicolourCameraContract']['method']==method
                assert photo['src'].startswith('/somass-sofa-media/' + m['exactPrefix'] + '/photos/')
                assert photo['viewId'] != 'top' and not photo['qaApproved'] and not photo['qualityApproved']
    delta = sum(len(b) - ((out / safe(n)).stat().st_size if (out / safe(n)).exists() else 0) for n, b in content.items())
    assert delta == m['expectedSiteByteDelta']
    assert m['previousVerifiedFullSiteBytes'] + delta == m['predictedFullSiteBytes'] < 1000000000
    for n, b in content.items():
        p = out / safe(n)
        p.parent.mkdir(parents=True, exist_ok=True)
        temporary = p.with_name(p.name + '.v212-tmp')
        temporary.write_bytes(b)
        os.replace(temporary, p)
    assert total(site) == baseline_bytes + delta
    assert names(out) == set(m['finalFiles'])
    verify(out, m['protectedFiles'])
    verify(out, m['finalFiles'])
    if media:
        assert len(list(out.rglob('*.avif'))) == 1092
    else:
        members = json.loads((out / 'PACKAGE-MEMBERS.json').read_bytes())
        verify(out, {r['path']: r for r in members['members']})
        gallery = json.loads((out / 'assets/product-studio-v178/gallery-index.json').read_bytes())
        assert len(gallery['products']) == 673 and sum(len(r['gallery']) for r in gallery['products']) == 3365
        assert len({r['product']['layoutSKU'] for r in gallery['products']}) == 100
        assert len(json.loads((out / 'assets/studio-sets/v206/catalogue.json').read_bytes())['sets']) == 12
    print(json.dumps({'pass': True, 'revision': m['revision'], 'scope': m['scope'], 'actualFixtureBytes': total(site), 'fullSiteBytes': m['predictedFullSiteBytes'], 'localSofaFixture': fixture, 'allProtectedFilesExact': True, 'baselineProducts': 673, 'baselinePhotos': 3365, 'products': 679, 'photos': 3395, 'layouts': 100, 'studioSets': 12, 'newVariants': 6, 'newPhotos': 30, 'rawTopPrivate': True, 'oldMediaAVIFsPreserved': 1062 if media else None}))

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--site', type=Path, required=True)
    p.add_argument('--local-sofa-fixture', action='store_true')
    a = p.parse_args()
    run(a.site.resolve(), a.local_sofa_fixture)
