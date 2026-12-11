export const MODELS = [
  "qwen-audio-3.1-tts-flash",
  "qwen-audio-3.1-tts-plus",
  "qwen-audio-3.0-tts-flash",
  "qwen-audio-3.0-tts-plus",
];
export const defaults = {
  model: MODELS[0],
  voice: "longanhuan_v3.1",
  format: "wav",
  sample_rate: 24000,
  volume: 50,
  rate: 1,
  pitch: 1,
  seed: 0,
  instruction: "",
  language_hints: [],
  enable_ssml: false,
  enable_markdown_filter: false,
  word_timestamp_enabled: false,
  enable_aigc_tag: false,
  bit_rate: 32,
  aigc_propagator: "",
  aigc_propagate_id: "",
  hot_fix: {},
};
export const languages = [
  ["", "自动识别"],
  ["zh", "中文"],
  ["en", "英语"],
  ["ja", "日语"],
  ["ko", "韩语"],
  ["fr", "法语"],
  ["de", "德语"],
  ["pt", "葡萄牙语"],
  ["it", "意大利语"],
  ["vi", "越南语"],
  ["id", "印尼语"],
  ["es", "西班牙语"],
  ["ru", "俄语"],
  ["th", "泰语"],
  ["ms", "马来语"],
  ["fil", "菲律宾语"],
  ["ar", "阿拉伯语"],
  ["other", "其他语种"],
  ["zh-yue", "广东话"],
  ["zh-sh", "上海话"],
  ["zh-ne", "东北话"],
  ["zh-cq", "重庆话"],
  ["zh-sx", "陕西话"],
  ["zh-yn", "云南话"],
  ["zh-nb", "宁波话"],
  ["zh-gs", "甘肃话"],
  ["zh-gz", "贵州话"],
  ["zh-ha", "河南话"],
  ["zh-he", "河北话"],
  ["zh-hb", "湖北话"],
  ["zh-hn", "湖南话"],
  ["zh-nx", "宁夏话"],
  ["zh-shan", "山西话"],
  ["zh-sd", "山东话"],
  ["zh-qd", "青岛话"],
  ["zh-sc", "四川话"],
  ["zh-jx", "江西话"],
  ["zh-zj", "浙江话"],
];
export const tags = {
  sad: "悲伤",
  amazed: "惊叹",
  "deep and loud shouting": "深沉呐喊",
  trembling: "颤抖",
  angry: "愤怒",
  excited: "兴奋",
  sarcastic: "讽刺",
  curious: "好奇",
  "like dracula": "吸血鬼语气",
  bored: "无聊",
  tired: "疲倦",
  scornful: "轻蔑",
  shouting: "大喊",
  asmr: "轻声",
  panicked: "惊慌",
  mischievously: "调皮",
  empathetic: "共情",
  whispers: "耳语",
  reluctantly: "不情愿",
  crying: "哭泣",
  serious: "严肃",
  "very slowly": "非常缓慢",
  "very fast": "非常快速",
  gasp: "倒吸气",
  sighing: "叹息",
  "clears throat": "清嗓",
  giggles: "咯咯笑",
  laughing: "大笑",
  cough: "咳嗽",
  snorts: "哼声",
};
export function validateSegment(raw, voices, region) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("片段必须是对象");
  const s = { ...defaults, ...raw };
  if (!MODELS.includes(s.model)) throw Error("不支持的语音模型");
  if (typeof s.text !== "string" || !s.text.trim())
    throw Error("请输入配音文本");
  if (s.text.length > 20000) throw Error("单段文本过长，请拆分到 20000 字以内");
  if (typeof s.voice !== "string" || !s.voice.trim()) throw Error("请选择音色");
  const voice = voices.find((v) => v.id === s.voice && v.model === s.model);
  if (!voice && voices.some((v) => v.id === s.voice))
    throw Error("该系统音色属于其他模型，不能当作自定义音色使用");
  if (!voice && !s.custom_voice)
    throw Error("音色与模型不匹配；自定义音色需明确启用自定义音色");
  if (voice && region && !voice.regions.includes(region))
    throw Error("该音色不支持当前地域，请切换地域或音色");
  if (!["wav", "mp3", "pcm", "opus"].includes(s.format))
    throw Error("无效音频格式");
  if (![8000, 12000, 16000, 22050, 24000, 44100, 48000].includes(s.sample_rate))
    throw Error("无效采样率");
  if (
    s.format === "opus" &&
    ![8000, 12000, 16000, 24000, 48000].includes(s.sample_rate)
  )
    throw Error("Opus 不支持该采样率");
  for (const [k, min, max, int] of [
    ["volume", 0, 100, true],
    ["rate", 0.5, 2],
    ["pitch", 0.5, 2],
    ["seed", 0, 65535, true],
    ["bit_rate", 6, 510, true],
  ])
    if (
      typeof s[k] !== "number" ||
      !Number.isFinite(s[k]) ||
      s[k] < min ||
      s[k] > max ||
      (int && !Number.isInteger(s[k]))
    )
      throw Error(`${k} 必须在 ${min}～${max} 之间${int ? "且为整数" : ""}`);
  for (const k of [
    "enable_ssml",
    "enable_markdown_filter",
    "word_timestamp_enabled",
    "enable_aigc_tag",
  ])
    if (typeof s[k] !== "boolean") throw Error(`${k} 必须是布尔值`);
  if (
    typeof s.instruction !== "string" ||
    typeof s.aigc_propagator !== "string" ||
    typeof s.aigc_propagate_id !== "string"
  )
    throw Error("指令和标识字段必须为文本");
  if (voice && s.enable_ssml && !voice.ssml) throw Error("该音色不支持 SSML");
  if (voice && s.instruction && !voice.instruction)
    throw Error("该音色不支持指令控制");
  if (voice && s.word_timestamp_enabled && !voice.timestamp)
    throw Error("该音色不支持时间戳");
  if (s.enable_ssml && !/^\s*<speak[\s>]/.test(s.text))
    throw Error("SSML 文本必须使用 <speak> 包裹");
  if (
    !Array.isArray(s.language_hints) ||
    s.language_hints.length > 1 ||
    s.language_hints.some((l) => !languages.some(([code]) => code === l))
  )
    throw Error("请选择一个有效语言提示");
  if (!s.hot_fix || typeof s.hot_fix !== "object" || Array.isArray(s.hot_fix))
    throw Error("发音修正必须是 JSON 对象");
  for (const key of Object.keys(s.hot_fix)) {
    if (
      !["pronunciation", "replace"].includes(key) ||
      !Array.isArray(s.hot_fix[key]) ||
      s.hot_fix[key].some(
        (x) =>
          !x ||
          typeof x !== "object" ||
          Array.isArray(x) ||
          Object.values(x).some((v) => typeof v !== "string"),
      )
    )
      throw Error(
        '发音修正格式：{"pronunciation":[{"原词":"pin1 yin1"}],"replace":[{"原词":"替换"}]}',
      );
  }
  return s;
}
export function ttsBody(s) {
  const keys = [
    "text",
    "voice",
    "format",
    "sample_rate",
    "volume",
    "rate",
    "pitch",
    "seed",
    "instruction",
    "language_hints",
    "enable_ssml",
    "enable_markdown_filter",
    "word_timestamp_enabled",
    "enable_aigc_tag",
    "hot_fix",
  ];
  if (s.format === "opus") keys.push("bit_rate");
  if (s.enable_aigc_tag) keys.push("aigc_propagator", "aigc_propagate_id");
  return {
    model: s.model,
    input: Object.fromEntries(
      keys
        .filter((k) => s[k] !== "" && s[k] !== undefined)
        .map((k) => [k, s[k]]),
    ),
  };
}
