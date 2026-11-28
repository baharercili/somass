from pathlib import Path, PurePosixPath
import argparse, copy, hashlib, io, json, math, os, re, zipfile

REVISION='204-01'
BASE_COMMIT='4a2560e3404347d3c1bff90f861292f8287d097c'
INTEGRITY=['INTERFACE-OVERRIDES.json','VIEW-SCOPE-PUBLICATION.json','PACKAGE-MEMBERS.json']
ALLOWED={'ana-sayfa.html', 'catalogue-refresh-v178.js', 'soff-hareket-hikayeleri.html', 'index.html', 'assets/material-gallery/v179/gallery.css', 'pricing.html', 'pricing.js', 'product-gallery.js', 'material-gallery.html', 'kombinasyonlar.js', 'inspiration-catalog.js', 'soff-ic-yapi.html', 'assets/material-gallery/v179/metadata.json', 'urun.html', 'kombinasyonlar.html', 'sku-display.js', 'studio-catalog-images.js'}
MATERIAL_METADATA='assets/material-gallery/v179/metadata.json'
STORY_LINK='<a href="./kumas-hikayeleri.html">Kumaş hikâyeleri</a>'
TOMBSTONE='kumas-hikayeleri.html'
FROZEN_MATERIAL_SHA256={'material-gallery.html': '9cce580cc2182952c6b2a25df8dfd1f94c64d8b72393680ee40bfc698cd87a58', 'assets/material-gallery/v179/metadata.json': '2ea7428a75499898c10e59b16f59205d6d99142a6dc531cbcd111ab05e2da4d7', 'assets/material-gallery/v179/gallery.css': '34f4bcba3e5b799536d15d0fc60909a232ca91f018f731724c2e6f092671bd5f'}
COVER_HELPER_SHA256='2ff5facf5fbf2713587880acd2ea632623ee4de71d8aca7d0a8dd249ecf5c48f'
HOMEPAGE_REDIRECT_SHA256='56226516f0f9e8658699dce33e1c5ef3897e12f9753e0ce58ea3dbd8be2d3512'
VIEWS={'hero','front','right-rear','high-front','dimensioned-top'}
def sha(b): return hashlib.sha256(b).hexdigest()
def compact(d): return (json.dumps(d,ensure_ascii=False,separators=(',',':'))+'\n').encode()
def safe(n):
 p=PurePosixPath(n)
 assert n and not p.is_absolute() and p.as_posix()==n and '..'not in p.parts and '\\'not in n
 return Path(*p.parts)
def material_data(b):
 s=b.decode();matches=re.findall(r'<script\b[^>]*\bid=["\']material-data["\'][^>]*>(.*?)</script>',s,re.S)
 assert len(matches)==1
 return json.loads(matches[0])
def validate_html_shell(before,after):
 def shell(b):
  s=b.decode();s=re.sub(r'(<script\b[^>]*\bid=["\']material-data["\'][^>]*>).*?(</script>)',r'\1__MATERIAL_DATA__\2',s,flags=re.S)
  match=re.findall(r'href="(\./assets/material-gallery/v179/gallery\.css(?:\?[^"<>]*)?)"',s)
  assert len(match)==1
  return s.replace(match[0],'__MATERIAL_CSS__'),match[0]
 old,old_href=shell(before);new,new_href=shell(after)
 assert old.count(STORY_LINK)==1 and STORY_LINK not in new
 old=home_navigation(old.replace(STORY_LINK,''))
 assert old==new, 'Outside material data, only the existing stylesheet cache pin may change'
 assert old_href=='./assets/material-gallery/v179/gallery.css'
 assert new_href.startswith(old_href+'?') and '200'in new_href
 return new_href
NORMALIZATIONS=[
 {'oldLabel':'Kahve','newLabel':'Kahverengi','changedMaterialIDs':['soft-touch-457623001219','veronza-263267001031','veronza-263267001041','veronza-263267001035'],'mergedCount':6},
 {'oldLabel':'Bej / grej','newLabel':'Bej','changedMaterialIDs':['mora-1035','mora-1007'],'mergedCount':3},
 {'oldLabel':'Gri','newLabel':'Gri / siyah','changedMaterialIDs':['soft-touch-457623001246','soft-touch-457623001289'],'mergedCount':6},
]
def validate_material_change(before,after,m):
 old=material_data(before);new=material_data(after);expected=copy.deepcopy(old)
 assert m['materialNormalizations']==NORMALIZATIONS
 assert len(old['materials'])==len(new['materials'])==37
 groups={}
 for approved in NORMALIZATIONS:
  changed=[]
  for row in expected['materials']:
   if row['id'] in approved['changedMaterialIDs']:
    assert row['colorFamily']==approved['oldLabel']
    row['colorFamily']=approved['newLabel'];changed.append(row['id'])
  assert sorted(changed)==sorted(approved['changedMaterialIDs'])
  merged=[r['id']for r in new['materials']if r['colorFamily']==approved['newLabel']]
  assert len(merged)==approved['mergedCount']
  assert all(r['colorFamily']!=approved['oldLabel']for r in new['materials'])
  groups[approved['newLabel']]=merged
 old_icons=old['content']['icons'];new_icons=new['content']['icons']
 assert set(old_icons)==set(new_icons) and len(old_icons)==19
 rendered=set()
 for family in old['content']['families']:
  rendered.update(i for i in family['featureIds'] if i not in {'recycled-polyester','fiber-content','snagging','abrasion'})
  rendered.update(r['iconId'] for r in family.get('productBriefFeatures',[]))
 assert len(rendered)==12
 graphic_fields={'paths','strokeWidth','system'}
 changed={i for i in old_icons if old_icons[i]!=new_icons[i]}
 assert changed==rendered, 'Exactly the twelve rendered feature icons may change'
 for i in changed:
  a=old_icons[i];b=new_icons[i]
  assert set(a)==set(b)
  fields={k for k in a if a[k]!=b[k]}
  assert 'paths' in fields and fields<=graphic_fields
  assert b['originalDesign'] is True and b['notCertificationSeal'] is True
  assert isinstance(b['paths'],list) and b['paths'] and all(isinstance(p,str) and p for p in b['paths'])
  for path in b['paths']:
   assert re.fullmatch(r'[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+',path)
   assert all(math.isfinite(float(n))for n in re.findall(r'[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?',path))
  expected['content']['icons'][i]=copy.deepcopy(b)
 assert old!=new and expected==new, 'Only the eight colorFamily strings and twelve icon graphics may change'
 assert sorted(changed)==m['premiumIconIDs']
 return groups
def homepage_data(b):
 s=b.decode();matches=re.findall(r'<script\b[^>]*\bid=["\']homepage-data["\'][^>]*>(.*?)</script>',s,re.S)
 assert len(matches)==1
 return json.loads(matches[0])
def home_navigation(text):
 return text.replace('href="./ana-sayfa.html"','href="./kombinasyonlar.html"').replace('aria-label="SOFF ana sayfa"','aria-label="SOFF kombinasyonları"')
def validate_homepage(before,after,m):
 assert sha(after)==HOMEPAGE_REDIRECT_SHA256 and len(after)==1066
 text=after.decode()
 assert '<link rel="canonical" href="./kombinasyonlar.html">'in text
 assert '<noscript><meta http-equiv="refresh" content="0;url=./kombinasyonlar.html"></noscript>'in text
 assert '<a href="./kombinasyonlar.html">Kombinasyonları aç</a>'in text
 assert "new URL('./kombinasyonlar.html',location.href);target.search=location.search;location.replace(target.href)"in text
 assert 'target.hash'not in text and 'homepage-data'not in text and '<section'not in text
 assert m['homepageReplacement']=={'target':'./kombinasyonlar.html','preservesQuery':True,'dropsHomepageHash':True}
 return 0
def validate_motion_page(before,after):
 assert before.count(STORY_LINK.encode())==1
 expected=home_navigation(before.decode().replace(STORY_LINK,''))
 assert expected.encode()==after, 'Only the fabric-story anchor and home brand navigation may change on the motion page'
 assert b'kumas-hikayeleri.html'not in after
NAVIGATION_FILES=['index.html','kombinasyonlar.html','kombinasyonlar.js','pricing.html','urun.html','soff-ic-yapi.html']
def validate_navigation_file(name,before,after):
 old=before.decode()
 if name=='kombinasyonlar.js':
  assert old.count("$('#gallery-brand-link').href='./ana-sayfa.html'")==1
  expected=old.replace("$('#gallery-brand-link').href='./ana-sayfa.html'","$('#gallery-brand-link').href='./kombinasyonlar.html'")
 else:
  if name=='soff-ic-yapi.html':
   assert old.count('<a href="./ana-sayfa.html">Ana sayfa</a>')==1
   old=old.replace('<a href="./ana-sayfa.html">Ana sayfa</a>','').replace('>Ana sayfaya dön</a>','>Kombinasyonları incele</a>')
  expected=home_navigation(old)
  if name=='index.html':
   assert expected.count("new URL('./ana-sayfa.html',url)")==1
   expected=expected.replace("new URL('./ana-sayfa.html',url)","new URL('./kombinasyonlar.html',url)")
  if name=='kombinasyonlar.html':
   assert expected.count('./kombinasyonlar.js?v=197-01')==1
   expected=expected.replace('./kombinasyonlar.js?v=197-01','./kombinasyonlar.js?v=203-01')
 assert normalized_cache(expected.encode())==normalized_cache(after), 'Only the exact approved navigation and cache edits may change '+name
 assert b'ana-sayfa.html'not in after
CACHE_ONLY_FILES=['inspiration-catalog.js','pricing.js','product-gallery.js','sku-display.js','studio-catalog-images.js']
def normalized_cache(data):
 return re.sub(rb'(\?v=)[A-Za-z0-9._-]+',rb'\1__CACHE__',data)
def validate_cover_module_changes(before,content,m):
 assert sha(content['catalogue-refresh-v178.js'])==COVER_HELPER_SHA256==m['coverHelperSHA256']
 assert m['coverPolicy']=={'layouts':['SOM-Y0027','SOM-Y0050','SOM-Y0082'],'variants':14,'unchangedVariants':459,'roleOrder':['high-front','front','hero','right-rear','dimensioned-top']}
 for n in CACHE_ONLY_FILES:
  assert normalized_cache(before[n])==normalized_cache(content[n]), 'Only cache pins may change '+n
def integrity_result(before,content,m):
 audit=json.loads(before[INTEGRITY[0]]);scope=json.loads(before[INTEGRITY[1]]);inventory=json.loads(before[INTEGRITY[2]])
 rows={r['path']:r for r in audit['files']}
 assert TOMBSTONE in rows
 rows.pop(TOMBSTONE)
 for n,b in content.items():
  if n in rows:
   r=rows[n];r.update(sourceSHA256=r.get('sourceSHA256',r['sha256']),sourceBytes=r.get('sourceBytes',r['bytes']),sha256=sha(b),bytes=len(b))
  else:rows[n]={'path':n,'sha256':sha(b),'bytes':len(b),'revision':REVISION}
 audit.update(files=list(rows.values()),activePublishedRecords=len(rows),materialHomeRevision=REVISION)
 scope.update(coverOrderRevision=REVISION,frontFirstLayoutSKUs=['SOM-Y0027','SOM-Y0050','SOM-Y0082'],frontFirstVariants=14,materialHomeRevision=REVISION,homepageCancelled=True,homepageRedirectTarget='kombinasyonlar.html',removedPublicPages=[TOMBSTONE],deltaVersion=REVISION,deltaNewPhotos=0,newReadyHeroProducts=0,newPhysicalLayouts=0)
 out={INTEGRITY[0]:compact(audit),INTEGRITY[1]:compact(scope)}
 rows={r['path']:r for r in inventory['members']}
 assert TOMBSTONE in rows
 rows.pop(TOMBSTONE)
 for n,b in {**content,**out}.items():rows[n]={**rows.get(n,{}),'path':n,'sha256':sha(b),'bytes':len(b)}
 inventory.update(members=[rows[n]for n in sorted(rows)],materialHomeRevision=REVISION)
 out[INTEGRITY[2]]=compact(inventory)
 return out
def validate_products(sofa,m):
 for n,h in m['protectedFiles'].items():assert sha((sofa/safe(n)).read_bytes())==h,n
 index=json.loads((sofa/'assets/product-studio-v178/gallery-index.json').read_bytes());rows=index['products']
 assert len(rows)==473 and index['actualPhotoCount']==2365
 assert len({r['product']['layoutSKU']for r in rows})==100
 assert all(r['product']['layoutSKU']not in ['SOM-Y0083','SOM-Y0095','SOM-Y0097']for r in rows)
 photos={g['src'].removeprefix('./'):g['sha256']for r in rows for g in r['gallery']}
 assert len(photos)==2365 and all(len(r['gallery'])==5 and {g['viewId']for g in r['gallery']}==VIEWS for r in rows)
 assert sum(g['qualityApproved']is True for r in rows for g in r['gallery'])==75
 for n,h in photos.items():assert sha((sofa/safe(n)).read_bytes())==h,n
 return photos
def run(site,fixture=False):
 p=Path(__file__).resolve().parent;m=json.loads((p/'manifest.json').read_text());sofa=site/'sofa'
 assert m['type']=='front-covers-v204-01' and m['baselineCommit']==BASE_COMMIT
 assert m['products']==473 and m['photos']==2365 and m['layouts']==100
 assert len(m['deletions'])==1 and m['deletions'][0]['path']==TOMBSTONE
 before={}
 for n,h in m['expectedBaseFiles'].items():
  f=sofa/safe(n);assert f.is_file()and not f.is_symlink();b=f.read_bytes();assert sha(b)==h,n
  before[n]=b
 photos=validate_products(sofa,m);raw=b''
 for part in m['parts']:
  n=part['name'];assert '/'not in n and n.startswith('part-');b=(p/n).read_bytes()
  assert len(b)==part['bytes']and sha(b)==part['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];content={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members'])
  assert set(z.namelist())=={r['path']for r in m['members']}
  for r in m['members']:
   n=r['path'];safe(n);assert n in m['allowedPayloadPaths'] and n in ALLOWED
   b=z.read(n);assert len(b)==r['bytes']and sha(b)==r['sha256'];content[n]=b
 assert set(content)==ALLOWED
 for n,h in FROZEN_MATERIAL_SHA256.items():assert sha(content[n])==h,n
 assert m['frozenMaterialSHA256']==FROZEN_MATERIAL_SHA256
 removed_home_metadata=validate_homepage(before['ana-sayfa.html'],content['ana-sayfa.html'],m)
 validate_motion_page(before['soff-hareket-hikayeleri.html'],content['soff-hareket-hikayeleri.html'])
 for n in NAVIGATION_FILES:validate_navigation_file(n,before[n],content[n])
 validate_cover_module_changes(before,content,m)
 assert json.loads(before[MATERIAL_METADATA])==material_data(before['material-gallery.html'])
 assert json.loads(content[MATERIAL_METADATA])==material_data(content['material-gallery.html'])
 assert validate_html_shell(before['material-gallery.html'],content['material-gallery.html'])==m['htmlStylesheetCachePin']
 groups=validate_material_change(before['material-gallery.html'],content['material-gallery.html'],m)
 generated=integrity_result(before,content,m)
 for n,r in m['resultIntegrity'].items():assert len(generated[n])==r['bytes']and sha(generated[n])==r['sha256'],n
 delta=sum(len(b)-(sofa/safe(n)).stat().st_size for n,b in {**content,**generated}.items())-sum(r['bytes']for r in m['deletions'])
 assert delta==m['expectedSiteByteDelta']
 actualBefore=sum(f.stat().st_size for f in site.rglob('*')if f.is_file())
 assert actualBefore==(m['baselineSofaBytes']if fixture else m['previousVerifiedFullSiteBytes'])
 assert m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in {**content,**generated}.items():
  dest=sofa/safe(n);tmp=dest.with_name(dest.name+'.v204-tmp');tmp.write_bytes(b);os.replace(tmp,dest)
 for r in m['deletions']:
  dest=sofa/safe(r['path']);assert dest.is_file()and not dest.is_symlink()and sha(dest.read_bytes())==r['sha256'];dest.unlink()
 assert not(sofa/TOMBSTONE).exists()
 actualAfter=sum(f.stat().st_size for f in site.rglob('*')if f.is_file());assert actualAfter==actualBefore+delta
 assert validate_products(sofa,m)==photos
 print(json.dumps({'pass':True,'revision':REVISION,'layouts':100,'variants':473,'photos':2365,'materials':37,'removedPublicPages':[TOMBSTONE],'frontFirstVariants':14,'otherVariantCoversUnchanged':459,'homepageCancelled':True,'homepageRedirectPreservesQueryAndDropsHash':True,'premiumIcons':12,'mergedMaterialGroups':{k:len(v)for k,v in groups.items()},'all2365PhotoBytesExact':True,'allProductPricingAndRemovalDataExact':True,'sourceMastersChanged':0,'photosRepacked':0,'actualByteDelta':delta,'actualFullSiteBytes':None if fixture else actualAfter,'predictedFullSiteBytes':m['predictedFullSiteBytes'],'localSofaOnlyFixture':fixture}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',required=True,type=Path);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
