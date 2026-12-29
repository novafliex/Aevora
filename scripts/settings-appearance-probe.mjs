import fs from "node:fs";
import path from "node:path";
import {stripTypeScriptTypes} from "node:module";
import {signal} from "@preact/signals";
import {createHash} from "node:crypto";
const src=fs.readFileSync(path.resolve(process.argv[2],"src/ui/react/settings/state/appearance.ts"),"utf8");
const code=stripTypeScriptTypes(src).replace(/^import .*;$/gm,"").replace(/^export /gm,"");
const storage=new Map();
const localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
const gate=Promise.withResolvers();
const errors=[];
let calls=0;
const invoke=()=>++calls===1?gate.promise:Promise.resolve();
const api=new Function("signal","invoke","message","localStorage",code+"\nreturn {patchAppearance,appearance};")(signal,invoke,{error:e=>errors.push(e)},localStorage);
const initial=api.appearance.value;
const first=api.patchAppearance({themeMode:"light",dock:{opacity:47}});
const later=api.patchAppearance({media:{opacity:73}});
await new Promise(r=>setImmediate(r));
gate.reject(Error("first write rejected"));
const status=await Promise.all([first,later]);
const actual=api.appearance.value;
const report={hash:createHash("sha256").update(src).digest("hex"),status,errors,
  media:{expected:73,actual:actual.media.opacity},
  dock:{expected:initial.dock.opacity,actual:actual.dock.opacity},
  theme:{expected:initial.themeMode,actual:storage.get("aevora.settings.mode")}};
console.log(JSON.stringify(report,null,2));
if(status[0]!==false||status[1]!==true||[report.media,report.dock,report.theme].some(x=>x.expected!==x.actual)) process.exitCode=1;
