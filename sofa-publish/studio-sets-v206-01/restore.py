from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(n):
 p=PurePosixPath(n);assert n and not p.is_absolute()and p.as_posix()==n and '..'not in p.parts and '.git'not in p.parts and "\\"not in n;return Path(*p.parts)
def total(p):return sum(f.stat().st_size for f in p.rglob('*')if f.is_file())
def verify(root,records):
 for n,r in records.items():
  p=root/safe(n);assert p.is_file()and not p.is_symlink(),n;b=p.read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'],n
def run(site,fixture=False):
 p=Path(__file__).resolve().parent;m=json.loads((p/'manifest.json').read_bytes());s=site/'sofa'
 assert m['publicationAuthorized']and m['type']=='reviewed-studio-set-collection-addition'
 assert m['products']==673 and m['photos']==3365 and m['layouts']==100 and m['setCount']==12
 assert total(site)==(m['baselineSofaBytes']if fixture else m['previousVerifiedFullSiteBytes'])
 assert {f.relative_to(s).as_posix()for f in s.rglob('*')if f.is_file()}==set(m['baseFiles'])
 verify(s,m['baseFiles']);verify(s,m['protectedFiles'])
 assert all(not(s/safe(n)).exists()for n in m['newPaths'])
 oldnav=(s/'kombinasyonlar.html').read_text();assert oldnav.count('Koltuk takımları')==0
 raw=b''
 for r in m['parts']:
  b=(p/r['name']).read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];content={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])and set(z.namelist())=={r['path']for r in m['members']}
  for r in m['members']:
   n=r['path'];safe(n);assert n in m['changedPaths']and Path(n).suffix in ['.html','.css','.js','.json'];b=z.read(n);assert len(b)==r['bytes']and sha(b)==r['sha256'];assert b'/Users/'not in b and b'127.0.0.1'not in b;content[n]=b
 assert set(content)==set(m['changedPaths'])
 for n,r in m['approvedMainFiles'].items():assert len(content[n])==r['bytes']and sha(content[n])==r['sha256']
 nav=content['kombinasyonlar.html'].decode();assert nav.count('Koltuk takımları')==1 and 'href="./takimlar.html"'in nav
 for href in m['preservedNavigationHrefs']:assert href in nav and href in oldnav
 cat=json.loads(content['assets/studio-sets/v206/catalogue.json']);assert cat['setCount']==12 and len(cat['sets'])==12 and cat['physicalNewLayoutSKUs']==0
 for a in cat['sets']:
  assert a['photo'].startswith(m['exactPublicMediaPrefix'])and len(a['components'])==3
  for c in a['components']:
   for role in ['body','back','accent']:assert(s/safe(c[role]['photoChip'].removeprefix('./'))).is_file()
 delta=sum(len(b)-((s/safe(n)).stat().st_size if(s/safe(n)).exists()else 0)for n,b in content.items());assert delta==m['expectedSiteByteDelta']and m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in content.items():
  d=s/safe(n);d.parent.mkdir(parents=True,exist_ok=True);t=d.with_name(d.name+'.v206-tmp');t.write_bytes(b);os.replace(t,d)
 assert total(site)==(m['baselineSofaBytes']if fixture else m['previousVerifiedFullSiteBytes'])+delta
 verify(s,m['protectedFiles']);verify(s,m['finalFiles'])
 members=json.loads((s/'PACKAGE-MEMBERS.json').read_bytes())['members'];verify(s,{r['path']:r for r in members})
 assert {f.relative_to(s).as_posix()for f in s.rglob('*')if f.is_file()}==set(m['finalFiles'])
 print(json.dumps({'pass':True,'revision':m['revision'],'actualFixtureBytes':total(site),'fullSiteBytes':m['predictedFullSiteBytes'],'localSofaFixture':fixture,'products':673,'photos':3365,'layouts':100,'newPhysicalLayouts':0,'studioSets':12,'allProtectedFilesExact':True,'approvedMainFilesExact':True,'all108MaterialThumbsExist':True}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',required=True,type=Path);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
