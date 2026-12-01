from pathlib import Path,PurePosixPath
import argparse,hashlib,io,json,os,zipfile
sha=lambda b:hashlib.sha256(b).hexdigest()
def safe(name):
 p=PurePosixPath(name);assert name and not p.is_absolute() and p.as_posix()==name and '..'not in p.parts and '.git'not in p.parts and chr(92)not in name;return Path(*p.parts)
def inv(root):
 assert not any(p.is_symlink()for p in root.rglob('*'))
 return{p.relative_to(root).as_posix():{'bytes':p.stat().st_size,'sha256':sha(p.read_bytes())}for p in sorted(root.rglob('*'))if p.is_file()}
def total(root):return sum(p.stat().st_size for p in root.rglob('*')if p.is_file())
def verify(root,rows):
 for name,row in rows.items():
  p=root/safe(name);assert p.is_file() and not p.is_symlink();b=p.read_bytes();assert len(b)==row['bytes']and sha(b)==row['sha256'],name
def run(site,fixture):
 folder=Path(__file__).resolve().parent;m=json.loads((folder/'manifest.json').read_bytes());media=m['scope']=='media';out=site if media else site/'sofa'
 assert m['revision']=='216-11'and m['teamColourAppendOnly']and m['publicationAuthorized'];assert(m['layouts'],m['products'],m['photos'],m['studioSets'],m['newTeams'])==(100,719,3435,14,2)
 assert set(m['newTeamIDs'])=={'SET-321-06','SET-221-06'}and m['allOriginalTwelveTeamsPreserved']
 baseline=m['baselineFixtureBytes']if fixture else m['previousVerifiedFullSiteBytes'];assert total(site)==baseline and inv(out)==m['baseFiles'];verify(out,m['protectedFiles'])
 raw=b''
 for row in m['parts']:
  b=(folder/safe(row['name'])).read_bytes();assert len(b)==row['bytes']<2*1024*1024 and sha(b)==row['sha256'];raw+=b
 assert len(raw)==m['archiveBytes']and sha(raw)==m['archiveSHA256'];payload={}
 with zipfile.ZipFile(io.BytesIO(raw))as z:
  assert len(z.namelist())==len(set(z.namelist()))==len(m['members']);assert set(z.namelist())=={r['path']for r in m['members']}
  for row in m['members']:
   n=row['path'];safe(n);b=z.read(n);assert len(b)==row['bytes']and sha(b)==row['sha256']
   if media:
    assert n.startswith(m['exactPrefix']+'/')
    if n.endswith('.avif'):assert b[4:8]==b'ftyp'and any('/'+x+'/'in n for x in m['newTeamIDs'])
    else:
     assert n.endswith('.json')and '/catalogue/teams-'in n;data=json.loads(b);assert data['version']==216 and data['type']=='source-bound-team-colour-append';assert{r['id']for r in data['sets']}==set(m['newTeamIDs'])
     for row in data['sets']:assert row['photo']==m['newPublicPhotos'][row['id']]and row['agentReviewed']and row['qaApproved']is False and row['qualityApproved']is False
   else:assert n in{'takimlar.html','takimlar.js','team-colour-registry-v216.js','VIEW-SCOPE-PUBLICATION.json','INTERFACE-OVERRIDES.json','PACKAGE-MEMBERS.json'}and b'/Users/'not in b and b'127.0.0.1'not in b
   payload[n]=b
 assert set(payload)==set(m['changedPaths']);assert len(payload)==(3 if media else 6)
 delta=sum(len(b)-((out/safe(n)).stat().st_size if(out/safe(n)).exists()else 0)for n,b in payload.items());assert delta==m['expectedSiteByteDelta'];assert m['previousVerifiedFullSiteBytes']+delta==m['predictedFullSiteBytes']<1000000000
 for n,b in payload.items():
  p=out/safe(n);p.parent.mkdir(parents=True,exist_ok=True);tmp=p.with_name(p.name+'.216-team-tmp');tmp.write_bytes(b);os.replace(tmp,p)
 assert total(site)==baseline+delta and inv(out)==m['finalFiles'];verify(out,m['protectedFiles'])
 if not media:
  doc=json.loads((out/'PACKAGE-MEMBERS.json').read_bytes());verify(out,{r['path']:r for r in doc['members']});assert len(json.loads((out/'assets/studio-sets/v206/catalogue.json').read_bytes())['sets'])==12
 print(json.dumps({'pass':True,'revision':'216-11','scope':m['scope'],'actualFixtureBytes':total(site),'fullSiteBytes':m['predictedFullSiteBytes'],'allProtectedFilesExact':True,'layouts':100,'products':719,'photos':3435,'studioSets':14,'newTeams':2,'newTeamIDs':m['newTeamIDs']}))
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--site',type=Path,required=True);p.add_argument('--local-sofa-fixture',action='store_true');a=p.parse_args();run(a.site.resolve(),a.local_sofa_fixture)
