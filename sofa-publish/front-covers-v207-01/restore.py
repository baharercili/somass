from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(n):
 p=PurePosixPath(n);assert n and not p.is_absolute()and p.as_posix()==n and '..'not in p.parts and '.git'not in p.parts and "\\"not in n;return Path(*p.parts)
def total(p):return sum(f.stat().st_size for f in p.rglob('*')if f.is_file())
def files(p):return {f.relative_to(p).as_posix()for f in p.rglob('*')if f.is_file()}
def verify(root,records):
 for n,r in records.items():
  p=root/safe(n);assert p.is_file()and not p.is_symlink(),n;b=p.read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'],n
def run(site,fixture=False):
 p=Path(__file__).resolve().parent;m=json.loads((p/'manifest.json').read_bytes());media=m['scope']=='media';out=site if media else site/'sofa'
 assert m['publicationAuthorized']and m['covers']==50 and m['labels']=='Ön çapraz'
 assert total(site)==(m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes'])
 assert files(out)==set(m['baseFiles']);verify(out,m['baseFiles']);verify(out,m['protectedFiles'])
 assert all(not(out/safe(n)).exists()for n in m['newPaths']);raw=b''
 for r in m['parts']:
  b=(p/r['name']).read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];content={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])and set(z.namelist())=={r['path']for r in m['members']}
  for r in m['members']:
   n=r['path'];safe(n);b=z.read(n);assert len(b)==r['bytes']and sha(b)==r['sha256']
   if media:assert n.startswith(m['exactPrefix']+'/photos/')and Path(n).suffix=='.avif'
   else:assert Path(n).suffix in ['.js','.html','.json','.css']and b'/Users/'not in b and b'127.0.0.1'not in b
   content[n]=b
 assert set(content)==set(m['changedPaths'])
 if media:assert len(content)==50 and len(list(out.rglob('*.avif')))==1012
 else:
  registry=content['corner-cover-registry-v207.js'].decode();import re
  records=json.loads(re.search(r'export const CORNER_COVER_RECORDS=(\[.*\]);\s*$',registry,re.S)[1]);assert len(records)==50 and len({r['binding']['variantID']for r in records})==50
  assert all(r['photo']['label']=='Ön çapraz'and r['asset']['path'].startswith('/somass-sofa-media/'+m['exactPrefix']+'/')for r in records)
  assert len({r['binding']['layoutSKU']for r in records})==9
 delta=sum(len(b)-((out/safe(n)).stat().st_size if(out/safe(n)).exists()else 0)for n,b in content.items());assert delta==m['expectedSiteByteDelta']and m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in content.items():
  d=out/safe(n);d.parent.mkdir(parents=True,exist_ok=True);t=d.with_name(d.name+'.v207-tmp');t.write_bytes(b);os.replace(t,d)
 assert total(site)==(m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes'])+delta
 assert files(out)==set(m['finalFiles']);verify(out,m['protectedFiles']);verify(out,m['finalFiles'])
 if media:assert len(list(out.rglob('*.avif')))==1062
 else:
  member=json.loads((out/'PACKAGE-MEMBERS.json').read_bytes());verify(out,{r['path']:r for r in member['members']})
  gallery=json.loads((out/'assets/product-studio-v178/gallery-index.json').read_bytes());assert len(gallery['products'])==673 and sum(len(r['gallery'])for r in gallery['products'])==3365 and len({r['product']['layoutSKU']for r in gallery['products']})==100
  sets=json.loads((out/'assets/studio-sets/v206/catalogue.json').read_bytes());assert len(sets['sets'])==12
 print(json.dumps({'pass':True,'revision':m['revision'],'scope':m['scope'],'covers':50,'labels':'Ön çapraz','actualFixtureBytes':total(site),'fullSiteBytes':m['predictedFullSiteBytes'],'localSofaFixture':fixture,'allProtectedFilesExact':True,'products':673,'photos':3365,'layouts':100,'studioSets':12,'oldMediaAVIFsPreserved':1012 if media else None}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
