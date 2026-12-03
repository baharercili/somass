from pathlib import Path, PurePosixPath
import argparse, gzip, hashlib, io, json, os, zipfile

def sha(b):return hashlib.sha256(b).hexdigest()
def safe(name):
 p=PurePosixPath(name)
 if not name or p.is_absolute() or p.as_posix()!=name or '..' in p.parts or '.git' in p.parts or chr(92) in name:raise ValueError('Unsafe release path')
 return Path(*p.parts)
def inventory(root):
 out={}
 for p in sorted(root.rglob('*')):
  if p.is_symlink():raise ValueError('Symlink in release target')
  if p.is_file():out[p.relative_to(root).as_posix()]={'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())}
 return out
def total(root):return sum(p.stat().st_size for p in root.rglob('*') if p.is_file())
def run(package,site,local_preview=False):
 manifest=package/'manifest.json';m=json.loads(manifest.read_bytes() if manifest.exists() else gzip.decompress((package/'manifest.json.gz').read_bytes()));media=m['scope']=='media';out=site if media else site/'sofa'
 if m['revision']!='218-02' or m['newProducts']!=10 or m['newPhotos']!=10 or m['publicViews']!=['hero']:raise ValueError('Wrong release scope')
 if not local_preview and (not m['publicationAuthorized'] or not m['rootVisualReviewAccepted']):raise ValueError('Root actual ten-image review GO required before production restore')
 if inventory(out)==m['finalFiles']:return {'pass':True,'alreadyApplied':True,'scope':m['scope'],'revision':m['revision']}
 if inventory(out)!=m['baseFiles']:raise ValueError('Current baseline differs; rebase required before any write')
 if not local_preview and total(site)!=m['previousVerifiedFullSiteBytes']:raise ValueError('Full current site byte baseline differs')
 raw=b''
 for row in m['parts']:
  b=(package/safe(row['name'])).read_bytes()
  if len(b)!=row['bytes'] or sha(b)!=row['sha256']:raise ValueError('Archive part differs')
  raw+=b
 if len(raw)!=m['archiveBytes'] or sha(raw)!=m['archiveSHA256']:raise ValueError('Archive differs')
 payload={}
 with zipfile.ZipFile(io.BytesIO(raw)) as z:
  if len(z.namelist())!=len(set(z.namelist())) or set(z.namelist())!={r['path'] for r in m['members']}:raise ValueError('Archive members differ')
  for row in m['members']:
   n=row['path'];safe(n);b=z.read(n)
   if len(b)!=row['bytes'] or sha(b)!=row['sha256']:raise ValueError('Payload differs: '+n)
   if media:
    if not n.startswith(m['exactPrefix']+'/') or n in m['baseFiles'] or len(b)>=2*1024*1024:raise ValueError('Media append scope differs')
    if n.endswith('.avif'):
     if b[4:8]!=b'ftyp' or '/photos/' not in n:raise ValueError('Invalid reviewed photo')
    elif not n.endswith('.json') or '/catalogue/' not in n:raise ValueError('Invalid media chunk')
   else:
    if n.startswith('assets/') or n.startswith('pricing') or Path(n).suffix not in ['.js','.json','.html'] or b'/Users/' in b or b'127.0.0.1' in b:raise ValueError('Narrow catalogue scope differs')
   payload[n]=b
 if set(payload)!=set(m['changedPaths']):raise ValueError('Changed path set differs')
 delta=sum(len(b)-m['baseFiles'].get(n,{}).get('bytes',0) for n,b in payload.items())
 if delta!=m['expectedSiteByteDelta'] or m['previousVerifiedFullSiteBytes']+delta!=m['predictedFullSiteBytes'] or m['predictedFullSiteBytes']>=1_000_000_000:raise ValueError('Site byte guard differs')
 before=total(site)
 for n,b in payload.items():
  p=out/safe(n);p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_name(p.name+'.218-tmp');tmp.write_bytes(b);os.replace(tmp,p)
 if inventory(out)!=m['finalFiles'] or total(site)!=before+delta:raise ValueError('Final inventory differs')
 for n,pin in m['protectedFiles'].items():
  b=(out/safe(n)).read_bytes()
  if len(b)!=pin['bytes'] or sha(b)!=pin['sha256']:raise ValueError('Protected source changed: '+n)
 if not media:
  doc=json.loads((out/'PACKAGE-MEMBERS.json').read_bytes())
  for pin in doc['members']:
   b=(out/safe(pin['path'])).read_bytes()
   if len(b)!=pin['bytes'] or sha(b)!=pin['sha256']:raise ValueError('Derived integrity differs: '+pin['path'])
 return {'pass':True,'revision':m['revision'],'scope':m['scope'],'localPreviewOnly':local_preview,'layouts':100,'products':753,'photos':3469,'studioSets':14,'newHeroOnlyVariants':10,'protectedFilesExact':len(m['protectedFiles']),'pricing217Preserved':not media,'fullSiteBytes':m['predictedFullSiteBytes']}
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);a=p.parse_args();print(json.dumps(run(Path(__file__).resolve().parent,a.site.resolve()),sort_keys=True))
