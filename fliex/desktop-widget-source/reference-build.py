from pathlib import Path
p=Path('v6apply.py');s=p.read_text(encoding='utf8')
s=s.replace("screen.availLeft+w*(.049+offset)","screen.availLeft+w*.06").replace("h*(role==='clock'?.075:.275)","h*(role==='clock'?.126:.295)")
s=s.replace("Math.round(4+80*offset)","5")
s=s.replace('<h2>AI Workspace</h2>','<h2><span class="section-icon">✧</span>AI Workspace</h2>').replace('<h2 class="devheading">Development</h2>','<h2 class="devheading"><span class="section-icon">{ }</span>Development</h2>')
s=s.replace("css+read('v6.css')","css+read('v6.css')+read('reference.css')")
s=s.replace("P('entry.js').write_text(code,encoding='utf8')","""if role=='apps':
  code=code.replace("icon.textContent=''","icon.textContent=app.name==='Coursework'?'\\uE821':'\\uE8B7'")
 P('entry.js').write_text(code,encoding='utf8')""")
Path('reference-apply.py').write_text(s,encoding='utf8')
