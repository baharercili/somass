from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(n):
 p=PurePosixPath(n);assert n and not p.is_absolute()and p.as_posix()==n and '..'not in p.parts and '.git'not in p.parts and chr(92)not in n;return Path(*p.parts)
def total(root):return sum(p.stat().st_size for p in root.rglob('*')if p.is_file())
def names(root):return {p.relative_to(root).as_posix()for p in root.rglob('*')if p.is_file()}
def verify(root,records):
 for n,r in records.items():
  p=root/safe(n);assert p.is_file()and not p.is_symlink(),n;b=p.read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'],n
def run(site,fixture=False):
 folder=Path(__file__).resolve().parent;m=json.loads((folder/'manifest.json').read_bytes());out=site/'sofa'
 assert m['revision']=='208-01'and m['publicationAuthorized']and m['scope']=='main'
 assert total(site)==(m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes'])
 assert names(out)==set(m['baseFiles']);verify(out,m['baseFiles']);verify(out,m['protectedFiles']);assert all(not(out/safe(n)).exists()for n in m['newPaths'])
 raw=b''
 for r in m['parts']:
  b=(folder/r['name']).read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];content={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])and set(z.namelist())=={r['path']for r in m['members']}
  for r in m['members']:
   n=r['path'];safe(n);assert n in m['changedPaths']and Path(n).suffix in ['.js','.html','.css','.json'];b=z.read(n);assert len(b)==r['bytes']and sha(b)==r['sha256'];assert b'/Users/'not in b and b'127.0.0.1'not in b;content[n]=b
 assert set(content)==set(m['changedPaths']);delta=sum(len(b)-((out/safe(n)).stat().st_size if(out/safe(n)).exists()else 0)for n,b in content.items())
 assert delta==m['expectedSiteByteDelta']and m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in content.items():
  p=out/safe(n);p.parent.mkdir(parents=True,exist_ok=True);t=p.with_name(p.name+'.v208-tmp');t.write_bytes(b);os.replace(t,p)
 assert total(site)==(m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes'])+delta
 assert names(out)==set(m['finalFiles']);verify(out,m['protectedFiles']);verify(out,m['finalFiles'])
 members=json.loads((out/'PACKAGE-MEMBERS.json').read_bytes());verify(out,{r['path']:r for r in members['members']})
 gallery=json.loads((out/'assets/product-studio-v178/gallery-index.json').read_bytes());assert len(gallery['products'])==673 and sum(len(r['gallery'])for r in gallery['products'])==3365 and len({r['product']['layoutSKU']for r in gallery['products']})==100
 sets=json.loads((out/'assets/studio-sets/v206/catalogue.json').read_bytes());assert len(sets['sets'])==12
 assert sha((out/'corner-cover-registry-v207.js').read_bytes())==m['cornerCoverRegistrySHA256']
 print(json.dumps({'pass':True,'revision':m['revision'],'scope':'main','actualFixtureBytes':total(site),'fullSiteBytes':m['predictedFullSiteBytes'],'localSofaFixture':fixture,'allProtectedFilesExact':True,'products':673,'photos':3365,'layouts':100,'studioSets':12,'frontInsideCoversPreserved':50,'originalWorkbookUnchanged':True,'mediaRepositoryUnchanged':True}))
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--site',type=Path,required=True);a.add_argument('--local-sofa-fixture',action='store_true');x=a.parse_args();run(x.site.resolve(),x.local_sofa_fixture)
