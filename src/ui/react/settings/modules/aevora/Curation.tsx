import { join, resourceDir } from "@tauri-apps/api/path";
import { useEffect, useRef, useState } from "react";
import { LuAudioLines, LuPlus, LuVolume2, LuVolumeX } from "react-icons/lu";
import { Switch } from "antd";
import { appearance, appearanceLoaded, patchAppearance } from "../../state/appearance.ts";

const moods = [
  { key: "tokyo", name: "Tokyo Noir", cn: "暗夜东京", colors: ["#1d1d21", "#534345", "#884644", "#d96c59", "#e1c8aa"] },
  {
    key: "concrete",
    name: "Studio Concrete",
    cn: "极简工作室",
    colors: ["#6a6865", "#88827a", "#e7e0d5", "#b9a690", "#d6cbbd"],
  },
  {
    key: "forest",
    name: "Midnight Forest",
    cn: "静谧森林",
    colors: ["#414440", "#525853", "#8f947d", "#bbb39c", "#a1b49c"],
  },
];

function AmbientSound({ zh }: { zh: boolean }) {
  const [active, setActive] = useState(false);
  const [volume, setVolume] = useState(25);
  const [source, setSource] = useState(0);
  const audio = useRef<AudioContext | null>(null);
  const level = useRef<GainNode | null>(null);
  const [error, setError] = useState("");
  function stop() {
    void audio.current?.close().catch(() => undefined);
    audio.current = null;
    level.current = null;
  }
  useEffect(() => stop, []);
  async function start(index: number) {
    stop();
    setError("");
    try {
      const context = new AudioContext();
      audio.current = context;
      const buffer = context.createBuffer(1, context.sampleRate * 6, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = index === 0 ? 3500 : 650;
      const gain = context.createGain();
      level.current = gain;
      gain.gain.value = volume / 500;
      noise.connect(filter).connect(gain).connect(context.destination);
      await context.resume();
      if (audio.current !== context) return;
      noise.start();
      setActive(true);
    } catch (e) {
      stop();
      setActive(false);
      setError(String(e));
    }
  }
  return (
    <div className="ambientRow soundRow">
      <strong>{zh ? "环境音响" : "Ambient Sound"}{zh && <small>Ambient Sound</small>}</strong>
      <label>
        <LuAudioLines />
        <select
          value={source}
          aria-label={zh ? "音源" : "Source"}
          onChange={(e) => {
            const next = Number(e.currentTarget.value);
            setSource(next);
            if (active) void start(next);
          }}
        >
          <option value={0}>{zh ? "雨声噪音" : "Rain noise"}</option>
          <option value={1}>{zh ? "低频风声" : "Soft wind"}</option>
        </select>
      </label>
      <input
        aria-label={zh ? "音量" : "Volume"}
        type="range"
        min="0"
        max="100"
        value={volume}
        style={{ "--fill": volume + "%" }}
        onInput={(e) => {
          const v = e.currentTarget.valueAsNumber;
          setVolume(v);
          if (level.current) level.current.gain.setTargetAtTime(v / 500, level.current.context.currentTime, 0.02);
        }}
      />
      <button
        aria-label={active ? (zh ? "静音" : "Mute") : (zh ? "播放" : "Play")}
        aria-pressed={active}
        onClick={() => {
          if (active) {
            stop();
            setActive(false);
          } else void start(source);
        }}
      >
        {active ? <LuVolume2 /> : <LuVolumeX />}
      </button>
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

function Level(
  { name, value, min, max, save }: { name: string; value: number; min: number; max: number; save: (n: number) => void },
) {
  const [draft, setDraft] = useState<number>();
  const pending = useRef<number>();
  const timer = useRef<number>();
  const commit = () => {
    clearTimeout(timer.current);
    if (pending.current !== undefined) save(pending.current);
    pending.current = undefined;
    setDraft(undefined);
  };
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (pending.current !== undefined) save(pending.current);
  }, []);
  const current = draft ?? value;
  return (
    <>
      <input
        type="range"
        min={min}
        max={max}
        aria-label={name}
        value={current}
        style={{ "--fill": 100 * (current - min) / (max - min) + "%" }}
        onInput={(e) => {
          setDraft(pending.current = e.currentTarget.valueAsNumber);
          clearTimeout(timer.current);
          timer.current = window.setTimeout(commit, 180);
        }}
        onPointerUp={commit}
        onBlur={commit}
        onKeyUp={commit}
      />
      <output>{Math.round(current / max * 100)}%</output>
    </>
  );
}

function Atmosphere({ zh }: { zh: boolean }) {
  const a = appearance.value;
  const label = (cn: string, en: string) => zh ? cn : en;
  const modes = [["暖光", "Warm", "#d88c67"], ["霓虹", "Neon", "#9384cf"], ["极简", "Minimal", "#96969d"]] as const;
  return (
    <section className="moodPanel atmosphere">
      <h2>{label("氛围光影", "Ambient Controls")}{zh && <small>/ AMBIENT CONTROLS</small>}</h2>
      <fieldset disabled={!appearanceLoaded.value}>
        <div className="ambientRow">
          <strong title={label("组件玻璃不透明度和 Aevora 强调色", "Glass opacity and accent")}>
            {label("环境微光", "Ambient Glow")}
            {zh && <small>Ambient Glow</small>}
          </strong>
          <Level
            name={label("组件不透明度", "Widget opacity")}
            value={a.glassOpacity}
            min={40}
            max={100}
            save={(glassOpacity) => void patchAppearance({ glassOpacity })}
          />
          <div className="modeBar">
            {modes.map(([cn, en, accent]) => (
              <button
                key={en}
                aria-pressed={a.accent.toLowerCase() === accent}
                onClick={() => void patchAppearance({ accent })}
              >
                {label(cn, en)}
              </button>
            ))}
          </div>
        </div>
        <div className="ambientRow">
          <strong title={label("Dock 玻璃模糊强度", "Dock glass blur")}>
            {label("毛玻璃质感", "Glass Blur")}
            {zh && <small>Glass Blur</small>}
          </strong>
          <Level
            name="Dock Blur"
            value={a.dock.blur}
            min={0}
            max={40}
            save={(blur) => void patchAppearance({ dock: { blur } })}
          />
          <div className="modeBar">
            <button aria-pressed={a.dock.blur < 20} onClick={() => void patchAppearance({ dock: { blur: 10 } })}>
              {label("聚焦", "Focus")}
            </button>
            <button aria-pressed={a.dock.blur >= 20} onClick={() => void patchAppearance({ dock: { blur: 30 } })}>
              {label("柔和", "Soft")}
            </button>
          </div>
        </div>
        <AmbientSound zh={zh} />
        <div className="ambientRow night">
          <strong>{label("一键睡眠", "Night Mode")}</strong>
          <div>
            {zh && "Night Mode"}
            <small>{label("降低 Aevora 动效，减少视觉干扰", "Reduce Aevora motion")}</small>
          </div>
          <Switch
            aria-label="Night Mode"
            checked={a.animation === "off"}
            onChange={(off) => void patchAppearance({ animation: off ? "off" : "full" })}
          />
        </div>
      </fieldset>
    </section>
  );
}

export function Curation({ zh, path, disabled, onPreview, onImport }: {
  zh: boolean;
  path: string;
  disabled: boolean;
  onPreview: (path: string, accent: string) => void;
  onImport: () => void;
}) {
  const [error, setError] = useState("");
  async function preview(key: string, accent: string) {
    setError("");
    try {
      onPreview(await join(await resourceDir(), "static", "studio", key + ".jpg"), accent);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <>
      <div className="curationHead">
        <b>02 / AMBIENT &amp; CURATION</b>
        {zh && "氛围与灵感预设"}
      </div>
      <div className="curation">
        <section className="moodPanel">
          <h2>
            {zh ? "美学策展" : "Curated Moods"}
            {zh && <small>/ CURATED MOODS</small>}
            {zh && <span>精选桌面风格与搭配，唤起独特的工作空间。</span>}
          </h2>
          <div className="moodList">
            {moods.map((item) => (
              <button
                disabled={disabled}
                key={item.key}
                aria-pressed={path.replaceAll("\\", "/").toLowerCase().endsWith("/static/studio/" + item.key + ".jpg")}
                onClick={() => void preview(item.key, item.colors[3]!)}
              >
                <img alt="" src={"./" + item.key + ".webp"} />
                <strong>{item.name}</strong>
                {zh && <small>{item.cn}</small>}
                <span>{item.colors.map((color) => <i key={color} style={{ backgroundColor: color }} />)}</span>
              </button>
            ))}
            <button className="discover" disabled={disabled} onClick={onImport}>
              <LuPlus />
              {zh ? "探索更多预设" : "Discover"}
              <small>{zh ? "DISCOVER" : "Import image"}</small>
            </button>
          </div>
          {error && <small role="alert">{error}</small>}
        </section>
        <Atmosphere zh={zh} />
      </div>
    </>
  );
}
