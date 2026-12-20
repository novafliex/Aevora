from pathlib import Path as P
import os,json,subprocess,yaml
b=P(os.environ['APPDATA'])/'com.seelen.seelen-ui'
origin=next((P(os.environ['LOCALAPPDATA'])/'Packages/B9ECED6F.ASUSPCAssistant_qmba6cd70vzyy/LocalState/AsusOLEDShifter').glob('Origin-*.jpg'))
read=lambda name:P(name).read_text(encoding='utf-8-sig')
common=read('common.txt').replace('__ORIGIN__',json.dumps(str(origin)))
js=read('main.js')
html=read('index.html')
for role,name in [('clock','fliex-clock'),('music','fliex-music'),('apps','developer-shortcuts')]:
 folder=b/'widgets'/name
 folder.mkdir(exist_ok=True)
 if role=='clock':
  body=html[html.index('<header>'):html.index('<section>')]
  code=js[js.index('function clock'):js.index('let current')]
 elif role=='apps':
  body='<nav><h2>AI WORKSPACE</h2><div id="ai" class="links"></div><h2>DEVELOPMENT</h2><div id="dev" class="links"></div></nav>'
  code="import apps from './apps.json';\n"+js[js.index('for(const app'):js.index('function clock')]
  code=code.replace("icon.textContent='\\uE8B7'","icon.textContent=''").replace('button.append(icon,label);',"""const tile=document.createElement('span');tile.className='tile';tile.append(icon);button.append(tile,label);
 button.addEventListener('click',()=>{button.classList.add('busy');setTimeout(()=>button.classList.remove('busy'),500)});""")
 else:
  body=html[html.index('<section>'):html.index('<div id="ai"')].replace('id="line"','id="line" role="slider" aria-label="播放进度" tabindex="0"')
  body=body.replace('<div class="track">','<div class="track" role="button" tabindex="0" title="打开 QQ 音乐">')
  code=js[js.index('let current'):js.index('async function layout')]
  code=code.replace('stamp=Date.now();','stamp=Date.now();root.style.visibility=current?"visible":"hidden";if(mounted) syncVisibility();').replace('update([]);','let mounted=false;function syncVisibility(){return current?widget.show():widget.hide()}\nupdate([]);')
  code+="""
const track=document.querySelector('.track');
track.onclick=()=>invoke(C.OpenFile,{path:'D:\\\\Software\\\\QQ Music\\\\QQMusic\\\\QQMusic2276.19.33.05\\\\QQMusic.exe'}).catch(console.error);
track.onkeydown=e=>{if(e.key==='Enter'||e.key===' ')track.click()};
const line=el('line');
function seek(fraction){
 if(!current?.timeline.end)return;
 const position=Math.round(Math.max(0,Math.min(1,fraction))*Number(current.timeline.end));
 invoke(C.MediaSeek,{id:current.umid,position}).catch(console.error);
}
line.onpointerdown=e=>line.setPointerCapture(e.pointerId);
line.onpointerup=e=>{const box=line.getBoundingClientRect();seek((e.clientX-box.left)/box.width)};
line.onkeydown=e=>{if(current&&['ArrowLeft','ArrowRight'].includes(e.key))seek((Number(current.timeline.position)+(e.key==='ArrowLeft'?-5:5)*1e9)/Number(current.timeline.end))};
"""
 code=common+code+"""
await document.fonts.ready;await adapt();await layout();
await widget.ready({show:role!=='music'||!!current});
"""+('mounted=true;' if role=='music' else '')+"""
setInterval(async()=>{await adapt();await layout()},60000);
screen.orientation.addEventListener('change',layout);
window.matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change',layout);
"""
 P('entry.js').write_text(code,encoding='utf8')
 subprocess.run(['node','node_modules/esbuild/bin/esbuild','entry.js','--bundle','--format=esm','--outfile=compiled.js','--minify'],check=True)
 (folder/'index.js').write_bytes(P('compiled.js').read_bytes())
 (folder/'index.css').write_text(read('fliex.css'),encoding='utf8')
 (folder/'index.html').write_text(f'<main id="rail" data-role="{role}">{body}</main>',encoding='utf8')
 (folder/'metadata.yml').write_text(read('metadata.yml').replace('developer-shortcuts',name).replace('Developer shortcuts','FLIEX '+role).replace('AI and development launchers','FLIEX '+role),encoding='utf8')
p=b/'settings.json'
d=json.loads(read(p))
for name in ['fliex-clock','fliex-music']:d['byWidget']['@local/'+name]={'enabled':True}
p.write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf8')
p=b/'data/seelen-fancy-toolbar/state.yml'
d=yaml.safe_load(read(p))
d['left']=[dict(id='0059c312-36ed-4fec-95d0-415a3b2cddb9',scopes=[],template='return "F L I E X"',style={'fontFamily':'Bahnschrift','fontWeight':'600','fontSize':'12px'},remoteData={})]
d['right']=['@seelen/tb-network-popup','@seelen/tb-media-popup','@default/power','@seelen/tb-quick-settings']
p.write_text(yaml.safe_dump(d,sort_keys=False),encoding='utf8')
p=b/'themes/editorial/metadata.yml'
p.write_text(read(p).replace('rgba(17,18,21,.62)','rgba(20,22,28,.94)').replace('rgba(12,13,16,.54)','rgba(12,13,16,.15)'),encoding='utf8')
