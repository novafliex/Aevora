import {Widget,invoke,SeelenCommand as C,subscribe,SeelenEvent} from '@seelen-ui/lib';
import {convertFileSrc} from '@tauri-apps/api/core';
const widget=Widget.self,el=id=>document.getElementById(id);
await widget.init({saveAndRestoreLastRect:false,useThemes:false});
const root=el('rail'),role=root.dataset.role;
let offset=.078,signature='';
async function layout(){
 const d=devicePixelRatio,w=screen.width,h=screen.height;
 root.style.zoom=Math.min(w/1600,h/900);
 const box=root.getBoundingClientRect();
 const x=screen.availLeft+w*.06;
 const y=screen.availTop+(role==='music'?screen.availHeight-h*.103-box.height:h*(role==='clock'?.126:.295));
 const left=Math.round(x*d),top=Math.round(y*d); if(role==='apps'){ const zoom=parseFloat(root.style.zoom)||1; for(const tile of root.querySelectorAll('button')){const r=tile.getBoundingClientRect();tile.style.setProperty('--wall-size',w/zoom+'px '+h/zoom+'px');tile.style.setProperty('--wall-pos',-(x+r.left-screen.availLeft)/zoom+'px '+-(y+r.top-screen.availTop)/zoom+'px'); }}
 await widget.setPosition({left,top,right:left+Math.ceil(box.width*d)+2,bottom:top+Math.ceil(box.height*d)+2});
}
async function adapt(){
 const path="C:\\Users\\25739\\AppData\\Local\\Packages\\B9ECED6F.ASUSPCAssistant_qmba6cd70vzyy\\LocalState\\AsusOLEDShifter\\Origin-HKC2441#4&1d4bfa&0&UID4145#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}.jpg";
 const url=convertFileSrc(path)+'?v='+Math.floor(Date.now()/60000);
 const img=new Image();img.crossOrigin='anonymous';img.src=url;
 try{
 await img.decode();
 const canvas=document.createElement('canvas');canvas.width=80;canvas.height=45;
 const ctx=canvas.getContext('2d'),s=Math.max(80/img.width,45/img.height);
 ctx.drawImage(img,(80-img.width*s)/2,(45-img.height*s)/2,img.width*s,img.height*s);
 const data=ctx.getImageData(0,0,80,45).data;
 const fingerprint=canvas.toDataURL();
 if(role==='apps'&&signature!==fingerprint){
   const back=document.createElement('canvas');back.width=640;back.height=360;
   const scale=Math.max(back.width/img.width,back.height/img.height);
   back.getContext('2d').drawImage(img,(back.width-img.width*scale)/2,(back.height-img.height*scale)/2,img.width*scale,img.height*scale);
   root.style.setProperty('--wall-image','url('+back.toDataURL('image/jpeg',.83)+')');
   signature=fingerprint;
 }

 function mean(x,y,w,h){
 let sum=0;
 for(let i=x;i<x+w;i++)for(let j=y;j<y+h;j++){
 const k=(j*80+i)*4;sum+=data[k]*.21+data[k+1]*.72+data[k+2]*.07;
 }
 return sum/(w*h);
 }
 const light=mean(4,5,16,7)>143;
 offset=!light&&(mean(8,0,1,8)>55||mean(7,0,1,8)>70||data[(16*80+52)*4]>130&&data[(16*80+52)*4+1]<70)?.078:0;
 root.classList.toggle('light',light);
 const brightness=mean(5,14,16,16);root.classList.toggle('lightapps',brightness>150);const aiLight=mean(5,13,16,6)>125;const devLight=mean(5,21,16,7)>125;root.classList.toggle('aiLight',aiLight);root.classList.toggle('devLight',devLight);
 root.style.setProperty('--base',brightness>150?'rgba(255,255,255,.18)':brightness>65?'rgba(10,12,16,.20)':'rgba(220,230,245,.09)');
 root.style.setProperty('--accent',brightness>150?'#222':'#f4f4f4');
 }catch(e){console.warn(String(e))}
}
import apps from './apps.json';
for(const app of apps){
 const button=document.createElement('button'), folder=app.path.startsWith('E:');
 const icon=document.createElement(folder?'span':'img');
 if(folder){icon.className='folder';icon.textContent=app.name==='Coursework'?'':''}else{icon.src=app.icon;icon.alt=''}
 const label=document.createElement('span');
 label.textContent=app.name==='Coursework'?'Course':app.name;
 button.append(icon,label);
 button.onclick=()=>invoke(C.OpenFile,{path:app.path}).catch(console.error);
 el(app.group).append(button);
}

await document.fonts.ready;await adapt();await layout();await widget.ready();setInterval(async()=>{await adapt();await layout()},60000);screen.orientation.addEventListener('change',layout);