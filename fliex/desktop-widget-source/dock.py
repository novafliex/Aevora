from pathlib import Path as P
import os,yaml,uuid
p=P(os.environ['APPDATA'])/'com.seelen.seelen-ui/data/seelen-weg/state.yml'
d=yaml.safe_load(p.read_text(encoding='utf8'))
for i,(name,path,umid) in enumerate([('Agent2API',r'D:\AI\Tools\Agent2API\agent2api.exe','com.workbuddy.local-proxy'),('UU远程',r'D:\Software\GameViewer\GameViewer.exe','NetEase.uuyc')]):
 assert P(path).is_file()
 d['center']=[a for a in d['center'] if a.get('path','').lower()!=path.lower() and a.get('umid')!=umid]
 d['center'].insert(3+i,dict(type='AppOrFile',id=str(uuid.uuid4()),displayName=name,path=path,umid=umid,pinned=True,preventPinning=False,relaunch=dict(command=path,args=None,workingDir=str(P(path).parent),icon=None)))
p.write_text(yaml.safe_dump(d,allow_unicode=True,sort_keys=False,width=1000),encoding='utf8')
