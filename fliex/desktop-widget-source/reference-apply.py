from pathlib import Path as P
import os,json,yaml,subprocess,uuid
base=P(os.environ['APPDATA'])/'com.seelen.seelen-ui'
read=lambda p:P(p).read_text(encoding='utf-8-sig')
common=read('common.txt')
origin=P(os.environ['FLIEX_WALL_PREVIEW']) if os.environ.get('FLIEX_WALL_PREVIEW') else next((P(os.environ['LOCALAPPDATA'])/'Packages/B9ECED6F.ASUSPCAssistant_qmba6cd70vzyy/LocalState/AsusOLEDShifter').glob('Origin-*.jpg'))
common=common.replace('__ORIGIN__',json.dumps(str(origin))).replace("screen.availLeft+(role==='apps'?w*.958-box.width:w*(role==='clock'?.049+offset:.049))","screen.availLeft+w*.06").replace("h*(role==='clock'?.075:.095)","h*(role==='clock'?.126:.295)")
common=common.replace("const brightness=role==='apps'?mean(62,6,15,12):mean(4,31,17,9);","const brightness=mean(5,14,16,16);root.classList.toggle('lightapps',brightness>150);const aiLight=mean(5,13,16,6)>125;const devLight=mean(5,21,16,7)>125;root.classList.toggle('aiLight',aiLight);root.classList.toggle('devLight',devLight);")
common=common.replace("brightness>42?'#18191efb':'#111318f9'","brightness>150?'rgba(255,255,255,.18)':brightness>65?'rgba(10,12,16,.20)':'rgba(220,230,245,.09)'")
common=common.replace("light?'#c4d1ea':offset?'#edc0b6':'#ddcbb4'","brightness>150?'#222':'#f4f4f4'")
common=common.replace("const left=Math.round(x*d),top=Math.round(y*d);","const left=Math.round(x*d),top=Math.round(y*d); if(role==='apps'){ const zoom=parseFloat(root.style.zoom)||1; for(const tile of root.querySelectorAll('button')){const r=tile.getBoundingClientRect();tile.style.setProperty('--wall-size',w/zoom+'px '+h/zoom+'px');tile.style.setProperty('--wall-pos',-(x+r.left-screen.availLeft)/zoom+'px '+-(y+r.top-screen.availTop)/zoom+'px'); }}")
common=common.replace("await img.decode();","await img.decode();")
common=common.replace('const data=ctx.getImageData(0,0,80,45).data;',"const data=ctx.getImageData(0,0,80,45).data;\n const fingerprint=canvas.toDataURL();\n if(role==='apps'&&signature!==fingerprint){\n   const back=document.createElement('canvas');back.width=640;back.height=360;\n   const scale=Math.max(back.width/img.width,back.height/img.height);\n   back.getContext('2d').drawImage(img,(back.width-img.width*scale)/2,(back.height-img.height*scale)/2,img.width*scale,img.height*scale);\n   root.style.setProperty('--wall-image','url('+back.toDataURL('image/jpeg',.83)+')');\n   signature=fingerprint;\n }\n")
j=read('main.js');html=read('index.html')
for role,name in [('clock','fliex-clock'),('apps','developer-shortcuts')]:
 if role=='clock':
  body=html[html.index('<header>'):html.index('<section>')];code=j[j.index('function clock'):j.index('let current')]
 else:
  body='<nav><div class="glass ai"><h2><span class="section-icon">✧</span>AI Workspace</h2><div id="ai" class="links"></div></div><h2 class="devheading"><span class="section-icon">{ }</span>Development</h2><div id="dev" class="links"></div></nav>'
  code="import apps from './apps.json';\n"+j[j.index('for(const app'):j.index('function clock')]
  code=code.replace("icon.textContent='\\uE8B7'","icon.textContent=''")
 code=common+code+"\nawait document.fonts.ready;await adapt();await layout();await widget.ready();setInterval(async()=>{await adapt();await layout()},60000);screen.orientation.addEventListener('change',layout);"
 if role=='apps':
  code=code.replace("icon.textContent=''","icon.textContent=app.name==='Coursework'?'\uE821':'\uE8B7'")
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
 (folder/'index.css').write_text(css+read('v6.css')+read('reference.css'),encoding='utf8')
