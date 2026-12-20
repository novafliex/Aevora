<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { emit, listen } from "@tauri-apps/api/event";
  import { FileIcon } from "libs/ui/svelte/components/Icon";
  import { activatePlayer } from "libs/ui/music/activation";
  import { chooseSource, loadPrefs, savePrefs, loadLyrics, storeLyrics, linesAt, trackKey, preferenceKey, preferenceEvent, preferenceRequestEvent, lyricImportEvent, type DisplayMode, type MusicPrefs } from "libs/ui/music/policy";
  import {getQqLyrics} from "libs/ui/music/local-source";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";
  import MediaProgress from "./MediaProgress.svelte";
  import { globalState } from "../state.svelte";
  let prefs=$state(loadPrefs());
  let revision=$state(0);
  let message=$state("");
  const selected=$derived(chooseSource(globalState.sessions,prefs));
  let pos=$state(0);
  let stamp=$state(Date.now());
  let now=$state(Date.now());
  $effect(()=>{pos=Number(selected?.timeline.position || 0)/1e6;stamp=Date.now();now=stamp});
  $effect(()=>{if(!selected?.playing)return;const timer=setInterval(()=>{if(!document.hidden)now=Date.now()},250);return ()=>clearInterval(timer)});
  const current=$derived(Math.min(Number(selected?.timeline.end||0)/1e6,pos+(selected?.playing?now-stamp:0)));
  const lines=$derived.by(()=>{revision;return loadLyrics(selected)});
  const requestKey=$derived(selected?trackKey(selected):"");
  $effect(()=>{
    const key=requestKey,player=untrack(()=>selected);
    if(!key||!player||loadLyrics(player).length)return;
    let canceled=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    async function request(retry:boolean){
      const text=await getQqLyrics(player!);
      if(canceled||!selected||trackKey(selected)!==key)return;
      if(text){storeLyrics(player!,text);revision++;message="QQ Music local lyrics";}
      else if(retry)timer=setTimeout(()=>request(false),4500);
    }
    request(true);
    return ()=>{canceled=true;clearTimeout(timer)};
  });
  const index=$derived(linesAt(lines,current+prefs.offset));
  function patch(changes:Partial<typeof prefs>){prefs={...prefs,...changes};savePrefs(prefs);void emit(preferenceEvent, {...prefs})}
  async function importLrc(e:Event){
    const input=e.currentTarget as HTMLInputElement;
    const file=input.files?.[0],session=selected;
    if(!file||!session)return;
    const id=trackKey(session);
    try{
      const text=await file.text();
      if(!selected||trackKey(selected)!==id)throw new Error("The track changed while importing.");
      const imported=storeLyrics(session,text);
      void emit(lyricImportEvent, {key:id,text});
      revision++;
      patch({mode:"lyrics"});
      message=imported.length+" timed lyric lines imported";
    }catch(error){message=String(error)}
    input.value="";
  }
  onMount(()=>{
    const update=(event:StorageEvent)=>{if(event.key===preferenceKey)prefs=loadPrefs();if(event.key?.startsWith("fliex.music.lyrics."))revision++};
    window.addEventListener("storage",update);
    const listener=listen<MusicPrefs>(preferenceEvent,({payload})=>{prefs=payload;savePrefs(prefs)});
    void listener.then(()=>emit(preferenceRequestEvent));
    return ()=>{window.removeEventListener("storage",update);listener.then(unlisten=>unlisten())};
  });
</script>

{#if selected}
<section class="music-detail">
  <div class="detail-main">
    <button class="detail-cover" onclick={()=>activatePlayer(selected!).catch(e=>message=String(e))} title="Open current music player">
      {#if selected.thumbnail}<img src={convertFileSrc(selected.thumbnail)} alt="Album cover"/>{:else}<FileIcon class="cover" umid={selected.umid}/>{/if}
      <strong>{selected.title}</strong><small>{selected.author}</small>
    </button>
    <div class="detail-lyrics">
      {#if lines.length}
        <small>{lines[index-1]?.text || ""}</small>
        <strong>{lines[index]?.text || "…"}</strong>
        <small>{lines[index+1]?.text || ""}</small>
      {:else}
        <strong>{selected.title}</strong><small>Import a synchronized LRC file for this recording.</small>
      {/if}
      <MediaProgress session={selected}/>
      <MediaTransport session={selected}/>
    </div>
  </div>
  <div class="detail-settings">
    <label>Source <select value={prefs.manualId||""} onchange={e=>patch({manualId:e.currentTarget.value||null,lockedId:null})}><option value="">Auto</option>{#each globalState.sessions as s}<option value={s.umid}>{s.owner.name}</option>{/each}</select></label>
    <label>Mode <select value={prefs.mode} onchange={e=>patch({mode:e.currentTarget.value as DisplayMode})}><option value="song">Song information</option><option value="lyrics">Lyrics</option><option value="auto">Auto</option></select></label>
    <label>Lyrics offset (ms) <input type="number" min="-10000" max="10000" step="250" value={prefs.offset} onchange={e=>patch({offset:Math.max(-10000,Math.min(10000,Number(e.currentTarget.value)||0))})}/></label>
    <label class="import">Import LRC <input type="file" accept=".lrc,text/plain" onchange={importLrc}/></label>
  </div>
  {#if message}<small role="status">{message}</small>{/if}
</section>
{/if}
<style>
.music-detail{box-sizing:border-box;width:100%;min-width:0;padding:14px;border-radius:20px;color:#f5f5f6;background:#202126;border:1px solid #ffffff24;display:grid;gap:14px}
.detail-main{display:grid;grid-template-columns:110px minmax(0,1fr);gap:16px}
.detail-cover{display:grid;gap:6px;text-align:left;background:none;border:0;color:inherit;min-width:0;cursor:pointer}
.detail-cover img,.detail-cover :global(.cover){width:104px;height:104px;object-fit:cover;border-radius:12px}
.detail-cover strong,.detail-cover small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:108px}
.detail-lyrics{display:grid;gap:6px;align-items:center;min-width:0}.detail-lyrics strong{font-size:14px;overflow:hidden;text-overflow:ellipsis}.detail-lyrics small{color:#bbb;min-height:16px;font-size:12px}
.detail-lyrics :global(.media-session-progress){display:flex;align-items:center;gap:5px;font-size:10px;min-width:0}.detail-lyrics :global(.media-session-progress-bar){flex:1;min-width:0}
.detail-settings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;font-size:11px}.detail-settings label{display:flex;flex-direction:column;gap:4px;min-width:0}
.detail-settings select,.detail-settings input{background:#303139;border:1px solid #ffffff20;color:#fff;border-radius:7px;padding:5px;width:100%;min-width:0;max-width:100%;font:inherit}
</style>
