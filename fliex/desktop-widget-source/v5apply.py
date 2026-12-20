from pathlib import Path as P
import os,json,yaml,subprocess,uuid
base=P(os.environ['APPDATA'])/'com.seelen.seelen-ui'
read=lambda p:P(p).read_text(encoding='utf-8-sig')
common=read('common.txt')
origin=P(os.environ['APPDATA'])/'Microsoft/Windows/Themes/TranscodedWallpaper'
common=common.replace('__ORIGIN__',json.dumps(str(origin))).replace("screen.availLeft+(role==='apps'?w*.958-box.width:w*(role==='clock'?.049+offset:.049))","screen.availLeft+w*(.049+offset)").replace("h*(role==='clock'?.075:.095)","h*(role==='clock'?.075:.275)")
common=common.replace("const brightness=role==='apps'?mean(62,6,15,12):mean(4,31,17,9);","const brightness=mean(Math.round(4+80*offset),14,16,16);root.classList.toggle('lightapps',brightness>150);const aiLight=mean(Math.round(4+80*offset),13,16,6)>125;const devLight=mean(Math.round(4+80*offset),21,16,7)>125;root.classList.toggle('aiLight',aiLight);root.classList.toggle('devLight',devLight);")
common=common.replace("brightness>42?'#18191efb':'#111318f9'","brightness>150?'rgba(255,255,255,.18)':brightness>65?'rgba(10,12,16,.20)':'rgba(220,230,245,.09)'")
common=common.replace("light?'#c4d1ea':offset?'#edc0b6':'#ddcbb4'","brightness>150?'#222':'#f4f4f4'")
j=read('main.js');html=read('index.html')
for role,name in [('clock','fliex-clock'),('apps','developer-shortcuts')]:
 if role=='clock':
  body=html[html.index('<header>'):html.index('<section>')];code=j[j.index('function clock'):j.index('let current')]
 else:
  body='<nav><div class="glass ai"><h2>AI WORKSPACE</h2><div id="ai" class="links"></div></div><h2 class="devheading">DEVELOPMENT</h2><div id="dev" class="links"></div></nav>'
  code="import apps from './apps.json';\n"+j[j.index('for(const app'):j.index('function clock')]
  code=code.replace("icon.textContent='\\uE8B7'","icon.textContent=''")
 code=common+code+"\nawait document.fonts.ready;await adapt();await layout();await widget.ready();setInterval(async()=>{await adapt();await layout()},60000);screen.orientation.addEventListener('change',layout);"
 P('entry.js').write_text(code,encoding='utf8')
 subprocess.run(['node','node_modules/esbuild/bin/esbuild','entry.js','--bundle','--format=esm','--outfile=compiled.js','--minify'],check=True)
 folder=base/'widgets'/name
 (folder/'index.js').write_bytes(P('compiled.js').read_bytes())
 (folder/'index.html').write_text(f'<main id="rail" data-role="{role}">{body}</main>',encoding='utf8')
 css=read('fliex.css')+"""
nav{border:0;background:none;box-shadow:none;padding:0;border-radius:0}
.glass,#dev button{background:linear-gradient(140deg,#ffffff20,transparent 35%,#ffffff06 80%),var(--base);border:1px solid #ffffff50;box-shadow:inset 1px 1px 0 #ffffff32,inset -1px -1px 0 #ffffff10,0 5px 16px #00000015;border-radius:21px;backdrop-filter:blur(12px)}
.glass{padding:15px 16px 13px}
h2{font-size:12px;font-weight:500;letter-spacing:2px;color:inherit}h2:after{display:none}
#ai{margin:14px 0 0;grid-template-columns:repeat(3,1fr)}
#ai button{padding:5px;gap:7px}#ai img{width:34px;height:34px}
.devheading{margin:14px 0 8px 2px}
#dev{margin:0;grid-template-columns:repeat(2,1fr);gap:11px}
#dev button{height:57px;display:flex;align-items:center;justify-content:flex-start;gap:11px;padding:10px 13px;border-radius:17px;font-size:14px}
#dev img{width:29px;height:29px}
#dev button:hover,.glass:hover{border-color:#ffffff85}button{transition:transform .15s,background .15s,border-color .15s}button:active{transform:scale(.97)}
.aiLight .ai{color:#13161a;background:linear-gradient(135deg,#ffffff30,#ffffff12),rgba(255,255,255,.19)}.devLight #dev button,.devLight .devheading{color:#171a20}.devLight #dev button{background:linear-gradient(135deg,#ffffff30,#ffffff12),rgba(255,255,255,.18)}
.folder{width:29px;height:21px;flex:none}.lightapps .folder{background:linear-gradient(#a1a7af,#646b76)}
"""
 (folder/'index.css').write_text(css,encoding='utf8')
p=base/'settings.json'
d=json.loads(read(p));d['byWidget']['@local/fliex-music']['enabled']=False
p.write_text(json.dumps(d,ensure_ascii=False,indent=2),encoding='utf8')
p=base/'data/seelen-fancy-toolbar/state.yml';d=yaml.safe_load(read(p));d['left']=[];d['right']=['@seelen/tb-system-tray','@seelen/tb-network-popup','@seelen/tb-media-popup','@default/power','@seelen/tb-quick-settings'];p.write_text(yaml.safe_dump(d,sort_keys=False),encoding='utf8')
p=base/'data/seelen-weg/state.yml';d=yaml.safe_load(read(p))
for a in d['center']:
 if a.get('type')=='AppOrFile':a['pinned']=a.get('displayName') in ['File Explorer','Google Chrome','Weixin','ChatGPT']
d['center']=[a for a in d['center'] if a.get('type')!='Media']
d['right']=[{'type':'Media','id':str(uuid.uuid4())}]
p.write_text(yaml.safe_dump(d,sort_keys=False,allow_unicode=True,width=1000),encoding='utf8')
p=base/'themes/editorial/metadata.yml'
s=read(p).replace('rgba(20,22,28,.94)','rgba(25,27,33,.60)')
s=s if '.media-session-container:after' in s else s.replace('  "@seelen/fancy-toolbar":','''    .taskbar {border:1px solid #ffffff38!important;backdrop-filter:blur(12px)}
    .weg-item-drag-container:has(.media-session-title-default) {display:none!important}
    .weg-item-drag-container:has([data-tooltip*="QQ音乐"]) .weg-item-overlay {display:none}
    .media-session-container {width:260px!important;margin-left:5px;border-left:1px solid #ffffff45!important;border-radius:0!important;padding-left:9px!important}
    .media-session-blurred-thumbnail-container,.media-session-app-icon {display:none!important}
    .media-session {align-items:center!important;gap:8px}
    .media-session-thumbnail-container {width:32px!important;height:32px!important}
    .media-session-thumbnail {border-radius:6px;object-fit:cover!important}
    .media-session-info {display:flex!important;flex-direction:row!important;gap:7px;padding:0!important}
    .media-session-title {display:none!important}
    .media-session-container[data-tooltip] .media-session-info:before {content:attr(data-tooltip);display:none}
    .media-session-container:after {content:attr(data-tooltip);position:absolute;left:49px;right:98px;top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:12px "Segoe UI";color:#fff;pointer-events:none}
    .media-session-info .media-session-actions {margin-left:auto;color:#fff!important}
    .media-session-actions button {padding:3px!important}
    .media-session-open {z-index:2;width:40px!important;right:auto!important}
    .media-session-info {z-index:3;pointer-events:none}
    .media-session-info button {pointer-events:auto}
  "@seelen/fancy-toolbar":''')
p.write_text(s,encoding='utf8')
