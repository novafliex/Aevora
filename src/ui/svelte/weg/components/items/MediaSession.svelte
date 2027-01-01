

<script lang="ts">
  import { activity } from "libs/ui/music/activity.svelte";
  const screen = activity();
  const tr = (zh: string, en: string) => navigator.language.startsWith("zh") ? zh : en;
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { Alignment, type ContextMenuItem, type ContextMenuCallbackPayload, type MediaPlayer, type WidgetId } from "@seelen-ui/lib/types";
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { emit, listen } from "@tauri-apps/api/event";
  import { untrack, onMount } from "svelte";
  import { FileIcon, Icon } from "libs/ui/svelte/components/Icon/index.ts";
  import { activatePlayer } from "libs/ui/music/activation";
  import { chooseSource, findSession, formatTime, linesAt, loadLyrics, loadPrefs, savePrefs, preferenceKey, preferenceEvent, preferenceRequestEvent, lyricImportEvent, sameSource, sameSession, sessionCapabilities, sessionIdentity, trackKey, storeLyrics, type DisplayMode, type MusicPrefs } from "libs/ui/music/policy";
  import { getQqLyrics, supportsQqLocalLyrics } from "libs/ui/music/local-source";
  import { mediaPlaybackSample, playbackPositionMs, timelineChanged, updatePlaybackAnchor, type PlaybackAnchor } from "libs/ui/music/playbackClock";
  import MediaTransport from "libs/ui/svelte/components/MediaTransport.svelte";
  import { players } from "../../state/getters.svelte";
  import { dockStateActions } from "../../state/items.svelte";
  import { dockShouldBeHidden } from "../../state/hidden.svelte";
  import { triggerWidget } from "../../pluginEval.svelte";
  import { musicMenuItems } from "../../appManagement/menuGeometry";
  import type { MediaWegItem } from "../../types";
  import { dismissPreviewWidget } from "../../previewWidget.ts";

  let { item }: { item: MediaWegItem } = $props();
  let prefs = $state(loadPrefs());
  let session = $state<MediaPlayer | null>(null);
  let stale = $state(false);
  let playbackAnchor = $state.raw<PlaybackAnchor | null>(null);
  let wallTime = $state(Date.now());
  let seekPosition = $state<number | null>(null);
  let seekingTrackKey: string | null = null;
  let error = $state("");
  let lyricRevision = $state(0);
  let grace: ReturnType<typeof setTimeout> | undefined;
  const callbackEvent = "fliex::music-menu::" + untrack(() => item.id);
  // Identity of the session the open context menu was built for. Every action from that
  // menu is validated against the session that is active now, so a menu opened before a
  // track/instance switch can never touch the new session.
  let menuTarget: { umid: string; instanceId?: string | null } | null = null;
  const capabilities = $derived(sessionCapabilities(session));
  const canLyrics = $derived(capabilities.canShowLyrics);
  function updatePrefs(changes: Partial<typeof prefs>) { prefs = { ...prefs, ...changes }; savePrefs(prefs); void emit(preferenceEvent, { ...prefs }); }
  // Only an explicit request for lyrics may open the player's own overlay.
  // A background song change or a restored preference must not open windows.
  async function selectMode(mode: DisplayMode) {
    const player = session;
    // Capability gate: only sessions with a synchronized lyrics source allow lyrics mode.
    if (mode !== "song" && !capabilities.canShowLyrics) return;
    updatePrefs({ mode });
    if (mode === "song" || !player || stale || loadLyrics(player).length) return;
    if (!supportsQqLocalLyrics(player)) return;
    const key = trackKey(player);
    const identity = sessionIdentity(player);
    const text = await getQqLyrics(player);
    const current = session;
    if (prefs.mode === "song" || stale || !current || sessionIdentity(current) !== identity || !sameSession(current, player) || trackKey(current) !== key || loadLyrics(current).length) return;
    if (text) {
      storeLyrics(player, text);
      lyricRevision++;
      return;
    }
    // Never auto-open QQ Music's separate desktop-lyrics window from the Dock
    // capsule toggle. When no local LRC is available the capsule stays in song
    // info mode; QQ desktop lyrics remain an explicit opt-in from media details.
  }
  function displayDetails() { triggerWidget("@seelen/media-popup" as WidgetId, item.id); }
  async function openPlayer(target: MediaPlayer | null = session) {
    if (!target) return;
    // The session may have been replaced while the menu was open; never open a different one.
    if (!findSession(players.value, target)) { error = tr("媒体会话已切换", "Media session changed"); return; }
    try { await activatePlayer(target); error = ""; }
    catch (e) { error = String(e); displayDetails(); }
  }
  $effect(() => {
    const available = players.value, previous = untrack(() => session);
    const next = chooseSource(available, prefs, previous);
    // A previous session is only considered "missing" when neither its app nor — for
    // multi-session apps — its exact instance is still present.
    const missing = !!previous && !findSession(available, previous);
    const protectedSource = previous && [prefs.lockedId, prefs.manualId, prefs.defaultId].some(id => sameSource(id, previous.umid));
    const explicit = prefs.lockedId || prefs.manualId;
    if (missing && protectedSource && (!explicit || sameSource(explicit, previous.umid))) {
      stale = true;
      grace ??= setTimeout(() => { grace = undefined; session = chooseSource(players.value, prefs, null); stale = false; }, 12000);
    } else { clearTimeout(grace); grace = undefined; session = next; stale = false; }
  });
  $effect(() => {
    const sample = mediaPlaybackSample(session, !!session?.playing && !stale);
    const time = Date.now();
    const previous = untrack(() => playbackAnchor);
    const next = updatePlaybackAnchor(previous, sample, time);
    if (next !== previous) { playbackAnchor = next; wallTime = time; }
    if (timelineChanged(previous, sample)) seekPosition = null;
  });
  $effect(() => {
    const anchor = playbackAnchor;
    if (!anchor?.sample.playing || !screen.active || dockShouldBeHidden.value) return;
    // Lyrics mode is only meaningful when the current session advertises a lyrics source;
    // a capability/kind change clears the old lines without touching the clock.
    const lines = prefs.mode === "song" || !capabilities.canShowLyrics ? [] : lyrics;
    const offset = prefs.offset;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const time = Date.now();
      wallTime = time;
      const playback = playbackPositionMs(anchor, time);
      if (anchor.endMs > anchor.startMs && playback >= anchor.endMs) return;
      const at = playback + offset;
      const next = lines[linesAt(lines, at) + 1]?.at;
      timer = setTimeout(tick, Math.max(16, Math.min(500, next === undefined ? 500 : next - at)));
    };
    tick(); return () => clearTimeout(timer);
  });
  const duration = $derived(Math.max(0, Number(session?.timeline.end || 0) / 1e6));
  const position = $derived(seekPosition ?? playbackPositionMs(playbackAnchor, wallTime));
  const lyrics = $derived.by(() => { lyricRevision; return loadLyrics(session); });
  const lyricRequestKey = $derived(session && prefs.mode !== "song" && capabilities.canShowLyrics ? trackKey(session) : "");
  $effect(() => {
    const key = lyricRequestKey, player = untrack(() => session);
    if (!key || !player || !supportsQqLocalLyrics(player) || loadLyrics(player).length) return;
    let canceled = false, timer: ReturnType<typeof setTimeout> | undefined;
    const identity = sessionIdentity(player);
    async function request(retry: boolean) {
      const text = await getQqLyrics(player!);
      const now = session;
      if (canceled || !now || sessionIdentity(now) !== identity || !sameSession(now, player!) || trackKey(now) !== key || loadLyrics(now).length) return;
      if (text) { storeLyrics(player!, text); lyricRevision++; } else if (retry) timer = setTimeout(() => request(false), 4500);
    }
    void request(true); return () => { canceled = true; clearTimeout(timer); };
  });
  const lyricIndex = $derived(linesAt(lyrics, position + prefs.offset));
  const showLyrics = $derived(prefs.mode !== "song" && capabilities.canShowLyrics && lyrics.length > 0 && lyricIndex >= 0);
  const title = $derived(showLyrics ? lyrics[lyricIndex]?.text || session?.title : session?.title);
  const subtitle = $derived(showLyrics ? session?.title : session?.author);
  const cover = $derived(session?.thumbnail ? convertFileSrc(session.thumbnail) : null);
  function beginSeek(e: Event) {
    if (!session || stale || !capabilities.seek) return;
    const key = trackKey(session);
    seekingTrackKey ??= key;
    if (seekingTrackKey === key) seekPosition = Number((e.currentTarget as HTMLInputElement).value);
  }
  function cancelSeek() { seekingTrackKey = null; seekPosition = null; }
  async function endSeek(e: Event) {
    const target = session;
    const key = seekingTrackKey;
    seekingTrackKey = null;
    if (!target || stale || !capabilities.seek || !target.availableControls.seek || (key && trackKey(target) !== key)) {
      seekPosition = null;
      return;
    }
    const requested = Number((e.currentTarget as HTMLInputElement).value);
    seekPosition = requested;
    const instanceId = sessionIdentity(target);
    try {
      await invoke(SeelenCommand.MediaSeek, { id: target.umid, instanceId, position: Math.round(requested * 1e6) });
    } catch (e) { error = String(e); seekPosition = null; }
  }
  function menuItem(key: string, label: string, icon: string, checked?: boolean): ContextMenuItem { return { type: "Item", key, label, icon, checked, callbackEvent }; }
  function onContextMenu(e: MouseEvent) {
    e.preventDefault(); e.stopPropagation();
    dismissPreviewWidget();
    menuTarget = session ? { umid: session.umid, instanceId: session.instanceId } : null;
    const caps = capabilities;
    void invoke(SeelenCommand.TriggerContextMenu, { menu: {
      identifier: crypto.randomUUID(),
      items: musicMenuItems(prefs, callbackEvent, navigator.language.startsWith("zh"), menuItem, {
        canLyrics: caps.canShowLyrics,
        status: sessionFullName(),
      }),
      alignX: Alignment.Start, alignY: Alignment.End,
      meta: { popup: [] },
    }, forwardTo: null });
  }
  function sessionFullName() { return session?.owner.name || session?.umid || ""; }
  /** True when the menu action still targets the session active right now. */
  function menuStillValid() {
    if (!session || !menuTarget) return false;
    return sessionIdentity(session) === sessionIdentity(menuTarget);
  }
  onMount(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === preferenceKey) prefs = loadPrefs(); if (e.key?.startsWith("fliex.music.lyrics.")) lyricRevision++; };
    window.addEventListener("storage", onStorage);
    const preferenceListener = listen<MusicPrefs>(preferenceEvent, ({ payload }) => { prefs = payload; savePrefs(prefs); });
    const preferenceRequestListener = listen(preferenceRequestEvent, () => emit(preferenceEvent, { ...prefs }));
    const lyricListener = listen<{ key: string; text: string }>(lyricImportEvent, ({ payload }) => { if (session && trackKey(session) === payload.key) { storeLyrics(session, payload.text); lyricRevision++; } });
    const listener = Widget.self.webview.listen<ContextMenuCallbackPayload>(callbackEvent, ({ payload }) => {
      // Menu selections are ignored if the session changed (or closed) after the menu opened.
      if (payload.key !== "hide" && !menuStillValid()) return;
      if (["song", "lyrics", "auto"].includes(payload.key)) void selectMode(payload.key as DisplayMode);
      else if (payload.key === "source") updatePrefs({ manualId: String(payload.value), manualInstance: null, lockedId: null });
      else if (payload.key === "lock") updatePrefs({ lockedId: prefs.lockedId ? null : session?.umid || null });
      else if (payload.key === "default" && session) updatePrefs({ defaultId: session.umid, manualId: null, manualInstance: null });
      else if (payload.key === "automatic") updatePrefs({ manualId: null, manualInstance: null, lockedId: null });
      else if (payload.key === "open") void openPlayer(session); else if (payload.key === "details") displayDetails(); else if (payload.key === "hide") dockStateActions.remove(item.id);
    });
    return () => { window.removeEventListener("storage", onStorage); for (const p of [listener, preferenceListener, preferenceRequestListener, lyricListener]) void p.then(fn => fn()); clearTimeout(grace); };
  });
</script>

<div id={item.id} class="weg-item music-capsule" class:music-empty={!session} role="group" oncontextmenu={onContextMenu}>
  {#if session}
    <div class="music-info">
      <button class="album" title={error || tr("打开","Open ")+session.owner.name} onclick={() => openPlayer()}>
        {#if cover}<img class="music-cover" src={cover} alt="" />{:else}<FileIcon class="music-cover" umid={session.umid}/>{/if}
      </button>
      <button class="music-copy" title={canLyrics ? tr("切换歌曲信息与滚动歌词","Toggle lyrics") : tr("歌曲信息","Song information")} disabled={!canLyrics} onclick={()=>void selectMode(prefs.mode==="song"?"lyrics":"song")}>
        <div class="music-title" title={title}>{title}</div>
        <div class="music-subline"><span class="music-artist">{subtitle || session.owner.name}</span><span class="music-time">{formatTime(position)} / {formatTime(duration)}</span></div>
      </button>
    </div>
    <input class="music-progress" type="range" aria-label="Playback position" min="0" max={duration||1} step="100" value={position} disabled={stale||!capabilities.seek||!duration} style:--progress={duration?(position/duration)*100+"%":"0%"} oninput={beginSeek} onchange={endSeek} onpointercancel={cancelSeek}/>
    <div class="music-controls" class:stale>
      {#if stale}<button disabled>◀</button><button disabled>Ⅱ</button><button disabled>▶</button>{:else}<MediaTransport {session}/>{/if}
    </div>
    <button class="music-details" type="button" aria-label={tr("播放器设置","Player settings")} title={tr("播放器设置","Playback settings")} onclick={(e) => { e.stopPropagation(); displayDetails(); }}><Icon iconName="IoPulse"/></button>
  {/if}
</div>

<style>
  .music-capsule {position:relative;display:flex;align-items:center;gap:12px;width:396px;min-width:396px;height:100%;padding:0 4px 0 10px;border-left:0;border-radius:0!important;}
  .music-empty {display:none!important}
  .music-info {display:flex;align-items:center;gap:10px;min-width:0;flex:1;text-align:left;color:inherit;background:none;border:0;padding:0;cursor:pointer}
  .album,.music-copy {display:block;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
  .music-copy:disabled {cursor:default}
  .music-cover {display:block;width:42px;height:42px;flex:none;object-fit:cover;border-radius:8px}
  .music-copy {flex:1;min-width:0;align-self:flex-start;padding:3px 0 7px}
  .music-title {font-size:15px;font-weight:700;line-height:20px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  .music-subline {display:flex;gap:6px;align-items:center;font-size:12px;opacity:.86;margin-top:2px}
  .music-artist {overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
  .music-time {font-size:10px;white-space:nowrap;font-variant-numeric:tabular-nums;opacity:.9}
  .music-progress {position:absolute;left:66px;right:158px;bottom:2px;width:calc(100% - 224px);height:9px;margin:0;appearance:none;background:transparent;cursor:pointer;}
  .music-progress::-webkit-slider-runnable-track {height:3px;border-radius:5px;background:linear-gradient(to right,#f14c55 0 var(--progress),#ffffff36 var(--progress) 100%);}
  .music-progress::-webkit-slider-thumb {appearance:none;width:5px;height:5px;border-radius:50%;background:#f5a6a8;margin-top:-1px}
  .music-progress:disabled {opacity:.55;cursor:default}
  .music-controls {display:flex;justify-content:center;flex:none}
  .music-controls.stale {pointer-events:none;opacity:.4}
  .music-controls :global(button),.music-details {width:34px;height:34px;border-radius:9px;background:#ffffff0b;color:inherit;border:none;display:grid;place-items:center}
  .music-controls :global(button:disabled) {opacity:.35}
  .music-controls :global(button:hover:not(:disabled)),.music-details:hover {background:#ffffff20}
  .music-details {flex:none;font-size:18px;cursor:pointer}
</style>
