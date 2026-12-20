import {Widget,invoke,SeelenCommand as C,subscribe,SeelenEvent} from '@seelen-ui/lib';
import {convertFileSrc} from '@tauri-apps/api/core';
import apps from './apps.json';
const widget=Widget.self, el=id=>document.getElementById(id);
await widget.init({saveAndRestoreLastRect:false,useThemes:false});
for(const app of apps){
 const button=document.createElement('button'), folder=app.path.startsWith('E:');
 const icon=document.createElement(folder?'span':'img');
 if(folder){icon.className='folder';icon.textContent='\uE8B7'}else{icon.src=app.icon;icon.alt=''}
 const label=document.createElement('span');
 label.textContent=app.name==='Coursework'?'Course':app.name;
 button.append(icon,label);
 button.onclick=()=>invoke(C.OpenFile,{path:app.path}).catch(console.error);
 el(app.group).append(button);
}
function clock(){
 const now=new Date();
 document.querySelector('time').textContent=now.toTimeString().slice(0,5);
 el('date').textContent=now.toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 setTimeout(clock,60010-Date.now()%60000);
}
clock();
let current,stamp,timer;
function fmt(n){return Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')}
function progress(){
 const t=current?.timeline,end=Number(t?.end||0)/1e9;
 const pos=Math.max(0,Math.min(end,Number(t?.position||0)/1e9+(current?.playing?(Date.now()-stamp)/1000:0)));
 el('fill').style.width=(end?100*pos/end:0)+'%';
 el('elapsed').textContent=fmt(pos);el('duration').textContent=fmt(end);
}
function update(list){
 current=list.find(x=>x.default)||list.find(x=>x.playing)||list[0];stamp=Date.now();
 el('song').textContent=current?.title||'QQ Music';
 el('artist').textContent=current?.author||current?.owner?.name||'Not playing';
 const art=current?.thumbnail;
 el('art').style.backgroundImage=art?'url("'+convertFileSrc(art)+'")':'none';
 el('art').textContent=art?'':'♫';
 el('play').textContent=current?.playing?'\uE769':'\uE768';
 el('play').title=current?.playing?'暂停':'播放';
 el('next').disabled=el('prev').disabled=!current;
 clearInterval(timer);progress();if(current?.playing)timer=setInterval(progress,1000);
}
for(const [id,cmd] of Object.entries({prev:C.MediaPrev,play:C.MediaTogglePlayPause,next:C.MediaNext})){
 el(id).onclick=()=> (current?invoke(cmd,{id:current.umid}):invoke(C.OpenFile,{path:'D:\\Software\\QQ Music\\QQMusic\\QQMusic2276.19.33.05\\QQMusic.exe'})).catch(console.error);
}
update([]);await subscribe(SeelenEvent.MediaSessions,e=>update(e.payload));
update(await invoke(C.GetMediaSessions));
async function layout(){
 const r=el('rail'),d=devicePixelRatio;
 const scale=Math.min(screen.width*.18/308,screen.height*.75/550);
 r.style.zoom=scale;
 const {width,height}=r.getBoundingClientRect();
 const right=Math.round((screen.availLeft+screen.width*.98)*d),top=Math.round((screen.availTop+(screen.availHeight-height)*.18)*d);
 await widget.setPosition({left:right-Math.ceil(width*d)-1,right,top,bottom:top+Math.ceil(height*d)+2});
}
await document.fonts.ready;await layout();await widget.ready();
screen.orientation.addEventListener('change',layout);
let dimensions='';
setInterval(()=>{const key=[screen.width,screen.height,devicePixelRatio,screen.availLeft,screen.availHeight].join();if(dimensions && key!==dimensions)layout();dimensions=key},3000);
