#!/usr/bin/env python3
"""Verified final-layer pricing/order overlay, after all frozen sofa restores."""
from pathlib import Path, PurePosixPath
import argparse, hashlib, json, os, tempfile
ALLOWED={'pricing.html','pricing.js','order-exports-v220.js'}
COUNTS={'layouts':100,'products':753,'photos':3469,'studioSets':14}
def sha(data):return hashlib.sha256(data).hexdigest()
def safe(name):
 p=PurePosixPath(name)
 if not name or p.is_absolute() or p.as_posix()!=name or '..' in p.parts or '.git' in p.parts or chr(92) in name:raise ValueError('Unsafe publication path')
 return Path(*p.parts)
def pin(file):
 if file.is_symlink() or not file.is_file():raise ValueError('Unsafe or missing file: '+str(file))
 data=file.read_bytes();return {'bytes':len(data),'sha256':sha(data)}
def inventory(root):
 if root.is_symlink() or not root.is_dir():raise ValueError('Unsafe or missing publication root')
 result={}
 for file in sorted(root.rglob('*')):
  if file.is_symlink():raise ValueError('Symlink in publication target')
  if file.is_file():result[file.relative_to(root).as_posix()]=pin(file)
 return result
def canonical(value):return json.dumps(value,sort_keys=True,separators=(',',':')).encode()
def restore(package,site,local_preview=False):
 package=Path(package);site=Path(site);sofa=site/'sofa'
 m=json.loads((package/'manifest.json').read_bytes())
 if m.get('schemaVersion')!=1 or m.get('revision')!='220-01' or m.get('scope')!='main':raise ValueError('Wrong procurement release scope')
 if not m.get('publicationAuthorized') or not m.get('independentReviewAccepted'):raise ValueError('Reviewed three-file cleanup authorization required')
 if m.get('maximumSiteBytes')!=1_000_000_000:raise ValueError('Fixed1GB website byte limit differs')
 if m.get('catalogueStatePreserved')!=COUNTS or not m.get('preserveAllNonChangedFiles'):raise ValueError('Catalogue preservation contract differs')
 records=m.get('files',[])
 if len(records)!=3 or set(m.get('changedSiteFiles',[]))!=ALLOWED or {r['path'] for r in records}!=ALLOWED:raise ValueError('Three-file order cleanup scope differs')
 base=m['baseFiles'];final=dict(base);payload={}
 for row in records:
  name=row['path'];target=safe(name);source=package/'files'/target
  if pin(source)!={'bytes':row['bytes'],'sha256':row['sha256']}:raise ValueError('Publication payload differs: '+name)
  if row.get('expectedBase')!=base.get(name):raise ValueError('Manifest predecessor differs: '+name)
  payload[name]=source.read_bytes();final[name]={'bytes':row['bytes'],'sha256':row['sha256']}
 if final!=m['finalFiles']:raise ValueError('Final inventory is not the exact three-file overlay')
 protected={name:row for name,row in base.items() if name not in ALLOWED}
 if len(protected)!=m['protectedFileCount'] or sha(canonical(protected))!=m['protectedInventorySHA256']:raise ValueError('Protected inventory contract differs')
 delta=sum(row['bytes']-base.get(row['path'],{}).get('bytes',0) for row in records)
 if delta!=m['expectedSiteByteDelta'] or m['previousVerifiedFullSiteBytes']+delta!=m['predictedFullSiteBytes'] or m['predictedFullSiteBytes']>=m['maximumSiteBytes']:raise ValueError('Website byte guard differs')
 current=inventory(sofa);outside_before={name:row for name,row in inventory(site).items() if not name.startswith('sofa/')}
 before=sum(row['bytes'] for row in current.values())+sum(row['bytes'] for row in outside_before.values())
 if current==final:
  if not local_preview and before!=m['predictedFullSiteBytes']:raise ValueError('Already-applied full website byte baseline differs')
  return {'pass':True,'alreadyApplied':True,'revision':m['revision'],'localPreviewOnly':local_preview,'fullSiteBytes':before,'candidateHashesVerified':3}
 if current!=base:raise ValueError('Current complete sofa baseline differs; rebase required before any write')
 if not local_preview and before!=m['previousVerifiedFullSiteBytes']:raise ValueError('Full website byte baseline differs; rebase required before any write')
 if before+delta>=m['maximumSiteBytes']:raise ValueError('Website byte limit exceeded')
 # Always replace the directory entry. Never write into an inherited inode;
 # local validation fixtures may hardlink their immutable baseline assets.
 for name,data in payload.items():
  target=sofa/safe(name);target.parent.mkdir(parents=True,exist_ok=True)
  with tempfile.NamedTemporaryFile(dir=target.parent,prefix='.clean-orders-220-',delete=False) as handle:
   handle.write(data);temporary=Path(handle.name)
  try:os.replace(temporary,target)
  finally:
   if temporary.exists():temporary.unlink()
 after=inventory(sofa);outside_after={name:row for name,row in inventory(site).items() if not name.startswith('sofa/')}
 if after!=final:raise ValueError('Written sofa inventory differs')
 if outside_after!=outside_before:raise ValueError('An unrelated website file changed')
 if {name:row for name,row in after.items() if name not in ALLOWED}!=protected:raise ValueError('An inherited sofa file changed')
 after_bytes=sum(row['bytes'] for row in after.values())+sum(row['bytes'] for row in outside_after.values())
 if after_bytes!=before+delta:raise ValueError('Written website byte delta differs')
 return {'pass':True,'revision':m['revision'],'localPreviewOnly':local_preview,'changedSiteFiles':sorted(ALLOWED),'protectedFilesExact':len(protected),'outsideFilesPreserved':len(outside_after),'siteByteDelta':delta,'fullSiteBytes':after_bytes,'candidateHashesVerified':3,**COUNTS}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);args=p.parse_args()
 # Continue through the reviewed Room Planner overlay; restore() above stays unchanged.
 import runpy
 package=Path(__file__).resolve().parent
 bridge=package.parent/'room-bridge-v1'
 namespace=runpy.run_path(str(bridge/'restore.py'))
 print(json.dumps(namespace['restore_after'](restore,package,bridge,args.site.resolve()),sort_keys=True))
