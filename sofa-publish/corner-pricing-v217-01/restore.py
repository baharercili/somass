#!/usr/bin/env python3
"""Apply only the four confirmed pricing files after frozen catalogue restores."""
from pathlib import Path, PurePosixPath
import argparse, hashlib, json, os, tempfile
ALLOWED={'pricing-data-v217.js','pricing-engine-v217.js','pricing.js','pricing.html'}
def sha(b):return hashlib.sha256(b).hexdigest()
def safe(name):
 p=PurePosixPath(name)
 if p.is_absolute() or p.as_posix()!=name or '..' in p.parts or chr(92) in name:raise ValueError('Unsafe pricing path')
 return Path(*p.parts)
def exact(file,record):
 return file.is_file() and not file.is_symlink() and file.stat().st_size==record['bytes'] and sha(file.read_bytes())==record['sha256']
def restore(package,site):
 m=json.loads((package/'manifest.json').read_text());sofa=site/'sofa'
 if m['revision']!='217-01' or not m['publicationAuthorized'] or m['scope']!='main':raise ValueError('Pricing release is not authorized')
 if set(m['changedSiteFiles'])!=ALLOWED or len(m['files'])!=4 or {r['path'] for r in m['files']}!=ALLOWED:raise ValueError('Pricing scope differs')
 for name,pin in m['protectedFiles'].items():
  if not exact(sofa/safe(name),pin):raise ValueError('Protected source differs: '+name)
 payload={}
 for record in m['files']:
  name=record['path'];source=package/'files'/safe(name)
  if not exact(source,record):raise ValueError('Pricing payload differs: '+name)
  payload[name]=source.read_bytes()
 if all(exact(sofa/safe(r['path']),r) for r in m['files']):return {'pass':True,'alreadyApplied':True,'revision':m['revision']}
 for record in m['files']:
  target=sofa/safe(record['path']);old=record['expectedBase']
  if target.is_symlink() or (old is None and target.exists()) or (old is not None and not exact(target,old)):raise ValueError('Current pricing baseline differs: '+record['path'])
 delta=sum(r['bytes']-(r['expectedBase']['bytes'] if r['expectedBase'] else 0) for r in m['files'])
 if delta!=m['expectedSiteByteDelta']:raise ValueError('Pricing byte delta differs')
 before=sum(p.stat().st_size for p in site.rglob('*') if p.is_file() and not p.is_symlink())
 if before+delta>=m['maximumSiteBytes']:raise ValueError('Existing website byte guard exceeded')
 for name,data in payload.items():
  target=sofa/safe(name)
  with tempfile.NamedTemporaryFile(dir=sofa,prefix='.corner-pricing-',delete=False) as f:f.write(data);temporary=Path(f.name)
  os.replace(temporary,target)
 for record in m['files']:
  if not exact(sofa/safe(record['path']),record):raise ValueError('Written pricing differs')
 for name,pin in m['protectedFiles'].items():
  if not exact(sofa/safe(name),pin):raise ValueError('Protected source changed: '+name)
 return {'pass':True,'revision':m['revision'],'changedSiteFiles':sorted(ALLOWED),'protectedFilesExact':len(m['protectedFiles']),'siteByteDelta':delta,'siteBytesAfter':before+delta}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);args=p.parse_args();print(json.dumps(restore(Path(__file__).resolve().parent,args.site.resolve()),sort_keys=True))
