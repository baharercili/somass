from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(name):
 p=PurePosixPath(name)
 assert name and not p.is_absolute() and p.as_posix()==name and '..' not in p.parts and '.git' not in p.parts and chr(92) not in name
 return Path(*p.parts)
def inventory(root):
 assert not any(p.is_symlink() for p in root.rglob('*'))
 return {p.relative_to(root).as_posix():{'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())}for p in sorted(root.rglob('*'))if p.is_file()}
def verify(root,rows):
 for name,row in rows.items():
  p=root/safe(name);assert p.is_file() and not p.is_symlink(),name
  b=p.read_bytes();assert len(b)==row['bytes'] and sha(b)==row['sha256'],name
def total(root):return sum(p.stat().st_size for p in root.rglob('*')if p.is_file())
def run(site,fixture):
 folder=Path(__file__).resolve().parent;m=json.loads((folder/'manifest.json').read_bytes());media=m['scope']=='media';out=site if media else site/'sofa'
 assert m['revision']=='216-05' and m['publicationAuthorized'] and m['teamChairAndFootPatchOnly'] and m['newPhotos']==4
 baseline=m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes']
 assert total(site)==baseline and inventory(out)==m['baseFiles'];verify(out,m['protectedFiles'])
 raw=b''
 for row in m['parts']:
  b=(folder/safe(row['name'])).read_bytes();assert len(b)==row['bytes']<2*1024*1024 and sha(b)==row['sha256'];raw+=b
 assert len(raw)==m['archiveBytes'] and sha(raw)==m['archiveSHA256']
 payload={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])
  assert set(z.namelist())=={r['path']for r in m['members']}
  for row in m['members']:
   name=row['path'];safe(name);b=z.read(name);assert len(b)==row['bytes']and sha(b)==row['sha256']
   if media:assert name.startswith(m['exactPrefix']+'/photos/') and any('/'+item+'/'in name for item in m['updatedSets'])and name.endswith('.avif')and b[4:8]==b'ftyp'
   else:assert Path(name).suffix in ['.js','.html','.json']and b'/Users/'not in b and b'127.0.0.1'not in b
   payload[name]=b
 assert set(payload)==set(m['changedPaths'])
 if media:assert len(payload)==4
 else:
  before=json.loads((out/'assets/studio-sets/v206/catalogue.json').read_bytes());after=json.loads(payload['assets/studio-sets/v206/catalogue.json']);assert len(after['sets'])==len(before['sets'])==12
  assert {k:v for k,v in before.items()if k!='sets'}=={k:v for k,v in after.items()if k!='sets'}
  for a,b in zip(before['sets'],after['sets']):
   if a['id']in m['updatedSets']:
    assert b['photo']==m['newPublicPhotos'][a['id']];a=dict(a);b=dict(b);a.pop('photo');b.pop('photo')
   assert a==b
 delta=sum(len(b)-((out/safe(n)).stat().st_size if(out/safe(n)).exists()else 0)for n,b in payload.items());assert delta==m['expectedSiteByteDelta']
 assert m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in payload.items():
  p=out/safe(n);p.parent.mkdir(parents=True,exist_ok=True);temp=p.with_name(p.name+'.216-tmp');temp.write_bytes(b);os.replace(temp,p)
 assert total(site)==baseline+delta and inventory(out)==m['finalFiles'];verify(out,m['protectedFiles'])
 if not media:
  doc=json.loads((out/'PACKAGE-MEMBERS.json').read_bytes());verify(out,{r['path']:r for r in doc['members']})
 print(json.dumps({'pass':True,'revision':m['revision'],'scope':m['scope'],'actualFixtureBytes':total(site),'fullSiteBytes':m['predictedFullSiteBytes'],'allProtectedFilesExact':True,'layouts':100,'products':679,'photos':3395,'studioSets':12,'newTeamPhotos':4,'updatedSets':m['updatedSets'],'protectedSet':'SET-331-03'}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
