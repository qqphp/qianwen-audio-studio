import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AudioLines,
  FileAudio,
  Mic2,
  SlidersHorizontal,
  Sparkles,
  Headphones,
  History,
  ScrollText,
  Settings,
  BookOpen,
  Plus,
  Search,
  Play,
  Download,
  Trash2,
  ChevronDown,
  ChevronUp,
  X,
  Check,
  Loader2,
  Upload,
  Copy,
  RefreshCw,
  Square,
  Volume2,
  FileText,
  ArrowUp,
  ArrowDown,
  CheckCircle2,
  AlertCircle,
  PanelLeftClose,
  Menu,
} from "lucide-react";
import { defaults, MODELS, languages, tags } from "../shared/contract.js";
import "./style.css";
const nav = [
  ["full", "全文配音", FileAudio],
  ["single", "单句配音", Mic2],
  ["fine", "精细配音", SlidersHorizontal],
  ["model", "模型配音", Sparkles],
  ["voices", "音频试听", Headphones],
  ["history", "历史记录", History],
  ["logs", "请求日志", ScrollText],
];
const titles = {
  full: ["全文配音", "让每一篇文字，都有自己的声音。"],
  single: ["单句配音", "一句话，也可以有丰富的表达。"],
  fine: ["精细配音", "从每一段的声音，到每一个情绪。"],
  model: ["模型配音", "把你的想象，交给 AI 语音导演。"],
  voices: ["音频试听", "找到属于这个故事的声音。"],
  history: ["历史记录", "每一次创作，都在这里。"],
  logs: ["请求日志", "追踪语音与文本模型的每次请求。"],
  settings: ["设置", "连接你的语音服务与文本模型。"],
  guide: ["配音使用指南", "模型能力、控制语法与编排参考。"],
};
const typeName = {
  full: "全文配音",
  single: "单句配音",
  fine: "精细配音",
  model: "模型配音",
};
const statusName = {
  queued: "等待中",
  running: "生成中",
  success: "已完成",
  partial: "部分完成",
  error: "失败",
  cancelled: "已取消",
  interrupted: "已中断",
};
const isRunning = (j) => ["running", "queued"].includes(j?.status);
async function api(url, method = "GET", body) {
  const r = await fetch("/api" + url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    let error;
    try {
      error = (await r.json()).error;
    } catch {}
    throw Error(error || `请求失败 HTTP ${r.status}`);
  }
  return r.json();
}
const uid = () => crypto.randomUUID();
const newSegment = (params = {}) => ({
  ...defaults,
  ...params,
  id: uid(),
  speaker: "旁白",
  text: "",
});
const newDraft = () => ({
  title: "",
  text: "",
  instruction: "请保留原文含义，整理为自然、流畅的口播文稿。",
  useAI: false,
  params: { ...defaults },
  segments: [],
  planText: "",
  requirements: "",
  confirmed: false,
});
function readDrafts() {
  try {
    return JSON.parse(localStorage.getItem("qianwen-drafts-v1")) || {};
  } catch {
    return {};
  }
}
function downloadJson(value, name) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Button({ children, icon: Icon, kind = "", className = "", ...props }) {
  return (
    <button className={`button ${kind} ${className}`} {...props}>
      {Icon && <Icon size={16} />} {children}
    </button>
  );
}
function Field({ label, hint, children, className = "" }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`toggle-row ${disabled ? "disabled" : ""}`}>
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox"
        checked={!!checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span className="switch" />
    </label>
  );
}
function Empty({ icon: Icon = AudioLines, title, description }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={29} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}
function Audio({ src }) {
  return src ? <audio controls preload="none" src={src} /> : null;
}

function SampleDownload() {
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    let active = true, timer;
    async function poll() {
      try {
        const value = await api("/samples/download");
        if (active) { setState(value); setError(""); }
      } catch (e) { if (active) setError(e.message); }
      if (active) timer = setTimeout(poll, 1500);
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  const busy = starting || state?.status === "running";
  const complete = state && state.completed === state.total;
  if ((!state && !error) || (!busy && complete)) return null;
  return (
    <div className="sample-download">
      <div className="sample-download-heading">
        <div><strong>试听样本</strong><p className="muted">下载到本机，已有样本会跳过。首次下载可能需要数百 MB 空间。</p></div>
        <Button icon={busy ? Loader2 : Download} disabled={busy || !state}
          onClick={async () => {
            setStarting(true); setError("");
            try { setState(await api("/samples/download", "POST")); }
            catch (e) { setError(e.message); }
            finally { setStarting(false); }
          }}>
          {busy ? "正在下载…" : state?.status === "error" ? "重试缺失样本" : "下载缺失样本"}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {state && <>
          <progress aria-label="试听样本下载进度" max={state.total || 1} value={state.completed} />
          <p>已就绪 {state.completed} / {state.total} 个样本{state.phase && ` · ${state.phase}`}</p>
          {busy && state.phase.startsWith("下载基础") && <p className="muted">音色包已接收 {(state.bytes / 1048576).toFixed(1)} MB{state.totalBytes > 0 && ` / ${(state.totalBytes / 1048576).toFixed(1)} MB`}</p>}
          {state.status === "error" && <p className="error">仍缺少 {state.failed} 个样本。{state.errors[0]}</p>}
        </>}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  );
}

function VoiceLibrary({
  voices,
  model = MODELS[0],
  onSelect,
  region,
  initialCategory = "",
}) {
  const [selectedModel, setModel] = useState(model),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState(initialCategory),
    [gender, setGender] = useState(""),
    [page, setPage] = useState(1),
    [playing, setPlaying] = useState(null);
  const filtered = voices.filter(
    (v) =>
      v.model === selectedModel &&
      (!category || v.category === category) &&
      (!gender || v.gender === gender) &&
      (!query ||
        `${v.id} ${v.name} ${v.traits} ${v.scene} ${v.language}`
          .toLowerCase()
          .includes(query.toLowerCase())),
  );
  const categories = [
    ...new Set(
      voices.filter((v) => v.model === selectedModel).map((v) => v.category),
    ),
  ];
  useEffect(() => setPage(1), [selectedModel, query, category, gender]);
  return (
    <div className="voice-library">
      <SampleDownload />
      <div className="library-tools">
        <div className="search">
          <Search size={17} />
          <input
            aria-label="搜索音色"
            placeholder="搜索名称、声线、场景或音色 ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          aria-label="试听模型"
          value={selectedModel}
          onChange={(e) => {
            setModel(e.target.value);
            setCategory("");
            setPlaying(null);
          }}
        >
          {MODELS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <select
          aria-label="性别筛选"
          value={gender}
          onChange={(e) => setGender(e.target.value)}
        >
          <option value="">全部性别</option>
          <option>女</option>
          <option>男</option>
        </select>
      </div>
      <div className="category-tabs">
        <button
          className={!category ? "active" : ""}
          onClick={() => setCategory("")}
        >
          全部音色{" "}
          <small>
            {voices.filter((v) => v.model === selectedModel).length}
          </small>
        </button>
        {categories.map((c) => (
          <button
            className={category === c ? "active" : ""}
            key={c}
            onClick={() => setCategory(c)}
          >
            {c}
          </button>
        ))}
      </div>
      <p className="muted result-count">
        共 {filtered.length} 个音色 · 试听使用官方样本 · 当前地域{" "}
        {region === "cn-beijing"
          ? "北京"
          : region === "ap-southeast-1"
            ? "新加坡"
            : "法兰克福"}
      </p>
      <div className="voice-grid">
        {filtered.slice((page - 1) * 24, page * 24).map((v) => (
          <article className="voice-card" key={v.model + v.id}>
            <div className="voice-card-top">
              <span className={`avatar ${v.gender === "男" ? "male" : ""}`}>
                <AudioLines size={23} />
              </span>
              <span className="voice-name">
                <strong>{v.name}</strong>
                <small>
                  {v.gender}声 · {v.category}
                </small>
              </span>
              <button
                className="icon-button"
                aria-label={`试听${v.name}`}
                disabled={!v.samples.length}
                onClick={() => setPlaying(playing === v.id ? null : v.id)}
              >
                {playing === v.id ? <Square size={16} /> : <Play size={16} />}
              </button>
            </div>
            <p>{v.traits || v.language}</p>
            <small className="scene">{v.scene || v.language}</small>
            <code title={v.id}>{v.id}</code>
            <div className="voice-features">
              {v.ssml && <span>SSML</span>}
              {v.instruction && <span>指令控制</span>}
              {v.timestamp && <span>时间戳</span>}
            </div>
            {playing === v.id && (
              <div className="sample-list">
                {v.samples.map((s, i) => (
                  <div key={s.path}>
                    <small>试听 {i + 1}</small>
                    <audio
                      controls
                      autoPlay={i === 0}
                      preload="none"
                      src={s.path}
                    />
                  </div>
                ))}
              </div>
            )}
            {onSelect && (
              <Button
                className="select-voice"
                disabled={!v.regions.includes(region)}
                onClick={() => onSelect(v)}
              >
                {v.regions.includes(region) ? "使用此音色" : "当前地域不可用"}
              </Button>
            )}
          </article>
        ))}
      </div>
      {!filtered.length && (
        <Empty
          icon={Search}
          title="没有找到匹配的音色"
          description="试试其他关键词或筛选条件。"
        />
      )}
      {filtered.length > 24 && (
        <div className="pagination">
          <Button disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            上一页
          </Button>
          <span>
            {page} / {Math.ceil(filtered.length / 24)}
          </span>
          <Button
            disabled={page * 24 >= filtered.length}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </Button>
        </div>
      )}
    </div>
  );
}

function Parameters({
  value,
  onChange,
  voices,
  region,
  onPick,
  compact = false,
}) {
  const p = { ...defaults, ...value },
    set = (k, v) => onChange({ ...p, [k]: v });
  const [advanced, setAdvanced] = useState(false),
    [hotFix, setHotFix] = useState(JSON.stringify(p.hot_fix || {}, null, 2)),
    [hotError, setHotError] = useState("");
  useEffect(
    () =>
      setHotFix(
        typeof p.hot_fix === "string"
          ? p.hot_fix
          : JSON.stringify(p.hot_fix || {}, null, 2),
      ),
    [JSON.stringify(p.hot_fix)],
  );
  const available = voices.filter((v) => v.model === p.model),
    voice = available.find((v) => v.id === p.voice);
  const changeModel = (model) => {
    const v = voices.find(
      (v) => v.model === model && v.regions.includes(region),
    );
    onChange({
      ...p,
      model,
      voice: v?.id || "",
      custom_voice: false,
      enable_ssml: false,
      word_timestamp_enabled: false,
      instruction: "",
    });
  };
  return (
    <div className={`parameters ${compact ? "compact" : ""}`}>
      <Field label="语音模型">
        <select value={p.model} onChange={(e) => changeModel(e.target.value)}>
          {MODELS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </Field>
      <Field label="配音音色">
        <div className="voice-choice">
          <select
            aria-label="配音音色"
            value={p.custom_voice ? "__custom" : p.voice}
            onChange={(e) => {
              if (e.target.value === "__custom")
                onChange({ ...p, custom_voice: true, voice: "" });
              else
                onChange({
                  ...p,
                  voice: e.target.value,
                  custom_voice: false,
                  enable_ssml: false,
                  word_timestamp_enabled: false,
                  instruction: "",
                });
            }}
          >
            {available.map((v) => (
              <option
                key={v.id}
                value={v.id}
                disabled={!v.regions.includes(region)}
              >
                {v.name} · {v.gender} · {v.category}
                {!v.regions.includes(region) ? "（地域不可用）" : ""}
              </option>
            ))}
            <option value="__custom">自定义音色 ID…</option>
          </select>
          <button
            className="icon-button"
            type="button"
            title="打开音色库"
            onClick={() =>
              onPick(
                (v) =>
                  onChange({
                    ...p,
                    model: v.model,
                    voice: v.id,
                    custom_voice: false,
                    enable_ssml: false,
                    word_timestamp_enabled: false,
                    instruction: "",
                  }),
                p.model,
              )
            }
          >
            <Headphones size={18} />
          </button>
        </div>
      </Field>
      {p.custom_voice ? (
        <Field
          label="自定义音色 ID"
          hint="必须是已创建、已就绪并绑定当前模型与地域的音色。"
        >
          <input
            value={p.voice}
            onChange={(e) => set("voice", e.target.value)}
            placeholder="输入完整 voice_id"
          />
        </Field>
      ) : (
        voice && (
          <div className="selected-voice">
            <span className={`avatar ${voice.gender === "男" ? "male" : ""}`}>
              <AudioLines size={20} />
            </span>
            <div>
              <strong>{voice.name}</strong>
              <small>{voice.traits || voice.language}</small>
            </div>
            {voice.samples[0] && (
              <audio controls preload="none" src={voice.samples[0].path} />
            )}
          </div>
        )
      )}
      <div className="two-col">
        <Field label="音频格式">
          <select
            value={p.format}
            onChange={(e) =>
              onChange({
                ...p,
                format: e.target.value,
                sample_rate:
                  e.target.value === "opus" &&
                  [22050, 44100].includes(p.sample_rate)
                    ? 24000
                    : p.sample_rate,
              })
            }
          >
            {["wav", "mp3", "opus", "pcm"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </Field>
        <Field label="采样率">
          <select
            value={p.sample_rate}
            onChange={(e) => set("sample_rate", Number(e.target.value))}
          >
            {[8000, 12000, 16000, 22050, 24000, 44100, 48000]
              .filter((n) => p.format !== "opus" || ![22050, 44100].includes(n))
              .map((n) => (
                <option key={n} value={n}>
                  {n.toLocaleString()} Hz
                </option>
              ))}
          </select>
        </Field>
      </div>
      <div className="range-fields">
        {[
          ["rate", "语速", 0.5, 2, 0.05, "×"],
          ["pitch", "音调", 0.5, 2, 0.05, "×"],
          ["volume", "音量", 0, 100, 1, "%"],
        ].map(([key, label, min, max, step, suffix]) => (
          <Field
            key={key}
            label={
              <>
                {label}
                <output>
                  {p[key]}
                  {suffix}
                </output>
              </>
            }
          >
            <input
              aria-label={label}
              type="range"
              min={min}
              max={max}
              step={step}
              value={p[key]}
              onChange={(e) => set(key, Number(e.target.value))}
            />
          </Field>
        ))}
      </div>
      <Field label="语言 / 方言提示" hint="方言效果取决于所选音色的支持范围。">
        <select
          value={p.language_hints?.[0] || ""}
          onChange={(e) =>
            set("language_hints", e.target.value ? [e.target.value] : [])
          }
        >
          {languages.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
              {code ? ` · ${code}` : ""}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="表达指令"
        hint={voice && !voice.instruction ? "此音色不支持指令控制" : undefined}
      >
        <textarea
          rows={2}
          disabled={voice && !voice.instruction}
          placeholder="例如：用普通话温柔叙述，语气自然，句末稍作停顿。"
          value={p.instruction}
          onChange={(e) => set("instruction", e.target.value)}
        />
      </Field>
      <Toggle
        label="Markdown 过滤"
        hint="将标题、链接和表格转为适读文本"
        checked={p.enable_markdown_filter}
        onChange={(v) => set("enable_markdown_filter", v)}
      />
      <button
        className="advanced-button"
        onClick={() => setAdvanced(!advanced)}
      >
        <SlidersHorizontal size={15} /> 高级参数{" "}
        {advanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </button>
      {advanced && (
        <div className="advanced-content">
          <div className="two-col">
            <Field label="随机种子" hint="0～65535">
              <input
                type="number"
                min="0"
                max="65535"
                value={p.seed}
                onChange={(e) => set("seed", Number(e.target.value))}
              />
            </Field>
            {p.format === "opus" && (
              <Field label="Opus 码率 / kbps">
                <input
                  type="number"
                  min="6"
                  max="510"
                  value={p.bit_rate}
                  onChange={(e) => set("bit_rate", Number(e.target.value))}
                />
              </Field>
            )}
          </div>
          <Toggle
            label="SSML 控制"
            hint="正文需放在 <speak> 标签内"
            checked={p.enable_ssml}
            disabled={voice && !voice.ssml}
            onChange={(v) => set("enable_ssml", v)}
          />
          <Toggle
            label="字级时间戳"
            hint="启用后使用 SSE，保存时间戳 JSON"
            checked={p.word_timestamp_enabled}
            disabled={voice && !voice.timestamp}
            onChange={(v) => set("word_timestamp_enabled", v)}
          />
          <Toggle
            label="AIGC 隐性标识"
            hint="适用于 WAV、MP3 和 Opus"
            checked={p.enable_aigc_tag}
            onChange={(v) => set("enable_aigc_tag", v)}
          />
          {p.enable_aigc_tag && (
            <>
              <Field label="传播者标识（可选）">
                <input
                  value={p.aigc_propagator}
                  onChange={(e) => set("aigc_propagator", e.target.value)}
                />
              </Field>
              <Field label="传播行为 ID（可选）">
                <input
                  value={p.aigc_propagate_id}
                  onChange={(e) => set("aigc_propagate_id", e.target.value)}
                />
              </Field>
            </>
          )}
          <Field
            label="发音修正 / hot_fix"
            hint={hotError || "pronunciation 指定拼音；replace 替换词语。"}
          >
            <textarea
              className={`code ${hotError ? "invalid" : ""}`}
              rows={5}
              value={hotFix}
              onChange={(e) => {
                setHotFix(e.target.value);
                try {
                  const v = JSON.parse(e.target.value);
                  set("hot_fix", v);
                  setHotError("");
                } catch {
                  set("hot_fix", e.target.value);
                  setHotError("JSON 无效，请修复后再生成");
                }
              }}
            />
          </Field>
        </div>
      )}
    </div>
  );
}

function JobResult({ job, onRefresh, notify, onRestore }) {
  if (!job)
    return (
      <Empty
        title="声音，即将在这里诞生"
        description="完成文稿和声音设置，开始你的第一次创作。"
      />
    );
  const action = async (path, body) => {
    try {
      await api(`/jobs/${job.id}/${path}`, "POST", body || {});
      onRefresh();
    } catch (e) {
      notify(e.message, "error");
    }
  };
  return (
    <div className="job-result">
      <div className="result-heading">
        <div>
          <h3>{job.title}</h3>
          <small>
            {typeName[job.type]} ·{" "}
            {new Date(job.created).toLocaleString("zh-CN")}
          </small>
        </div>
        <span className={`status ${job.status}`}>
          {isRunning(job) && <Loader2 size={13} className="spin" />}
          {statusName[job.status]}
        </span>
      </div>
      <div className="progress">
        <span
          style={{
            width: `${(job.segments.filter((s) => s.status === "success").length / job.segments.length) * 100}%`,
          }}
        />
      </div>
      <div className="result-summary">
        <span>
          {job.segments.filter((s) => s.status === "success").length} /{" "}
          {job.segments.length} 段完成
        </span>
        {isRunning(job) ? (
          <Button icon={Square} onClick={() => action("cancel")}>
            取消生成
          </Button>
        ) : (
          <div className="inline-actions">
            {job.status !== "success" && (
              <Button icon={RefreshCw} onClick={() => action("retry")}>
                重试未完成
              </Button>
            )}
            {onRestore && (
              <Button icon={FileText} onClick={() => onRestore(job)}>
                载入编辑
              </Button>
            )}
            <a
              className="button"
              href={`/api/jobs/${job.id}/download`}
              download
            >
              <Download size={15} />
              打包下载
            </a>
          </div>
        )}
      </div>
      {job.error && <p className="error-text">{job.error}</p>}
      {job.mergeError && <p className="muted">{job.mergeError}</p>}
      {job.combined && (
        <div className="combined">
          <span>
            <CheckCircle2 size={17} /> 完整音频
          </span>
          <Audio src={job.combined} />
          <a
            href={job.combined}
            download
            className="icon-button"
            title="下载完整音频"
          >
            <Download size={17} />
          </a>
        </div>
      )}
      <div className="output-segments">
        {job.segments.map((s, i) => (
          <div className="output-segment" key={i}>
            <div className="output-text">
              <span className="segment-index">
                {String(i + 1).padStart(2, "0")}
              </span>
              <div>
                <b>{s.speaker || "旁白"}</b>
                <p>{s.text}</p>
                {s.error && <small className="error-text">{s.error}</small>}
              </div>
              <span className={`status ${s.status}`}>
                {statusName[s.status]}
              </span>
            </div>
            {s.preview && (
              <div className="output-audio">
                <Audio src={s.preview} />
                <a
                  href={s.audio}
                  download
                  className="icon-button"
                  title="下载片段"
                >
                  <Download size={16} />
                </a>
                {!isRunning(job) && (
                  <button
                    className="icon-button"
                    title="重新生成此段"
                    onClick={() => action("retry", { index: i })}
                  >
                    <RefreshCw size={15} />
                  </button>
                )}
                {s.timestamps && (
                  <Button
                    onClick={() =>
                      downloadJson(s.timestamps, `timestamps-${i + 1}.json`)
                    }
                  >
                    时间戳
                  </Button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function NetworkControls({ kind, config, onChange, busy, onTest, result }) {
  const network = config.network || { mode: "system", proxyUrl: "" };
  return (
    <div className="network-controls">
      <Field label="连接方式">
        <select
          aria-label={`${kind === "speech" ? "语音" : "文本"}连接方式`}
          value={network.mode}
          onChange={(e) => onChange({ ...network, mode: e.target.value })}
        >
          <option value="system">跟随系统代理（默认）</option>
          <option value="direct">直接连接</option>
          <option value="proxy">指定代理</option>
        </select>
      </Field>
      {network.mode === "proxy" && (
        <Field
          label="HTTP 代理地址"
          hint="例如 http://127.0.0.1:7890；代理软件必须运行。"
        >
          <input
            aria-label={`${kind === "speech" ? "语音" : "文本"}代理地址`}
            value={network.proxyUrl}
            placeholder="http://127.0.0.1:7890"
            onChange={(e) => onChange({ ...network, proxyUrl: e.target.value })}
          />
        </Field>
      )}
      <p className="muted">
        {network.mode === "system"
          ? "每次请求读取系统设置：开启代理则使用代理，关闭后直连。PAC 自动脚本请改为指定代理。"
          : network.mode === "direct"
            ? "不使用系统代理或环境变量代理。"
            : "固定使用此代理，代理关闭时请求会失败。"}
      </p>
      <Button
        icon={busy ? Loader2 : RefreshCw}
        disabled={busy}
        onClick={onTest}
      >
        测试{kind === "speech" ? "语音" : "文本模型"}连接
      </Button>
      {result && (
        <p
          className={result.error ? "error-text" : "network-result"}
          role="status"
        >
          {result.error ||
            `${result.note} · ${result.network?.route === "proxy" ? "代理 " + result.network.proxyUrl : "直连"} · HTTP ${result.httpStatus}${result.network?.attempts?.length > 1 ? "（已尝试备用连接）" : ""}`}
        </p>
      )}
    </div>
  );
}
function SettingsPage({ settings, onSaved, notify }) {
  const [tab, setTab] = useState("speech"),
    [form, setForm] = useState(settings),
    [models, setModels] = useState([]),
    [busy, setBusy] = useState(false),
    [networkResults, setNetworkResults] = useState({});
  useEffect(() => setForm(settings), [settings]);
  const set = (k, v) =>
    setForm((f) => ({ ...f, [tab]: { ...f[tab], [k]: v } }));
  const save = async () => {
    try {
      setBusy(true);
      const r = await api("/settings", "PUT", form);
      onSaved(r);
      notify("配置已保存");
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const fetchModels = async () => {
    try {
      setBusy(true);
      const r = await api("/models", "POST", form.text);
      setModels(r.models);
      notify(
        `已获取 ${r.models.length} 个模型 · ${r.network?.route === "proxy" ? "通过代理" : "直连"}`,
      );
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const testNetwork = async (kind) => {
    setBusy(true);
    setNetworkResults((r) => ({ ...r, [kind]: null }));
    try {
      const result = await api("/network/test", "POST", {
        kind,
        config: form[kind],
      });
      setNetworkResults((r) => ({ ...r, [kind]: result }));
    } catch (e) {
      setNetworkResults((r) => ({ ...r, [kind]: { error: e.message } }));
    } finally {
      setBusy(false);
    }
  };
  if (!form) return null;
  return (
    <div className="settings-layout">
      <div className="settings-tabs">
        <button
          className={tab === "speech" ? "active" : ""}
          onClick={() => setTab("speech")}
        >
          <AudioLines size={18} />
          语音配置
        </button>
        <button
          className={tab === "text" ? "active" : ""}
          onClick={() => setTab("text")}
        >
          <Sparkles size={18} />
          模型配置
        </button>
        <button
          className={tab === "network" ? "active" : ""}
          onClick={() => setTab("network")}
        >
          <SlidersHorizontal size={18} />
          网络配置
        </button>
      </div>
      {tab === "network" ? (
        <section className="card settings-card">
          <div className="card-heading">
            <h2>网络配置</h2>
            <span className="badge">按服务独立设置</span>
          </div>
          <p className="muted">
            修改后保存即生效，无需重启。连接测试使用当前表单，不会保存修改，也不会生成付费内容。
          </p>
          {["speech", "text"].map((kind) => (
            <section className="network-section" key={kind}>
              <h3>
                {kind === "speech" ? "千问语音服务" : "OpenAI 兼容文本模型"}
              </h3>
              <NetworkControls
                kind={kind}
                config={form[kind]}
                busy={busy}
                result={networkResults[kind]}
                onTest={() => testNetwork(kind)}
                onChange={(network) => {
                  setForm((f) => ({ ...f, [kind]: { ...f[kind], network } }));
                  setNetworkResults((r) => ({ ...r, [kind]: null }));
                }}
              />
            </section>
          ))}
          <p className="muted">
            仅获取模型和连接测试允许在系统代理连接失败后尝试直连。付费生成不会自动重发。
          </p>
          <div className="settings-footer">
            <Button kind="primary" icon={Check} disabled={busy} onClick={save}>
              保存配置
            </Button>
          </div>
        </section>
      ) : (
        <section className="card settings-card">
          <div className="card-heading">
            <h2>{tab === "speech" ? "千问语音服务" : "OpenAI 兼容文本模型"}</h2>
            <span className="badge">
              {tab === "speech" ? "Qwen-Audio-TTS" : "Chat Completions"}
            </span>
          </div>
          <p className="muted">
            {tab === "speech"
              ? "用于将配音文稿合成为音频。"
              : "用于文稿润色、段落拆分和 AI 配音编排。"}
          </p>
          {tab === "speech" ? (
            <>
              <Field
                label="请求地址"
                hint="支持 {WorkspaceId} 和 {Region} 占位符，也可填写完整网关地址。"
              >
                <input
                  value={form.speech.endpoint}
                  onChange={(e) => set("endpoint", e.target.value)}
                />
              </Field>
              <div className="two-col">
                <Field label="语音业务空间 ID">
                  <input
                    value={form.speech.workspaceId}
                    placeholder="WorkspaceId"
                    onChange={(e) => set("workspaceId", e.target.value)}
                  />
                </Field>
                <Field label="地域">
                  <select
                    value={form.speech.region}
                    onChange={(e) => set("region", e.target.value)}
                  >
                    <option value="cn-beijing">华北 2 · 北京</option>
                    <option value="ap-southeast-1">新加坡</option>
                    <option value="eu-central-1">德国 · 法兰克福</option>
                  </select>
                </Field>
              </div>
            </>
          ) : (
            <Field
              label="Base URL"
              hint="填写含 /v1 的基础地址，系统自动追加 /models 或 /chat/completions。"
            >
              <input
                value={form.text.baseUrl}
                onChange={(e) => set("baseUrl", e.target.value)}
              />
            </Field>
          )}
          <Field
            label="API Key"
            hint={
              form[tab].hasKey
                ? "已保存密钥。留空保留原密钥，输入新值可替换。"
                : "密钥仅保存在本机加密配置中。"
            }
          >
            <input
              type="password"
              autoComplete="new-password"
              value={form[tab].apiKey || ""}
              placeholder={
                form[tab].hasKey ? "•••••••• 已配置" : "输入 API Key"
              }
              onChange={(e) => set("apiKey", e.target.value)}
            />
          </Field>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={!!form[tab].clearKey}
              onChange={(e) => set("clearKey", e.target.checked)}
            />
            删除已保存的密钥
          </label>
          {tab === "text" && (
            <div className="model-select">
              <Field label="模型 ID">
                <input
                  list="text-models"
                  value={form.text.model}
                  onChange={(e) => set("model", e.target.value)}
                  placeholder="选择或手动输入模型 ID"
                />
                <datalist id="text-models">
                  {models.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </Field>
              <Button icon={RefreshCw} disabled={busy} onClick={fetchModels}>
                获取模型
              </Button>
            </div>
          )}
          <div className="network-shortcut">
            <span>
              网络：
              {
                {
                  system: "跟随系统代理",
                  direct: "直接连接",
                  proxy: "指定代理",
                }[form[tab].network?.mode || "system"]
              }
            </span>
            <Button onClick={() => setTab("network")}>网络配置</Button>
            <Button disabled={busy} onClick={() => testNetwork(tab)}>
              测试连接
            </Button>
          </div>
          {networkResults[tab] && (
            <p
              className={
                networkResults[tab].error ? "error-text" : "network-result"
              }
              role="status"
            >
              {networkResults[tab].error ||
                `${networkResults[tab].note} · ${networkResults[tab].network?.route === "proxy" ? "代理" : "直连"}`}
            </p>
          )}
          <div className="settings-footer">
            <p>
              <CheckCircle2 size={16} />
              已保存的密钥不会返回浏览器或写入请求日志。
            </p>
            <Button
              kind="primary"
              icon={busy ? Loader2 : Check}
              disabled={busy}
              onClick={save}
            >
              保存配置
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function App() {
  const [page, setPage] = useState("full"),
    [drafts, setDrafts] = useState(readDrafts),
    [voices, setVoices] = useState([]),
    [settings, setSettings] = useState(null),
    [jobs, setJobs] = useState([]),
    [logs, setLogs] = useState([]),
    [guide, setGuide] = useState(""),
    [guideView, setGuideView] = useState("markdown"),
    [busy, setBusy] = useState(false),
    [toast, setToast] = useState(null),
    [picker, setPicker] = useState(null),
    [filter, setFilter] = useState(""),
    [search, setSearch] = useState(""),
    [expandedLog, setExpandedLog] = useState(null),
    [sidebar, setSidebar] = useState(false),
    [activeJobs, setActiveJobs] = useState({}),
    [tab, setTab] = useState("editor"),
    [bootError, setBootError] = useState("");
  const fileRef = useRef(null),
    toastTimer = useRef();
  const notify = (message, type = "success") => {
    setToast({ message, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 5000);
  };
  const refresh = () =>
    api("/jobs")
      .then(setJobs)
      .catch((e) => notify(e.message, "error"));
  useEffect(() => {
    Promise.all([api("/voices"), api("/settings"), api("/jobs")])
      .then(([v, s, j]) => {
        setVoices(v);
        setSettings(s);
        setJobs(j);
      })
      .catch((e) => setBootError(e.message));
  }, []);
  useEffect(() => {
    localStorage.setItem("qianwen-drafts-v1", JSON.stringify(drafts));
  }, [drafts]);
  useEffect(() => {
    if (!jobs.some(isRunning)) return;
    const t = setInterval(refresh, 1500);
    return () => clearInterval(t);
  }, [jobs.some(isRunning)]);
  useEffect(() => {
    if (page !== "logs") return;
    const load = () =>
      api("/logs")
        .then(setLogs)
        .catch((e) => notify(e.message, "error"));
    load();
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [page]);
  useEffect(() => {
    if (page === "guide" && !guide)
      fetch("/api/guide")
        .then((r) => r.text())
        .then(setGuide)
        .catch((e) => notify(e.message, "error"));
  }, [page]);
  const d = { ...newDraft(), ...drafts[page] },
    update = (patch) =>
      setDrafts((all) => ({
        ...all,
        [page]: { ...newDraft(), ...all[page], ...patch },
      }));
  const navigate = (id) => {
    setPage(id);
    setFilter("");
    setSearch("");
    setTab("editor");
    setSidebar(false);
  };
  const pick = (onSelect, model) => setPicker({ onSelect, model });
  const region = settings?.speech.region || "cn-beijing";
  const currentJob =
    jobs.find((j) => j.id === activeJobs[page]) ||
    jobs.find((j) => j.type === page);
  const run = async (segments, type = page) => {
    try {
      setBusy(true);
      const job = await api("/jobs", "POST", {
        type,
        title: d.title || d.text.slice(0, 30) || segments[0]?.text.slice(0, 30),
        segments,
        confirmed: type === "model" ? d.confirmed : undefined,
      });
      setActiveJobs((a) => ({ ...a, [page]: job.id }));
      await refresh();
      setTab("result");
      notify("配音任务已创建");
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const processText = async (mode) => {
    try {
      setBusy(true);
      const r = await api("/text", "POST", {
        mode,
        text: d.text,
        instruction: mode === "rewrite" ? d.instruction : d.requirements,
        model: d.params.model,
        params: d.params,
      });
      if (mode === "rewrite") {
        update({ text: r.text, useAI: false });
        notify("文稿已整理，请检查正文后生成音频");
      } else {
        update({
          segments: r.plan.segments.map((s) => ({ ...s, id: uid() })),
          planText: JSON.stringify(r.plan, null, 2),
          title: d.title || r.plan.title,
          confirmed: false,
        });
        notify("脚本已生成，请逐段审核");
      }
    } catch (e) {
      notify(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  const updateSegments = (segments) => update({ segments, confirmed: false });
  const changeSegment = (i, patch) =>
    updateSegments(
      d.segments.map((s, n) => (n === i ? { ...s, ...patch } : s)),
    );
  const restore = (job) => {
    setDrafts((all) => ({
      ...all,
      [job.type]: {
        ...newDraft(),
        title: job.title,
        text: job.segments.map((s) => s.text).join("\n"),
        params: { ...defaults, ...job.segments[0] },
        segments: job.segments.map((s) => ({ ...s, id: uid() })),
        planText: JSON.stringify(
          { version: 1, title: job.title, segments: job.segments },
          null,
          2,
        ),
      },
    }));
    navigate(job.type);
    notify("文稿与参数已载入，生成前请重新审核");
  };
  const history = jobs.filter(
    (j) =>
      (!filter || j.type === filter) &&
      (!search ||
        `${j.title} ${j.segments.map((s) => s.text).join(" ")}`.includes(
          search,
        )),
  );
  const matchingLogs = logs.filter(
    (l) =>
      (!filter || l.kind === filter) &&
      (!search ||
        `${l.url} ${l.error || ""} ${l.request?.model || ""}`
          .toLowerCase()
          .includes(search.toLowerCase())),
  );
  const [historyOpen, setHistoryOpen] = useState(null);
  const generating = busy || isRunning(currentJob);
  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebar ? "open" : ""}`}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigate("full");
          }}
        >
          <span className="brand-icon">
            <AudioLines size={26} />
          </span>
          <span>
            千问<span className="brand-sub">AUDIO STUDIO</span>
          </span>
        </a>
        <span className="sidebar-label">创作工作台</span>
        <nav>
          {nav.map(([id, label, Icon], i) => (
            <React.Fragment key={id}>
              {i === 4 && (
                <span className="sidebar-label section-label">资源与记录</span>
              )}
              <button
                className={page === id ? "active" : ""}
                onClick={() => navigate(id)}
              >
                <Icon size={19} />
                <span>{label}</span>
                {id === "model" && <small className="ai-badge">AI</small>}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button
            onClick={() => navigate("guide")}
            className={page === "guide" ? "active" : ""}
          >
            <BookOpen size={19} />
            使用指南
          </button>
          <button
            onClick={() => navigate("settings")}
            className={page === "settings" ? "active" : ""}
          >
            <Settings size={19} />
            设置
          </button>
          <div className="local-state">
            <span className={settings?.speech.hasKey ? "configured" : ""} />
            <div>
              <b>本地创作空间</b>
              <small>
                {settings?.speech.hasKey
                  ? "语音服务已配置"
                  : "等待配置语音服务"}
              </small>
            </div>
          </div>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="打开菜单"
              onClick={() => setSidebar(!sidebar)}
            >
              <Menu size={20} />
            </button>
            <span>工作台</span>
            <span className="slash">/</span>
            <b>{titles[page][0]}</b>
          </div>
          <div className="topbar-right">
            <span className="local-badge">本地工作站</span>
            <button
              className="icon-button"
              title="使用指南"
              onClick={() => navigate("guide")}
            >
              <BookOpen size={18} />
            </button>
            <span className="user-avatar">Q</span>
          </div>
        </header>
        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">QIANWEN AUDIO STUDIO</div>
              <h1>
                {titles[page][0]}
                {page === "model" && (
                  <span className="title-badge">AI DIRECTOR</span>
                )}
              </h1>
              <p>{titles[page][1]}</p>
            </div>
            {["full", "single", "fine", "model"].includes(page) && (
              <Button
                icon={Plus}
                onClick={() => {
                  update(newDraft());
                  setTab("editor");
                }}
              >
                新建作品
              </Button>
            )}
          </div>
          {bootError && (
            <div className="notice error">
              <AlertCircle size={18} />
              {bootError}，请确认本地 API 服务已启动。
              <Button onClick={() => location.reload()}>重新连接</Button>
            </div>
          )}
          {settings &&
            !settings.speech.hasKey &&
            ["full", "single", "fine", "model"].includes(page) && (
              <div className="notice">
                <AudioLines size={19} />
                <span>创作之前，先连接你的千问语音服务。</span>
                <button onClick={() => navigate("settings")}>前往配置</button>
              </div>
            )}
          {["full", "single", "fine", "model"].includes(page) && (
            <>
              <div className="workspace-tabs">
                <button
                  className={tab === "editor" ? "active" : ""}
                  onClick={() => setTab("editor")}
                >
                  <FileText size={16} />
                  文稿编辑
                </button>
                <button
                  className={tab === "result" ? "active" : ""}
                  onClick={() => setTab("result")}
                >
                  <AudioLines size={16} />
                  生成结果{currentJob && <span className="tab-dot" />}
                </button>
                <span className="autosave">
                  <Check size={13} />
                  草稿自动保存在本机
                </span>
              </div>
              {tab === "result" ? (
                <section className="card result-card">
                  <JobResult
                    job={currentJob}
                    onRefresh={refresh}
                    notify={notify}
                    onRestore={restore}
                  />
                </section>
              ) : (
                <div className="studio-grid">
                  <div className="editor-column">
                    <section className="card editor-card">
                      <div className="card-heading">
                        <h2>
                          <FileText size={18} />
                          {page === "single"
                            ? "单句文稿"
                            : page === "model"
                              ? "故事原文"
                              : "配音文稿"}
                        </h2>
                        <div className="inline-actions">
                          <input
                            type="file"
                            accept=".txt,.md,.json"
                            ref={fileRef}
                            hidden
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                try {
                                  const text = await f.text();
                                  if (f.name.endsWith(".json")) {
                                    const p = JSON.parse(text);
                                    if (
                                      p.version !== 1 ||
                                      !Array.isArray(p.segments)
                                    )
                                      throw Error(
                                        "需要 version:1 与 segments 数组",
                                      );
                                    update({
                                      segments: p.segments.map((s) => ({
                                        ...defaults,
                                        ...s,
                                        id: uid(),
                                      })),
                                      planText: text,
                                      confirmed: false,
                                      title: p.title || "",
                                    });
                                  } else update({ text });
                                  notify("已导入文稿");
                                } catch (err) {
                                  notify(err.message, "error");
                                }
                                e.target.value = "";
                              }
                            }}
                          />
                          <button
                            className="text-button"
                            onClick={() => fileRef.current.click()}
                          >
                            <Upload size={14} />
                            导入文稿
                          </button>
                        </div>
                      </div>
                      <input
                        className="work-title"
                        aria-label="作品名称"
                        value={d.title}
                        onChange={(e) => update({ title: e.target.value })}
                        placeholder="给这次创作起个名字（可选）"
                      />
                      {page === "single" ? (
                        <input
                          className="single-input"
                          aria-label="单句文本"
                          placeholder="输入一句想说的话…"
                          value={d.text}
                          onChange={(e) => update({ text: e.target.value })}
                        />
                      ) : (
                        <textarea
                          className="manuscript"
                          aria-label="配音文本"
                          placeholder={
                            page === "model"
                              ? "粘贴故事、对话或长文，AI 将按你的要求分配人物和情绪…"
                              : "在这里写下你的文字，或导入 TXT / Markdown 文稿…\n\n一段故事、一篇文章，或是一个新的灵感。"
                          }
                          value={d.text}
                          onChange={(e) =>
                            update({ text: e.target.value, confirmed: false })
                          }
                        />
                      )}
                      <div className="editor-footer">
                        <div>
                          <span>{d.text.length.toLocaleString()} 字</span>
                          <span>
                            ≈ {Math.max(0, Math.round(d.text.length / 4))} 秒
                          </span>
                        </div>
                        <button
                          className="text-button"
                          onClick={() => update({ text: "" })}
                        >
                          清空正文
                        </button>
                      </div>
                    </section>
                    {page === "full" && (
                      <section className="card ai-card">
                        <Toggle
                          label={
                            <>
                              <Sparkles size={17} />
                              AI 文稿处理
                            </>
                          }
                          hint="先整理文本，审核满意后再生成语音"
                          checked={d.useAI}
                          onChange={(v) => update({ useAI: v })}
                        />
                        {d.useAI && (
                          <>
                            <textarea
                              rows={3}
                              aria-label="文稿处理要求"
                              value={d.instruction}
                              onChange={(e) =>
                                update({ instruction: e.target.value })
                              }
                            />
                            <Button
                              icon={busy ? Loader2 : Sparkles}
                              disabled={busy || !d.text.trim()}
                              onClick={() => processText("rewrite")}
                            >
                              整理文稿
                            </Button>
                          </>
                        )}
                      </section>
                    )}
                    {page === "single" && (
                      <section className="card tag-card">
                        <h3>给声音一点情绪</h3>
                        <p className="muted">
                          点击标签，在正文末尾插入；可在正文中移动位置。
                        </p>
                        <div className="tag-buttons">
                          {[
                            "excited",
                            "serious",
                            "curious",
                            "whispers",
                            "sad",
                            "laughing",
                            "sighing",
                          ].map((t) => (
                            <button
                              key={t}
                              onClick={() =>
                                update({ text: d.text + `[${t}]` })
                              }
                            >
                              {tags[t]} <code>[{t}]</code>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                    {["fine", "model"].includes(page) && (
                      <>
                        <section className="card direction-card">
                          <div className="card-heading">
                            <h2>
                              <Sparkles size={18} />
                              {page === "model" ? "你的配音构想" : "拆分与编排"}
                            </h2>
                            <span className="badge">AI 辅助</span>
                          </div>
                          <textarea
                            aria-label="配音要求"
                            rows={3}
                            value={d.requirements}
                            onChange={(e) =>
                              update({
                                requirements: e.target.value,
                                confirmed: false,
                              })
                            }
                            placeholder={
                              page === "model"
                                ? "例如：旁白温柔克制，小女孩活泼好奇，父亲沉稳。按角色拆分，保留全部对白，在转折处营造悬念。"
                                : "例如：按自然段拆分，保留原文；对话与旁白分开。"
                            }
                          />
                          <div className="direction-footer">
                            <span>
                              <BookOpen size={14} />
                              自动参考千问配音资料与可用音色
                            </span>
                            <Button
                              kind="soft"
                              icon={busy ? Loader2 : Sparkles}
                              disabled={busy || !d.text.trim()}
                              onClick={() =>
                                processText(page === "model" ? "plan" : "split")
                              }
                            >
                              {page === "model"
                                ? "生成配音脚本"
                                : "AI 拆分文稿"}
                            </Button>
                          </div>
                        </section>
                        <section className="segments-section">
                          <div className="section-heading">
                            <h2>
                              配音片段 <span>{d.segments.length}</span>
                            </h2>
                            <div className="inline-actions">
                              <Button
                                icon={Plus}
                                onClick={() =>
                                  updateSegments([
                                    ...d.segments,
                                    newSegment(d.params),
                                  ])
                                }
                              >
                                添加片段
                              </Button>
                              <Button
                                icon={Copy}
                                disabled={!d.segments.length}
                                onClick={() =>
                                  downloadJson(
                                    {
                                      version: 1,
                                      title: d.title,
                                      segments: d.segments,
                                    },
                                    "qianwen-script.json",
                                  )
                                }
                              >
                                导出脚本
                              </Button>
                            </div>
                          </div>
                          {!d.segments.length && (
                            <div className="card">
                              <Empty
                                icon={SlidersHorizontal}
                                title="从第一个片段开始"
                                description="让 AI 拆分原文，或手动添加每一段文字与音色。"
                              />
                            </div>
                          )}
                          {d.segments.map((s, i) => (
                            <section
                              className="card segment-card"
                              key={s.id || i}
                            >
                              <div className="segment-header">
                                <span className="segment-index">
                                  {String(i + 1).padStart(2, "0")}
                                </span>
                                <input
                                  aria-label={`片段${i + 1}角色`}
                                  value={s.speaker || ""}
                                  placeholder="角色 / 旁白"
                                  onChange={(e) =>
                                    changeSegment(i, {
                                      speaker: e.target.value,
                                    })
                                  }
                                />
                                <button
                                  className="icon-button"
                                  aria-label={`上移片段${i + 1}`}
                                  disabled={i === 0}
                                  onClick={() => {
                                    const a = [...d.segments];
                                    [a[i - 1], a[i]] = [a[i], a[i - 1]];
                                    updateSegments(a);
                                  }}
                                >
                                  <ArrowUp size={15} />
                                </button>
                                <button
                                  className="icon-button"
                                  aria-label={`下移片段${i + 1}`}
                                  disabled={i === d.segments.length - 1}
                                  onClick={() => {
                                    const a = [...d.segments];
                                    [a[i + 1], a[i]] = [a[i], a[i + 1]];
                                    updateSegments(a);
                                  }}
                                >
                                  <ArrowDown size={15} />
                                </button>
                                <button
                                  className="icon-button danger"
                                  aria-label={`删除片段${i + 1}`}
                                  onClick={() =>
                                    updateSegments(
                                      d.segments.filter((_, n) => n !== i),
                                    )
                                  }
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                              <textarea
                                aria-label={`片段${i + 1}文本`}
                                rows={3}
                                value={s.text}
                                onChange={(e) =>
                                  changeSegment(i, { text: e.target.value })
                                }
                              />
                              <details>
                                <summary>
                                  <SlidersHorizontal size={15} />
                                  {voices.find(
                                    (v) =>
                                      v.id === s.voice && v.model === s.model,
                                  )?.name || s.voice}{" "}
                                  <span>
                                    {s.rate}× · {s.format?.toUpperCase()} ·
                                    参数设置
                                  </span>
                                </summary>
                                <Parameters
                                  compact
                                  value={s}
                                  onChange={(v) => changeSegment(i, v)}
                                  voices={voices}
                                  region={region}
                                  onPick={pick}
                                />
                              </details>
                              <div className="segment-action">
                                <small>{s.text.length} 字</small>
                                <Button
                                  icon={Play}
                                  disabled={
                                    generating ||
                                    !s.text.trim() ||
                                    (page === "model" && !d.confirmed)
                                  }
                                  onClick={() => run([s])}
                                >
                                  生成此段
                                </Button>
                              </div>
                            </section>
                          ))}
                        </section>
                        {page === "model" && d.segments.length > 0 && (
                          <section className="card script-review">
                            <details>
                              <summary>
                                <ScrollText size={17} />
                                固定格式 JSON 脚本
                              </summary>
                              <textarea
                                className="code"
                                aria-label="JSON 脚本"
                                rows={12}
                                value={d.planText}
                                onChange={(e) =>
                                  update({
                                    planText: e.target.value,
                                    confirmed: false,
                                  })
                                }
                              />
                              <Button
                                onClick={() => {
                                  try {
                                    const p = JSON.parse(d.planText);
                                    if (p.version !== 1 || !p.segments?.length)
                                      throw Error(
                                        "脚本需要 version:1 和非空 segments 数组",
                                      );
                                    update({
                                      segments: p.segments.map((s) => ({
                                        ...defaults,
                                        ...s,
                                        id: uid(),
                                      })),
                                      title: p.title || d.title,
                                      confirmed: false,
                                    });
                                    notify("JSON 修改已应用到片段");
                                  } catch (e) {
                                    notify(e.message, "error");
                                  }
                                }}
                              >
                                应用 JSON 到片段
                              </Button>
                              <Button
                                onClick={() =>
                                  update({
                                    planText: JSON.stringify(
                                      {
                                        version: 1,
                                        title: d.title,
                                        segments: d.segments,
                                      },
                                      null,
                                      2,
                                    ),
                                    confirmed: false,
                                  })
                                }
                              >
                                用当前片段更新 JSON
                              </Button>
                            </details>
                            <Toggle
                              checked={d.confirmed}
                              onChange={(v) => update({ confirmed: v })}
                              label="我已审核当前片段，确认用于合成"
                              hint="修改片段或参数后，需要重新确认。"
                            />
                          </section>
                        )}
                      </>
                    )}
                  </div>
                  <aside className="config-column">
                    <section className="card config-card">
                      <div className="card-heading">
                        <h2>
                          <SlidersHorizontal size={18} />
                          {["fine", "model"].includes(page)
                            ? "默认声音设置"
                            : "声音设置"}
                        </h2>
                        <span className="tiny-label">VOICE</span>
                      </div>
                      {["fine", "model"].includes(page) && (
                        <p className="muted">
                          用于新片段和 AI 编排，已有片段可独立调整。
                        </p>
                      )}
                      <Parameters
                        value={d.params}
                        onChange={(p) =>
                          update({ params: p, confirmed: false })
                        }
                        voices={voices}
                        region={region}
                        onPick={pick}
                      />
                      <div className="generate-footer">
                        <Button
                          className="generate-button"
                          kind="primary"
                          icon={generating ? Loader2 : AudioLines}
                          disabled={
                            generating ||
                            (page === "full" && d.useAI) ||
                            (page === "model" && !d.confirmed) ||
                            (["fine", "model"].includes(page)
                              ? !d.segments.length
                              : !d.text.trim())
                          }
                          onClick={() =>
                            run(
                              ["fine", "model"].includes(page)
                                ? d.segments
                                : [
                                    {
                                      ...d.params,
                                      text: d.text,
                                      speaker: "旁白",
                                    },
                                  ],
                            )
                          }
                        >
                          {generating
                            ? "正在生成…"
                            : page === "full" && d.useAI
                              ? "请先整理并审核文稿"
                              : `生成${["fine", "model"].includes(page) ? "全部" : ""}音频`}
                        </Button>
                        <p>
                          {["fine", "model"].includes(page)
                            ? `${d.segments.length} 个片段 · 按顺序合成`
                            : "生成后可试听、下载和再次编辑"}
                        </p>
                      </div>
                    </section>
                    <div className="tip">
                      <span>
                        <Sparkles size={17} />
                        创作小贴士
                      </span>
                      <p>
                        {page === "model"
                          ? "描述人物的性格与场景，AI 会参考音色资料编排。审核片段后再开始合成。"
                          : "自然的标点和恰当的分段，会让配音更有呼吸感。通过表达指令，告诉声音你想要的情绪。"}
                      </p>
                      <button
                        className="text-button"
                        onClick={() => navigate("guide")}
                      >
                        查看配音指南
                      </button>
                    </div>
                  </aside>
                </div>
              )}
            </>
          )}
          {page === "voices" && (
            <VoiceLibrary voices={voices} region={region} />
          )}
          {page === "settings" && (
            <SettingsPage
              settings={settings}
              onSaved={setSettings}
              notify={notify}
            />
          )}
          {page === "history" && (
            <>
              <div className="list-toolbar">
                <div className="search">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索作品或配音文本"
                  />
                </div>
                <select
                  aria-label="历史类型"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">全部类型</option>
                  {Object.entries(typeName).map(([v, n]) => (
                    <option key={v} value={v}>
                      {n}
                    </option>
                  ))}
                </select>
                <Button icon={RefreshCw} onClick={refresh}>
                  刷新
                </Button>
              </div>
              <div className="history-list">
                {history.map((j) => (
                  <section className="card history-card" key={j.id}>
                    <div className="history-row">
                      <button
                        className="history-title"
                        onClick={() =>
                          setHistoryOpen(historyOpen === j.id ? null : j.id)
                        }
                      >
                        <span className="history-icon">
                          <FileAudio size={22} />
                        </span>
                        <span>
                          <strong>{j.title}</strong>
                          <small>
                            {typeName[j.type]} · {j.segments.length} 段 ·{" "}
                            {new Date(j.created).toLocaleString("zh-CN")}
                          </small>
                        </span>
                      </button>
                      <span className={`status ${j.status}`}>
                        {statusName[j.status]}
                      </span>
                      <button
                        className="icon-button"
                        title="删除作品"
                        disabled={isRunning(j)}
                        onClick={async () => {
                          if (!confirm("删除这条历史记录及其本地音频？"))
                            return;
                          try {
                            await api("/jobs/" + j.id, "DELETE");
                            refresh();
                          } catch (e) {
                            notify(e.message, "error");
                          }
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                      <button
                        className="icon-button"
                        title="展开作品"
                        onClick={() =>
                          setHistoryOpen(historyOpen === j.id ? null : j.id)
                        }
                      >
                        <ChevronDown size={17} />
                      </button>
                    </div>
                    {historyOpen === j.id && (
                      <JobResult
                        job={j}
                        onRefresh={refresh}
                        notify={notify}
                        onRestore={restore}
                      />
                    )}
                  </section>
                ))}
                {!history.length && (
                  <section className="card">
                    <Empty
                      icon={History}
                      title="还没有创作记录"
                      description="完成一次配音后，文稿、参数和音频都会保存在这里。"
                    />
                  </section>
                )}
              </div>
            </>
          )}
          {page === "logs" && (
            <>
              <div className="list-toolbar">
                <div className="search">
                  <Search size={17} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索模型、地址或错误信息"
                  />
                </div>
                <select
                  value={filter}
                  aria-label="日志类型"
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">全部请求</option>
                  <option value="speech">千问语音</option>
                  <option value="text">文本模型</option>
                </select>
                <Button
                  icon={Download}
                  onClick={() =>
                    downloadJson(matchingLogs, "request-logs.json")
                  }
                >
                  导出日志
                </Button>
                <Button
                  icon={Trash2}
                  onClick={async () => {
                    if (confirm("清空已完成的请求日志？")) {
                      await api("/logs", "DELETE");
                      setLogs(await api("/logs"));
                    }
                  }}
                >
                  清空
                </Button>
              </div>
              <section className="card log-table">
                <div className="log-table-header">
                  <span>请求 / 模型</span>
                  <span>状态</span>
                  <span>耗时</span>
                  <span>时间</span>
                </div>
                {matchingLogs.map((l) => (
                  <React.Fragment key={l.id}>
                    <button
                      className="log-row"
                      onClick={() =>
                        setExpandedLog(expandedLog === l.id ? null : l.id)
                      }
                    >
                      <span>
                        <b>
                          {l.kind === "speech" ? "千问语音" : "文本模型"}{" "}
                          <small>{l.method}</small>
                        </b>
                        <code>{l.request?.model || l.url}</code>
                        {l.network && (
                          <small className="request-route">
                            {l.network.route === "proxy"
                              ? `代理 · ${l.network.proxyUrl}`
                              : "直连"}
                            {l.network.attempts?.length > 1
                              ? " · 已尝试备用连接"
                              : ""}
                          </small>
                        )}
                      </span>
                      <span
                        className={`status ${l.status === "pending" ? "running" : l.status}`}
                      >
                        {l.status === "pending"
                          ? "请求中"
                          : l.status === "success"
                            ? "成功"
                            : l.status === "cancelled"
                              ? "已取消"
                              : "失败"}{" "}
                        {l.httpStatus}
                      </span>
                      <span>{l.duration} ms</span>
                      <span>
                        {new Date(l.created).toLocaleTimeString("zh-CN")}
                      </span>
                    </button>
                    {expandedLog === l.id && (
                      <pre className="log-detail">
                        {JSON.stringify(l, null, 2)}
                      </pre>
                    )}
                  </React.Fragment>
                ))}
                {!matchingLogs.length && (
                  <Empty
                    icon={ScrollText}
                    title="暂无请求日志"
                    description="语音合成、模型获取和文本处理请求会自动记录在这里。"
                  />
                )}
              </section>
            </>
          )}
          {page === "guide" && (
            <section className="card guide-card">
              <div className="card-heading">
                <h2>
                  <BookOpen size={19} />
                  千问配音完整参考
                </h2>
                <Button
                  icon={Download}
                  onClick={() => {
                    const u = URL.createObjectURL(
                      new Blob([guide], { type: "text/markdown" }),
                    );
                    const a = document.createElement("a");
                    a.href = u;
                    a.download = "qwen-audio-guide.md";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(u), 1000);
                  }}
                >
                  下载说明文档
                </Button>
              </div>
              <p className="muted">
                AI 编排时会自动读取这份资料，实际参数与音色仍由服务端校验。
              </p>
              <div className="workspace-tabs" role="group" aria-label="指南查看方式">
                <button className={guideView === "markdown" ? "active" : ""}
                  aria-pressed={guideView === "markdown"} onClick={() => setGuideView("markdown")}>
                  Markdown
                </button>
                <button className={guideView === "source" ? "active" : ""}
                  aria-pressed={guideView === "source"} onClick={() => setGuideView("source")}>
                  原文
                </button>
              </div>
              {!guide ? <p className="muted">正在加载资料…</p> : guideView === "source" ? (
                <pre className="guide-text">{guide}</pre>
              ) : (
                <div className="guide-markdown">
                  <Markdown remarkPlugins={[remarkGfm]}>{guide}</Markdown>
                </div>
              )}
            </section>
          )}
          <footer className="page-footer">
            <AudioLines size={14} />
            <span>千问语音工作站</span>
            <span>让文字被听见</span>
          </footer>
        </div>
      </main>
      {picker && (
        <div className="modal-backdrop" onClick={() => setPicker(null)}>
          <section
            className="modal card"
            role="dialog"
            aria-modal="true"
            aria-label="选择配音音色"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <h2>挑选一个声音</h2>
                <p className="muted">先试听，再选择适合内容的音色。</p>
              </div>
              <button
                className="icon-button"
                aria-label="关闭音色库"
                onClick={() => setPicker(null)}
              >
                <X size={21} />
              </button>
            </div>
            <VoiceLibrary
              voices={voices}
              model={picker.model}
              region={region}
              onSelect={(v) => {
                picker.onSelect(v);
                setPicker(null);
              }}
            />
          </section>
        </div>
      )}
      {toast && (
        <div className={`toast ${toast.type}`} role="status">
          {toast.type === "error" ? (
            <AlertCircle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <span>{toast.message}</span>
          <button aria-label="关闭提示" onClick={() => setToast(null)}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
