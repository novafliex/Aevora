<script lang="ts">
  import { getPlaybackClock } from "../state.svelte";
  const screen = getPlaybackClock();
  const tr=(zh:string,en:string)=>navigator.language.startsWith("zh")?zh:en;
  import { onMount, untrack } from "svelte";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { emit, listen } from "@tauri-apps/api/event";
  import { FileIcon } from "libs/ui/svelte/components/Icon";
  import { activatePlayer } from "libs/ui/music/activation";
  import { chooseSource, findSession, loadPrefs, sameSource, savePrefs, loadLyrics, storeLyrics, linesAt, trackKey, preferenceKey, preferenceEvent, preferenceRequestEvent, lyricImportEvent, sessionCapabilities, sessionIdentity, type DisplayMode, type MusicPrefs } from "libs/ui/music/policy";
  import { getQqLyrics, isQqMusic, showQqDesktopLyrics, supportsQqLocalLyrics } from "libs/ui/music/local-source";
  import { mediaPlaybackSample, playbackPositionMs, updatePlaybackAnchor, type PlaybackAnchor } from "libs/ui/music/playbackClock";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";
  import MediaProgress from "./MediaProgress.svelte";
  import { globalState } from "../state.svelte";
  let prefs=$state(loadPrefs());
  let revision=$state(0);
  let message=$state("");
  const selected=$derived(chooseSource(globalState.sessions,prefs));
  const manualValue=$derived.by(()=>{
    if(!prefs.manualId)return "";
    const pinned=prefs.manualInstance
      ? globalState.sessions.find(s=>sessionIdentity(s)===prefs.manualInstance&&sameSource(s.umid,prefs.manualId))
      : undefined;
    const match=pinned??globalState.sessions.find(s=>sameSource(s.umid,prefs.manualId));
    return match?sessionIdentity(match):"";
  });
  const capabilities=$derived(sessionCapabilities(selected));
  const canLyrics=$derived(capabilities.canShowLyrics);
  let anchor = $state.raw<PlaybackAnchor | null>(null);
  $effect(() => {
    const sample = mediaPlaybackSample(selected);
    const time = Date.now();
    const previous = untrack(() => anchor);
    const next = updatePlaybackAnchor(previous, sample, time);
    if (next !== previous) anchor = next;
  });
  const current = $derived(playbackPositionMs(anchor, screen.now));
  // Lyrics are only shown for sessions whose normalized capabilities expose a lyrics source.
  const lines=$derived.by(()=>{revision;return capabilities.canShowLyrics ? loadLyrics(selected) : []});
  const requestKey=$derived(selected && capabilities.canShowLyrics ? trackKey(selected) : "");
  $effect(()=>{
    const key=requestKey,player=untrack(()=>selected);
    message="";
    if(!key||!player||!supportsQqLocalLyrics(player)||loadLyrics(player).length)return;
    let canceled=false;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const identity=sessionIdentity(player);
    async function request(retry:boolean){
      const text=await getQqLyrics(player!);
      const now=selected;
      if(canceled||!now||sessionIdentity(now)!==identity||trackKey(now)!==key||loadLyrics(now).length)return;
      if(text){storeLyrics(player!,text);revision++;message=tr("QQ 音乐本地歌词","QQ Music local lyrics");}
      else if(retry)timer=setTimeout(()=>request(false),4500);
    }
    request(true);
    return ()=>{canceled=true;clearTimeout(timer)};
  });
  const index=$derived(linesAt(lines,current+prefs.offset));
  function patch(changes:Partial<typeof prefs>){prefs={...prefs,...changes};savePrefs(prefs);void emit(preferenceEvent, {...prefs})}
  let openingLyrics = $state(false);
  async function openDesktopLyrics() {
    const player = selected;
    if (!player || openingLyrics || !isQqMusic(player)) return;
    openingLyrics = true;
    const identity = sessionIdentity(player);
    const enabled = await showQqDesktopLyrics(player);
    openingLyrics = false;
    if (!selected || sessionIdentity(selected) !== identity) return;
    message = enabled
      ? tr("QQ 音乐桌面歌词已开启", "QQ Music desktop lyrics enabled")
      : tr("请展开 QQ 音乐主窗口，点击底栏的「词」。", "Open QQ Music and click the lyrics button on the playback bar.");
  }
  async function importLrc(e:Event){
    const input=e.currentTarget as HTMLInputElement;
    const file=input.files?.[0],session=selected;
    if(!file||!session)return;
    const id=trackKey(session);
    const identity=sessionIdentity(session);
    try{
      const text=await file.text();
      const now=selected;
      if(!now||sessionIdentity(now)!==identity||trackKey(now)!==id)throw new Error("The track changed while importing.");
      const imported=storeLyrics(session,text);
      void emit(lyricImportEvent, {key:id,text});
      revision++;
      patch({mode:"lyrics"});
      message=imported.length+tr(" 行歌词已导入"," timed lyric lines imported");
    }catch(error){message=String(error)}
    input.value="";
  }
  async function openPlayer() {
    const player = selected;
    if (!player || !findSession(globalState.sessions, player)) return;
    try { await activatePlayer(player); message = ""; } catch (e) { message = String(e); }
  }
  function setDisplayMode(value: DisplayMode) {
    if (value !== "song" && !canLyrics) return;
    if (value === "song" || selected) patch({mode:value});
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
    <button class="detail-cover" onclick={openPlayer} title={tr("打开当前播放器","Open current player")}>
      {#if selected.thumbnail}<img src={convertFileSrc(selected.thumbnail)} alt="Album cover"/>{:else}<FileIcon class="cover" umid={selected.umid}/>{/if}
      <strong>{selected.title}</strong><small>{selected.author}</small>
    </button>
    <div class="detail-lyrics">
      {#if lines.length}
        <small>{lines[index-1]?.text || ""}</small>
        <strong>{lines[index]?.text || "…"}</strong>
        <small>{lines[index+1]?.text || ""}</small>
      {:else}
        <strong>{selected.title}</strong>
        {#if isQqMusic(selected) && capabilities.canShowLyrics}
          <button class="setting" onclick={openDesktopLyrics} disabled={openingLyrics}>{tr("打开 QQ 音乐桌面歌词", "Show QQ Music desktop lyrics")}</button>
        {/if}
        {#if canLyrics}
          <small>{tr("导入 LRC 可在桌面栏内滚动显示。","Import LRC for synchronized lyrics inside the Dock.")}</small>
        {/if}
      {/if}
      <MediaProgress session={selected}/>
      <MediaTransport session={selected}/>
    </div>
  </div>
  <div class="detail-settings">
    <button class="setting" onclick={()=>patch({lockedId:prefs.lockedId?null:selected!.umid})}>{prefs.lockedId?tr("解除锁定","Unlock"):tr("锁定播放器","Lock player")}</button>
    <button class="setting" onclick={()=>patch({defaultId:selected!.umid,manualId:null,manualInstance:null,lockedId:null})}>{prefs.defaultId===selected.umid?"✓ ":""}{tr("设为默认播放器","Set default")}</button>
    <label>{tr("媒体来源","Source")} <select value={manualValue} onchange={e=>{const picked=globalState.sessions.find(s=>sessionIdentity(s)===e.currentTarget.value);patch({manualId:picked?.umid??null,manualInstance:picked?.instanceId??null,lockedId:null})}}><option value="">{tr("自动","Auto")}</option>{#each globalState.sessions as s}<option value={sessionIdentity(s)}>{s.owner.name}</option>{/each}</select></label>
    <label>{tr("显示模式","Mode")}<select value={prefs.mode} onchange={e=>void setDisplayMode(e.currentTarget.value as DisplayMode)}><option value="song">{tr("歌曲信息","Song information")}</option>{#if canLyrics}<option value="lyrics">{tr("滚动歌词","Lyrics")}</option><option value="auto">{tr("自动","Auto")}</option>{/if}</select></label>
    <label>{tr("歌词偏移 (毫秒)","Lyrics offset (ms)")}<input type="number" min="-10000" max="10000" step="250" value={prefs.offset} onchange={e=>patch({offset:Math.max(-10000,Math.min(10000,Number(e.currentTarget.value)||0))})}/></label>
    <label class="import">{tr("导入 LRC","Import LRC")}<input type="file" accept=".lrc,text/plain" onchange={importLrc}/></label>
  </div>
  {#if message}<small role="status">{message}</small>{/if}
</section>
{/if}
<style>
.music-detail{box-sizing:border-box;width:100%;min-width:0;padding:14px;border-radius:20px;color:#f5f5f6;background:#202126da;border:1px solid #ffffff24;display:grid;gap:14px}
.detail-main{display:grid;grid-template-columns:110px minmax(0,1fr);gap:16px}
.detail-cover{display:grid;gap:6px;text-align:left;background:none;border:0;color:inherit;min-width:0;cursor:pointer}
.detail-cover img,.detail-cover :global(.cover){width:104px;height:104px;object-fit:cover;border-radius:12px}
.detail-cover strong,.detail-cover small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:108px}
.detail-lyrics{display:grid;gap:6px;align-items:center;min-width:0}.detail-lyrics strong{font-size:14px;overflow:hidden;text-overflow:ellipsis}.detail-lyrics small{color:#bbb;min-height:16px;font-size:12px}
.detail-lyrics :global(.media-session-progress){display:flex;align-items:center;gap:5px;font-size:10px;min-width:0}.detail-lyrics :global(.media-session-progress-bar){flex:1;min-width:0}
.detail-settings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;font-size:11px}.detail-settings label{display:flex;flex-direction:column;gap:4px;min-width:0}
.setting{background:#ffffff0e;color:inherit;border:1px solid #ffffff22;border-radius:8px;padding:6px;font-size:12px;cursor:pointer}.setting:hover{background:#ffffff1e}
.detail-settings select,.detail-settings input{background:#303139;border:1px solid #ffffff20;color:#fff;border-radius:7px;padding:5px;width:100%;min-width:0;max-width:100%;font:inherit}
</style>
