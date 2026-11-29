from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(n):
 p=PurePosixPath(n);assert n and not p.is_absolute()and p.as_posix()==n and '..'not in p.parts and '\\'not in n;return Path(*p.parts)
def total(p):return sum(f.stat().st_size for f in p.rglob('*')if f.is_file())
def run(site,fixture=False):
 p=Path(__file__).resolve().parent;m=json.loads((p/'manifest.json').read_text());s=site/'sofa';assert m['publicationAuthorized']and m['type']=='reviewed-complete-commercial-variant-addition';assert m['newPhotos']==5*m['newProducts'];assert total(site)==(m['baselineSofaBytes']if fixture else m['previousVerifiedFullSiteBytes'])
 for n,h in {**m['expectedBaseFiles'],**m['protectedFiles']}.items():assert sha((s/safe(n)).read_bytes())==h,n
 for n in m['newPaths']:assert not(s/safe(n)).exists(),n
 names=['assets/product-studio-v178/gallery-index.json','assets/product-galleries/catalogue-v77.json'];old=[json.loads((s/n).read_bytes())for n in names];raw=b''
 for r in m['parts']:
  b=(p/r['name']).read_bytes();assert len(b)==r['bytes']and sha(b)==r['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];content={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])and set(z.namelist())=={r['path']for r in m['members']}
  for r in m['members']:
   n=r['path'];safe(n);assert Path(n).suffix in ['.js','.html','.json','.css'];b=z.read(n);assert len(b)==r['bytes']and sha(b)==r['sha256'];content[n]=b
 after=[json.loads(content[n])for n in names];views={'hero','front','right-rear','high-front','dimensioned-top'}
 for a,b in zip(old,after):assert len(a['products'])==m['oldProducts'] and len(b['products'])==m['products']and b['products'][:m['oldProducts']]==a['products']
 assert len({r['product']['layoutSKU']for r in after[0]['products']})==100
 assert all(r['product']['layoutSKU']not in {'SOM-Y0083','SOM-Y0095','SOM-Y0097'}for r in after[0]['products'])
 allphotos=[g for r in after[0]['products']for g in r['gallery']];assert len(allphotos)==m['photos']and sum(g['qualityApproved']is True for g in allphotos)==75
 for r in after[0]['products'][m['oldProducts']:]:
  assert len(r['gallery'])==5 and{g['viewId']for g in r['gallery']}==views
  for g in r['gallery']:assert g['publicationAuthorized']is True and g['qaApproved']is False and g['qualityApproved']is False and g['qualityReviewStatus']=='review-pending'and g['src'].startswith(m['exactPublicMediaPrefix'])and g['existingLayoutCameraContract']['method']=='existing-layout-fixed-native-camera-v205'
 delta=sum(len(b)-((s/safe(n)).stat().st_size if(s/safe(n)).exists()else 0)for n,b in content.items());assert delta==m['expectedSiteByteDelta']and m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in content.items():
  d=s/safe(n);d.parent.mkdir(parents=True,exist_ok=True);t=d.with_name(d.name+'.v205-tmp');t.write_bytes(b);os.replace(t,d)
 assert total(site)==(m['baselineSofaBytes']if fixture else m['previousVerifiedFullSiteBytes'])+delta
 for n,h in m['protectedFiles'].items():assert sha((s/safe(n)).read_bytes())==h,n
 print(json.dumps({'pass':True,'revision':m['revision'],'products':m['products'],'photos':m['photos'],'old473DeepExact':True,'allProtectedFilesExact':True,'allNewQualityFlagsFalse':True,'allNewPublicationFlagsTrue':True,'predictedFullSiteBytes':m['predictedFullSiteBytes']}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',required=True,type=Path);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
