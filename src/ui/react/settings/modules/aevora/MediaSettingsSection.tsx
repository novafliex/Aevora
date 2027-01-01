import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { useComputed } from "@preact/signals";
import type { MediaPlayer, WegItems } from "@seelen-ui/lib/types";
import { Button } from "antd";
import { emit, listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LuRotateCcw } from "react-icons/lu";
import {
  chooseSource,
  defaults,
  lyricImportEvent,
  loadPrefs,
  preferenceEvent,
  preferenceRequestEvent,
  sameSource,
  savePrefs,
  sessionIdentity,
  storeLyrics,
  trackKey,
  type DisplayMode,
  type MusicPrefs,
} from "libs/ui/music/policy.ts";
import { SettingsGroup, SettingsSubGroup } from "../../components/SettingsBox/index.tsx";
import { settings } from "../../state/mod.ts";
import cs from "./aevora.module.css";

const DEFAULT_SOURCES = [
  { id: "QQMusic.exe", zh: "QQ 音乐", en: "QQ Music" },
  { id: "cloudmusic.exe", zh: "网易云音乐", en: "NetEase Cloud Music" },
  { id: "Spotify.exe", zh: "Spotify", en: "Spotify" },
  { id: "KwMusic.exe", zh: "酷我音乐", en: "Kuwo Music" },
  { id: "kugou.exe", zh: "酷狗音乐", en: "Kugou Music" },
];

function hasMediaItem(items: WegItems) {
  return [...items.left, ...items.center, ...items.right].some((item) => item.type === "Media");
}

export function MediaSettingsSection() {
  const { i18n } = useTranslation();
  const zh = i18n.language.startsWith("zh");
  const label = (cn: string, en: string) => (zh ? cn : en);
  const [prefs, setPrefs] = useState<MusicPrefs>(() => loadPrefs());
  const [sessions, setSessions] = useState<MediaPlayer[]>([]);
  const [message, setMessage] = useState("");
  const [hasCapsule, setHasCapsule] = useState<boolean>();
  const [adding, setAdding] = useState(false);
  const dockEnabled = useComputed(() => settings.value.byWidget["@seelen/weg"]?.enabled ?? false);
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  useEffect(() => {
    if (!dockEnabled.value) return;
    let disposed = false;
    let received = false;
    const off = subscribe(SeelenEvent.WegItemsChanged, ({ payload }) => {
      received = true;
      if (!disposed) setHasCapsule(hasMediaItem(payload));
    });
    void invoke(SeelenCommand.StateGetWegItems).then((items) => {
      if (!disposed && !received) setHasCapsule(hasMediaItem(items));
    }).catch((error) => {
      if (!disposed) setMessage(String(error));
    });
    return () => {
      disposed = true;
      void off.then((dispose) => dispose());
    };
  }, [dockEnabled.value]);

  async function addCapsule() {
    if (adding) return;
    setAdding(true);
    setMessage("");
    try {
      await invoke(SeelenCommand.StateAddWegMedia);
      setHasCapsule(true);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setAdding(false);
    }
  }

  useEffect(() => {
    let disposed = false;
    void invoke(SeelenCommand.GetMediaSessions).then((list) => {
      if (!disposed) setSessions(list);
    }).catch(console.error);
    const offSessions = subscribe(SeelenEvent.MediaSessions, ({ payload }) => {
      if (!disposed) setSessions(payload);
    });
    const onStorage = (event: StorageEvent) => {
      if (event.key === "fliex.music.preferences.v1") setPrefs(loadPrefs());
    };
    window.addEventListener("storage", onStorage);
    const offPrefs = listen<MusicPrefs>(preferenceEvent, ({ payload }) => {
      setPrefs(payload);
      savePrefs(payload);
    });
    const offRequest = listen(preferenceRequestEvent, () => {
      void emit(preferenceEvent, prefsRef.current);
    });
    return () => {
      disposed = true;
      window.removeEventListener("storage", onStorage);
      void offSessions.then((dispose) => dispose());
      void offPrefs.then((dispose) => dispose());
      void offRequest.then((dispose) => dispose());
    };
  }, []);

  function patch(changes: Partial<MusicPrefs>) {
    setPrefs((current) => {
      const next = { ...current, ...changes };
      savePrefs(next);
      void emit(preferenceEvent, next);
      return next;
    });
  }

  const uniqueSessions = [...new Map(sessions.map((session) => [session.umid, session])).values()];
  const identitySessions = [...new Map(sessions.map((session) => [sessionIdentity(session), session])).values()];
  const manualSession = (() => {
    if (!prefs.manualId) return undefined;
    if (prefs.manualInstance) {
      const pinned = identitySessions.find(
        (session) => sessionIdentity(session) === prefs.manualInstance && sameSource(session.umid, prefs.manualId),
      );
      if (pinned) return pinned;
    }
    return identitySessions.find((session) => sameSource(session.umid, prefs.manualId));
  })();
  const manualValue = manualSession ? sessionIdentity(manualSession) : "";
  const importTarget = chooseSource(sessions, prefs);

  async function importLrc(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !importTarget) return;
    setMessage("");
    try {
      const text = await file.text();
      const key = trackKey(importTarget);
      const lines = storeLyrics(importTarget, text);
      void emit(lyricImportEvent, { key, text });
      patch({ mode: "lyrics" });
      setMessage(
        label(
          `已为「${importTarget.title}」导入 ${lines.length} 行歌词。`,
          `Imported ${lines.length} lyric lines for “${importTarget.title}”.`,
        ),
      );
    } catch (error) {
      setMessage(String(error));
    }
    input.value = "";
  }

  function sessionLabel(session: MediaPlayer): string {
    return `${session.owner.name} · ${session.title}`;
  }

  return (
    <div className={cs.mediaSettings}>
      <SettingsGroup>
        <SettingsSubGroup label={label("媒体高级设置", "Media advanced settings")}>
          <div className={cs.mediaImportRow}>
            <span className={cs.hintText}>
              {!dockEnabled.value
                ? label("Dock 已关闭。启用 Dock 后可显示音乐胶囊。", "Enable the Dock to display the music capsule.")
                : hasCapsule === false
                ? label("Dock 尚未添加音乐胶囊，无法在 Dock 显示歌词。", "Add the music capsule to show lyrics in the Dock.")
                : label("播放与歌词设置自动保存，同步到音乐胶囊和媒体面板。", "Playback and lyric settings sync to the music capsule and media panel.")}
            </span>
            {dockEnabled.value && hasCapsule === false && (
              <Button size="small" loading={adding} onClick={addCapsule}>
                {label("添加音乐胶囊到 Dock", "Add music capsule to Dock")}
              </Button>
            )}
          </div>

          <div className={cs.mediaForm}>
            <label>
              {label("默认播放器", "Default player")}
              <select
                value={prefs.defaultId}
                onChange={(event) => patch({ defaultId: event.currentTarget.value })}
              >
                {DEFAULT_SOURCES.map((source) => (
                  <option key={source.id} value={source.id}>{zh ? source.zh : source.en}</option>
                ))}
                {uniqueSessions
                  .filter((session) => !DEFAULT_SOURCES.some((source) => source.id === session.umid))
                  .map((session) => (
                    <option key={session.umid} value={session.umid}>{sessionLabel(session)}</option>
                  ))}
              </select>
            </label>

            <label>
              {label("锁定播放器", "Locked player")}
              <select
                value={prefs.lockedId ?? ""}
                onChange={(event) => patch({ lockedId: event.currentTarget.value || null })}
              >
                <option value="">{label("不锁定（自动选择）", "None (automatic)")}</option>
                {uniqueSessions.map((session) => (
                  <option key={session.umid} value={session.umid}>{sessionLabel(session)}</option>
                ))}
              </select>
            </label>

            <label>
              {label("媒体来源选择", "Media source")}
              <select
                value={manualValue}
                onChange={(event) => {
                  const id = event.currentTarget.value;
                  const picked = identitySessions.find((session) => sessionIdentity(session) === id);
                  patch({
                    manualId: picked?.umid ?? null,
                    manualInstance: picked?.instanceId ?? null,
                    lockedId: null,
                  });
                }}
              >
                <option value="">{label("自动", "Automatic")}</option>
                {identitySessions.map((session) => (
                  <option key={sessionIdentity(session)} value={sessionIdentity(session)}>{sessionLabel(session)}</option>
                ))}
              </select>
            </label>

            <label>
              {label("显示模式", "Display mode")}
              <select
                value={prefs.mode}
                onChange={(event) => patch({ mode: event.currentTarget.value as DisplayMode })}
              >
                <option value="song">{label("歌曲信息", "Song information")}</option>
                <option value="lyrics">{label("滚动歌词", "Lyrics")}</option>
                <option value="auto">{label("自动", "Automatic")}</option>
              </select>
            </label>

            <label>
              {label("歌词偏移（毫秒）", "Lyrics offset (ms)")}
              <input
                type="number"
                min={-10000}
                max={10000}
                step={250}
                value={prefs.offset}
                onChange={(event) =>
                  patch({
                    offset: Math.max(-10000, Math.min(10000, Number(event.currentTarget.value) || 0)),
                  })
                }
              />
            </label>
          </div>

          <div className={cs.mediaImportRow}>
            <span className={cs.hintText}>
              {importTarget
                ? label(`导入 LRC 到当前会话：${importTarget.title}`, `Import LRC for: ${importTarget.title}`)
                : label("当前没有媒体会话，无法导入 LRC。", "No active media session to import LRC into.")}
            </span>
            <input
              type="file"
              accept=".lrc,text/plain"
              disabled={!importTarget}
              onChange={(event) => void importLrc(event as any)}
            />
          </div>
          {message && <p className={cs.hintText} role="status">{message}</p>}

          <Button size="small" icon={<LuRotateCcw size={13} />} onClick={() => patch({ ...defaults })}>
            {label("恢复默认媒体设置", "Reset media settings")}
          </Button>
        </SettingsSubGroup>
      </SettingsGroup>
    </div>
  );
}
