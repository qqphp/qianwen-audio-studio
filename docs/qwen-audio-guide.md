# Qwen-Audio-TTS 配音使用说明

核对日期：2026-12-11。面向本项目四种非实时语音模型，供人工查阅和文本模型编排脚本使用。音色、地域和权限以账号实际开通情况为准。本说明按官方资料重新组织；音色明细以 `shared/voices.json` 为准。

## 1. 模型、地域与音色

支持 qwen-audio-3.1-tts-flash、qwen-audio-3.1-tts-plus、qwen-audio-3.0-tts-flash、qwen-audio-3.0-tts-plus。系统音色不能跨模型混用，即使名称相同也应核对 ID。3.0 基础音色 ID 包含完整模型前缀，不能删除前缀，也不能改写成 3.1 ID。

当前清单：3.1 plus 系统音色 4 个；3.1 flash 系统音色 153 个；3.0 plus 系统音色 2 个；3.0 flash 系统音色 12 个。3.0 两个模型另各有 597 个基础音色，来自用户提供的 Excel。基础音色同一后缀共用试听文件。官方推荐优先评估系统音色的稳定性。

3.1 flash 中，多语种与方言、精品英文、小语种三类支持北京与新加坡；其余类别仅北京。不要因模型在某地域提供服务，就推断该模型的所有音色都支持那个地域。3.1 plus 与 3.0 两种模型在非实时指南中列入北京和新加坡范围，系统音色没有另列上述 flash 类别限制；自定义音色需按创建地域与目标模型确认。法兰克福地址属于官方 API 的地域格式，但非实时指南的 Qwen 模型支持范围未列该地域，工作站不会为该地域的系统音色放行。

每个音色记录独立的 SSML、指令和时间戳能力。例如 3.0 flash 的 loongmary、loongeva_v3.6、loongjohn 不支持这三项，不要为其插入对应控制项。

## 2. HTTP 调用与认证

POST `https://{WorkspaceId}.{Region}.maas.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer`

Region 使用 cn-beijing、ap-southeast-1 或 eu-central-1。WorkspaceId 是语音业务空间 ID。Authorization 使用 `Bearer API_KEY`，Content-Type 使用 application/json。业务空间、地域、密钥必须对应。自定义网关可在设置中填写完整地址。

```json
{
  "model": "qwen-audio-3.1-tts-flash",
  "input": {
    "text": "欢迎来到千问语音工作站。",
    "voice": "longanhuan_v3.1",
    "format": "wav",
    "sample_rate": 24000
  }
}
```

参数属于 input，不使用 OpenAI 的 audio/speech 请求结构。非流式成功结果从 output.audio.url 取得文件链接，request_id 用于排查。链接仅保留 24 小时，应及时下载。工作站自动保存到 data/audio，历史记录播放本地副本。

## 3. 完整合成参数

| 字段                   | 类型及范围                                           | 官方默认值 / 使用要点                   |
| ---------------------- | ---------------------------------------------------- | --------------------------------------- |
| model                  | 四种模型 ID                                          | 请求顶层必填                            |
| text                   | string                                               | 待朗读正文，input 内必填                |
| voice                  | string                                               | 与模型匹配的系统、基础或自定义 ID，必填 |
| format                 | mp3 / pcm / wav / opus                               | mp3；PCM 无容器头，播放需提供采样参数   |
| sample_rate            | 8000 / 12000 / 16000 / 22050 / 24000 / 44100 / 48000 | 22050 Hz；Opus 不支持 22050、44100      |
| bit_rate               | 整数 6～510                                          | 32 kbps；仅 Opus 生效                   |
| volume                 | 整数 0～100                                          | 50                                      |
| rate                   | 数值 0.5～2.0                                        | 1.0；语速倍率                           |
| pitch                  | 数值 0.5～2.0                                        | 1.0；音调倍率                           |
| seed                   | 整数 0～65535                                        | 0；相同版本、文本、音色和参数下复现     |
| language_hints         | string[]                                             | 仅第一个语言值生效，应只传一个          |
| instruction            | string                                               | 自然语言描述语种、表达、角色和情感      |
| enable_ssml            | boolean                                              | 使用 SSML 时设 true，需音色支持         |
| word_timestamp_enabled | boolean                                              | false；只在 SSE 输出有效，需音色支持    |
| enable_markdown_filter | boolean                                              | false；服务端将 Markdown 转换为适读文本 |
| hot_fix                | object                                               | pronunciation 与 replace 两类修正       |
| enable_aigc_tag        | boolean                                              | false；在 WAV、MP3、Opus 中嵌入隐性标识 |
| aigc_propagator        | string                                               | 开启标识时生效，默认阿里云 UID          |
| aigc_propagate_id      | string                                               | 开启标识时生效，默认本次请求 ID         |

工作站初始选择 WAV / 24000 Hz，以便浏览器试听；这与官方未传参数时的默认值不同。单段 20000 字、单次 200 段是工作站的操作限制，不代表官方最大长度。长文按语义分段可减少重试成本；全文页面不自动改写原文。

## 4. 语种、数字、符号与发音

先确保文本使用音色支持的语言。常用语言提示：zh 中文、en 英语、fr 法语、de 德语、ja 日语、ko 韩语、ru 俄语、pt 葡萄牙语、th 泰语、id 印尼语、vi 越南语、es 西班牙语、it 意大利语、ms 马来语、fil 菲律宾语、ar 阿拉伯语。3.1 flash 可使用 other 提示其他语种，但提示不能赋予音色本来不具备的能力。音色列表针对多语种音色还列出 tl（他加禄语）写法；普通接口文档列 fil。工作站常规语言选择使用接口文档的 fil。

数字、缩写和符号读法不合适时，先尝试 language_hints。例如英文内容可用 en 引导英文符号发音。对特定词纠音使用 hot_fix，不要把纠音说明写进正文。

```json
{
  "pronunciation": [{ "重庆": "chong2 qing4" }],
  "replace": [{ "AI": "人工智能" }]
}
```

pronunciation 的键是原词，值是带声调数字的拼音，音节之间空格分隔。replace 在合成前将原词替换为指定文本；替换可能改变内容，应人工审核。固定的日期、金额或缩写也可先用文本模型改写成读法明确的正文，再合成。

## 5. Markdown 过滤

将 enable_markdown_filter 设为 true，可以让服务处理标题、表格、链接等 Markdown 结构。它是合成前的文本转换，不能假定任何表格都将按某种固定顺序完整朗读。要求精确的表格播报时，先将每行转为“项目、数值、单位”的自然语言，再审核结果。代码块、网址、引用脚注等不适合口播的内容，建议先明确是否保留。

处理路径可选择：直接原文合成；原文加服务端 Markdown 过滤；或先由文本模型整理，再审核、合成。不要默认同时进行多个有损处理。SSML 和 Markdown 各有自己的语法，应避免对 SSML 文稿使用 Markdown 清理而破坏标签。

## 6. 自然语言指令

四种 Qwen-Audio-TTS 的系统、复刻和设计音色都可按各自支持范围使用 instruction。部分系统音色明确不支持时，以音色表为准。instruction 写表达要求，text 写实际说出的内容。

建议写具体可听见的特征，例如“使用普通话，语气平静、吐字清晰，叙述速度略慢，句末自然收束”。不要把创作新音色和控制现有音色混为一谈。选择已有 voice 之后，指令主要影响其表达方式；需要新的性别、年龄和声线应使用音色设计。

避免自相矛盾的指令，例如既要求非常快又设置 rate 为 0.5。语速、音调等数值参数提供稳定控制，指令补充情感与场景。每次小范围调整并试听。

## 7. 方言

系统音色应选择直接支持目标方言、或支持方言指令的音色。支持指令的音色可设置“请用上海话表达”。复刻音色可按支持范围通过指令指定方言；设计音色目前不支持方言。

3.1 flash 的四个多语种音色为 longanhuan_v3.1、longanlingxin_v3.1、longanfengyue_v3.1、xunanchuan_v3.1。官方明确四者共同支持上海话、广东话、东北话、重庆话、陕西话、云南话、宁波话、甘肃话，以及日语、韩语、法语、德语、葡萄牙语、意大利语、越南语、印尼语。

这些音色可用 language_hints 指定方言；同时使用 instruction 时仅描述情感，不要在指令里重复或冲突地指定语言。正文也应符合目标语言或方言。例如上海话正文可写“侬好，今朝天气蛮好。”并选 zh-sh。

音色文档列出的提示代码还包括：zh-yue 广东、zh-ne 东北、zh-gs 甘肃、zh-gz 贵州、zh-ha 河南、zh-he 河北、zh-hb 湖北、zh-hn 湖南、zh-nx 宁夏、zh-sx 陕西、zh-shan 山西、zh-sd 山东、zh-qd 青岛、zh-sc 四川、zh-cq 重庆、zh-yn 云南、zh-jx 江西、zh-zj 浙江、zh-nb 宁波、zh-sh 上海。这是代码表，不能据此推断四个音色保证支持所有方言。超出明确支持范围需要自行试听评估，other 也不保证效果。

## 8. 情感、风格与副语言标签

标签直接放入 text，不是额外的 emotion 参数。以下控制标签影响后续文字，直到遇到新的控制标签；服务自动拆句后，其作用以拆分后的文本为界。因此跨段需要的情感应在每段重新指定。

| 标签                     | 含义         | 标签            | 含义      |
| ------------------------ | ------------ | --------------- | --------- |
| [sad]                    | 悲伤         | [amazed]        | 惊叹      |
| [deep and loud shouting] | 深沉大声呐喊 | [trembling]     | 颤抖      |
| [angry]                  | 愤怒         | [excited]       | 兴奋      |
| [sarcastic]              | 讽刺         | [curious]       | 好奇      |
| [like dracula]           | 吸血鬼语气   | [bored]         | 无聊      |
| [tired]                  | 疲倦         | [scornful]      | 轻蔑      |
| [shouting]               | 大喊         | [asmr]          | 轻声 ASMR |
| [panicked]               | 惊慌         | [mischievously] | 调皮      |
| [empathetic]             | 共情         | [whispers]      | 耳语      |
| [reluctantly]            | 不情愿       | [crying]        | 哭泣      |
| [serious]                | 严肃         | [very slowly]   | 非常缓慢  |
| [very fast]              | 非常快速     |                 |           |

副语言（官方称富语言）标签在当前位置插入声音，不改变前后文本的情感：[gasp] 倒吸气、[sighing] 叹息、[clears throat] 清嗓、[giggles] 咯咯笑、[laughing] 大笑、[cough] 咳嗽、[snorts] 哼声或嗤笑。

示例：`[curious]你听见了吗？[sighing][serious]我们得马上出发。` 只使用已列出的标签，不要编造 [happy]、[pause] 等未核实标签。停顿应使用支持的 SSML break 或拆段，不能假设任意方括号都有效。标签并非舞台备注；“（轻笑）”可能被直接读出。

## 9. SSML 与 LaTeX

使用 SSML 前检查音色能力，并设 enable_ssml=true。所有正文放入 speak 根标签；多个 speak 可并列，不可嵌套。XML 文本中的 &、<、>、引号等要按需要转义。SSML 不是完整通用浏览器 XML，不能直接套用其他厂商的任意标签。

官方语法以 speak 的 rate、pitch、volume、voice 控制全段或局部属性，以 break、phoneme、say-as、sub 等控制停顿、发音和替换。不同标签的属性和兼容范围应查 SSML 专页，尤其背景音乐、音效、语言切换，不应跨厂商猜测。本工作站提供原文 SSML 输入，保持原样传给服务，不擅自重写标签。

```xml
<speak rate="0.9">欢迎收听。<break time="500ms"/>今天，我们聊聊声音。</speak>
```

HTTP 参数页提到 Qwen 可直接在中文文本中用一对美元符号包裹 LaTeX 公式；SSML/LaTeX 专页的支持范围目前仅列 CosyVoice，两处存在差异。对 Qwen 的公式朗读不要承诺全面支持，应先用目标模型测试。要求稳定时，将公式先转换为中文读法再审核。JSON 中反斜杠需要双写，例如文本中的 `\frac{1}{2}` 在 JSON 表示为 `\\frac{1}{2}`。不要使用 Markdown 的 math 代码块代替行内公式。

### SSML 标签与属性参考

以下为官方 SSML 专页列出的语法。专页部分属性示例采用 CosyVoice，voice 属性也链接到 CosyVoice 音色表，因此不能将示例中的发音人直接用于 Qwen。Qwen 项目建议通过每个片段的 voice 参数分配角色，其他高级效果在目标模型上先试听确认。

| 标签 / 属性                 | 用法与限制                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| speak                       | 必须的根节点。可包含正文及下列五种子标签，不能嵌套 speak。                                                                                                        |
| speak rate                  | 0.5～2 的数值字符串，默认 1；标签属性优先于请求级 rate。                                                                                                          |
| speak pitch                 | 0.5～2 的数值字符串，默认 1；标签属性优先于请求级 pitch。                                                                                                         |
| speak volume                | 0～100 的整数字符串，默认 50；标签属性优先于请求级 volume。                                                                                                       |
| speak voice                 | 优先于请求级 voice；不得引用不属于目标模型的音色。                                                                                                                |
| speak effect                | robot、lolita、lowpass、echo、eq、lpfilter、hpfilter；同一标签只能有一种，启用会增加延时。                                                                        |
| speak effectValue           | eq 使用 8 个空格分隔的整数增益，均在 -20～20；频段为 40/100/200/400/800/1600/4000/12000 Hz。lpfilter / hpfilter 为截止频率整数，大于 0 且不超过输出采样率的一半。 |
| speak bgm                   | 可外网访问的 OSS 音频 URL；应为 16 kHz、单声道、16-bit WAV，短于语音时会循环。URL 内 & 要转为 &amp;。                                                             |
| speak backgroundMusicVolume | 与 bgm 配合设置背景音量；不要当作语音 volume。                                                                                                                    |
| break                       | 自闭合；time 用 1～10 的整数秒，或 50～10000 的整数毫秒；无 time 默认 1 秒。连续 break 总时长最多保留 10 秒。                                                     |
| sub                         | alias 必填，内容仅纯文本；用 alias 替代原文朗读。                                                                                                                 |
| phoneme                     | alphabet 与 ph 必填；alphabet=py 为中文拼音，cmu 为英文 CMU 音标。多个拼音空格分隔，与汉字一一对应；声调 1～5，5 为轻声。内容仅纯文本。                           |
| soundEvent                  | 自闭合；src 必填，为外网可访问的 OSS 音频 URL，16 kHz、单声道、16-bit WAV，文件不超过 2 MB。                                                                      |
| say-as                      | interpret-as 必填，内容仅纯文本；按数据类型朗读。                                                                                                                 |

say-as 的 interpret-as 值：cardinal 标准数值、digits 逐位数字、telephone 电话号、name 人名、address 地址、id 标识符、characters 逐字符、punctuation 标点名称、date 日期、time 时间、currency 金额、measure 计量单位。原文应满足对应数据类型格式，例如 date 使用明确日期，金额附带货币标识，measure 附单位。不要用 say-as 修正一整段任意自然语言。

```xml
<speak rate="0.95" volume="55">
  欢迎致电<sub alias="千问工作室">QW Studio</sub>。
  <break time="600ms"/>
  验证码是<say-as interpret-as="digits">4072</say-as>。
  我们的地址在<phoneme alphabet="py" ph="chong2 qing4">重庆</phoneme>。
</speak>
```

音效和背景音乐由供应商拉取，不会通过工作站本机上传。URL 必须对服务端可访问、签名在请求时有效。优先验证不带音效的短句，然后逐个增加控制项，定位不兼容的标签或属性。

### 公式朗读的处理建议

常见 LaTeX 可表达分数 `\frac{a}{b}`、根式 `\sqrt{x}`、上下标 `x^2` / `a_1`、加减乘除与等式等。复杂公式、单位和希腊字母按专页支持范围核对。不要把代码执行要求、解释或人物备注混入公式分隔符。由于上述 Qwen 支持范围的文档差异，本项目 AI 编排应优先生成审核过的中文读法，例如把分数写为“二分之一”；只有用户要求保留 LaTeX 时才保留原公式，并提醒先进行短句试听。

## 10. SSE、时间戳和用量

设置 X-DashScope-SSE: enable 后，逐条读取 SSE 的 data JSON。sentence-begin 表示开始一句，sentence-synthesis 携带 output.audio.data 的 Base64 音频块，sentence-end 表示句结束；任务须等到 output.finish_reason 为 stop 才算完整结束。音频块按接收顺序解码拼接，不能把文本 Base64 字符串直接连接后一次解码。

word_timestamp_enabled 只在 SSE 有效。字级信息位于 output.sentence.words，含 text、begin_index、end_index、begin_time、end_time；时间单位毫秒，字索引为句内位置，不能直接当作整个作品的字符索引。工作站保存句事件及时间戳 JSON；多段作品中各段时间应分别解释，需要全片字幕时应根据实际段时长另行偏移。

usage 是累计值，不能相加每个事件的 usage。以最后一条为准。3.1 flash 用输入与输出 Token 计费；3.1 plus 按字符计费，也返回 Token 统计；3.0 两种模型按字符计费。本说明不固定价格，单价请查账号所在地域的计费页。

## 11. 复刻与设计音色

复刻使用音频样本，设计使用 voice_prompt。创建时 target_model 绑定目标模型，合成时必须使用完全相同的模型及匹配地域。应先确认音色已可用，再填入工作站“自定义音色 ID”。本项目配置支持使用已有自定义音色；不代替控制台的创建和管理功能。

复刻样本建议使用 10～20 秒、至少 5 秒连续清晰人声；最长 60 秒，文件不超过 10 MB。支持 16-bit WAV、MP3、M4A，采样率至少 16 kHz；双声道仅处理第一声道。避免音乐、混响、背景人声和长时间停顿。音色创建状态需要查询，未就绪时不应合成。

设计描述可组合性别、年龄感、音调、语速、情绪和用途。voice_prompt 支持中英文，最长 500 字符；preview_text 支持中英文，15～200 字符。先试听设计预览，再保存 voice_id。不要要求模仿某个具体人物。复刻与设计共用账号的音色数量配额，当前官方文档为 1000。设计音色暂不支持方言。

## 12. 固定脚本格式与审核

```json
{
  "version": 1,
  "title": "雨夜来信",
  "segments": [
    {
      "speaker": "旁白",
      "model": "qwen-audio-3.1-tts-flash",
      "voice": "longanlingxin_v3.1",
      "text": "[serious]夜深了，桌上的信还没有打开。",
      "instruction": "用普通话轻柔叙述，保留悬念。",
      "format": "wav",
      "sample_rate": 24000,
      "rate": 0.9,
      "pitch": 1,
      "volume": 50
    }
  ]
}
```

speaker 是编辑元信息，不传入 TTS。每段包含实际朗读正文，可使用本说明的 input 参数。model 位于每段顶层，工作站会转为每段独立请求。custom_voice=true 只用于已创建且绑定对应模型的自定义音色，模型不能用它绕过系统音色限制。模型输出只是一份草稿：逐段检查正文完整性、人物音色一致性、方言支持、控制标签、参数范围及朗读效果。审核通过后才发出付费合成请求。

## 13. 排查与工作站数据

遇到 InvalidParameter 先核对音色与模型、采样率与格式、SSML 和控制能力。认证错误检查密钥、业务空间、地域；限流时减少并发、等待后重试。工作站按顺序合成，失败片段可单独重试，已成功片段保留。取消会停止后续请求，但上游已开始的生成可能已计费；不会自动重试付费请求。

密钥保存在本地 data 下的加密配置，解密密钥同机保存，因此应保护整个数据目录。浏览器不回显已保存的密钥；请求日志对密钥和 Authorization 脱敏。日志保留请求正文，历史保留文稿，请按内容保密需求管理本机文件。data 不入 Git。服务仅监听 127.0.0.1，面向个人本机使用。

## 官方来源

- [非实时语音合成](https://docs.bailian.console.aliyun.com/zh/model-studio/non-realtime-tts-user-guide)
- [Qwen-Audio-TTS HTTP API](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-audio-tts-http-api)
- [Qwen-Audio-TTS 音色列表](https://docs.bailian.console.aliyun.com/zh/model-studio/qwen-audio-tts-voice-list)
- [SSML 与 LaTeX](https://docs.bailian.console.aliyun.com/zh/model-studio/ssml-latex-user-guide)
- [音色复刻](https://docs.bailian.console.aliyun.com/zh/model-studio/voice-cloning-user-guide)
- [音色设计](https://docs.bailian.console.aliyun.com/zh/model-studio/voice-design-user-guide)
