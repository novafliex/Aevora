from pathlib import Path as P
import os,yaml
base=P(os.environ['APPDATA'])/'com.seelen.seelen-ui'
p=P('v5apply.py')
s=p.read_text(encoding='utf8')
s=s.replace('AI WORKSPACE','AI Workspace').replace('>DEVELOPMENT<','>Development<')
s=s.replace('await widget.setPosition','await widget.setPosition')
# Wallpaper fragments are composited within each tile and blurred once by CSS.
s=s.replace("j=read('main.js');html=read('index.html')",'''common=common.replace("const left=Math.round(x*d),top=Math.round(y*d);","const left=Math.round(x*d),top=Math.round(y*d); if(role==='apps'){ const zoom=parseFloat(root.style.zoom)||1; for(const tile of root.querySelectorAll('button')){const r=tile.getBoundingClientRect();tile.style.setProperty('--wall-size',w/zoom+'px '+h/zoom+'px');tile.style.setProperty('--wall-pos',-(x+r.left-screen.availLeft)/zoom+'px '+-(y+r.top-screen.availTop)/zoom+'px'); }}")
common=common.replace("await img.decode();","await img.decode();root.style.setProperty('--wall-image','url('+JSON.stringify(url)+')');")
j=read('main.js');html=read('index.html')''')
s=s.replace(" (folder/'index.css').write_text(css,encoding='utf8')"," (folder/'index.css').write_text(css+read('v6.css'),encoding='utf8')")
# do not touch live dock layout or system tray in V6.
s=s[:s.index("p=base/'settings.json'")]
P('v6apply.py').write_text(s,encoding='utf8')
