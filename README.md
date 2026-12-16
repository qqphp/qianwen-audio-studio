# 千问语音工作站

用 Qwen-Audio-TTS 给文章和多角色对白配音。在本机逐段选音色、调语速、试听，满意后下载单段音频或合并成 WAV。

[快速启动](#快速启动) · [首次配音](#生成第一句) · [配音方式](#选择配音方式) · [配音指南](docs/qwen-audio-guide.md)

[![模型配音编辑器中，旁白和小女孩各有独立的音色、情感标签和生成按钮](assets/readme/segments.png)](assets/readme/segments.png)

**《雨夜来信》** · 本地模拟脚本示例。旁白的台词标记为 `[serious]`，小女孩的问句标记为 `[curious]`。想换一种语气，可以只重做第二段。

## 快速启动

需要 **Node.js 24+**。合并多段音频还需将 **FFmpeg** 加入 PATH，单段生成和下载可直接使用。

**Windows** 用户可双击 [start-service.cmd](start-service.cmd) 安装缺失依赖、构建并打开工作站。关闭浏览器后服务仍在运行，双击 [stop-service.cmd](stop-service.cmd) 停止。

**命令行** 用户在项目根目录运行以下命令，然后打开 [本地工作站](http://127.0.0.1:3001)。

```powershell
npm install
npm run build
npm start
```

<details>
<summary>Windows 后台服务与自定义端口</summary>

启动脚本检查 Node.js 版本，重复启动会复用服务。默认日志和进程记录在 `data/service-3001.*`。停止前会核对项目路径和进程身份。

命令行也可使用 `powershell -ExecutionPolicy Bypass -File scripts/start-service.ps1` / `scripts/stop-service.ps1`。两者均支持 `-Port 3005` 指定端口（启动与停止须保持一致）；启动脚本额外支持 `-OpenBrowser`。脚本也能识别和停止通过 `npm start` 启动的当前项目服务；开发模式的 Vite 与 watch 进程请在原终端按 Ctrl+C 结束。

</details>

## 生成第一句

**编辑器在本机运行，合成时会把文稿发送到配置的语音服务，可能产生费用。** 单句配音只需语音服务的 API Key。

1. 打开 **设置 → 语音配置**，填写请求地址、业务空间 ID、地域和 API Key，点击 **保存配置**。默认地址会替换 `{WorkspaceId}` 和 `{Region}`，也可填写完整网关地址。
2. 进入 **单句配音**，输入“雨停了，窗外亮起一盏灯。”，选择模型和音色。
3. 点击 **生成音频**，在 **生成结果** 中试听或下载。

想先听音色？在 **音频试听** 中点击 **下载缺失样本**，或运行 `npm run voices:download`。首次下载基础音色包可能占用数百 MB，重试时会跳过已有文件。

<details>
<summary>代理设置、连接测试与请求日志</summary>

「设置 → 网络配置」为语音服务和文本模型分别提供三种模式：**跟随系统代理**（默认，每次请求读取 Windows 当前的静态代理开关/地址和绕过列表）、**直接连接**、**指定代理**（HTTP/HTTPS 地址，例如 `http://127.0.0.1:7890`）。旧配置自动使用默认模式，原有密钥保留。修改后保存立即生效，无需重启。

系统代理关闭时会直连；如果接口无法直连，仍需启动代理。PAC 自动脚本、SOCKS 和代理账号密码目前不支持，请使用代理软件提供的 HTTP 端口。非 Windows 主机的跟随系统模式读取 `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` 环境变量。本地回环地址在系统模式下直连。

连接测试使用当前表单和已保存的密钥，不保存修改：文本模型测试 GET `/models`；语音测试 GET 合成地址，不发送生成正文。语音接口返回 400/405/415/422 时仅说明网络可达，不代表已验证合成权限或音质。获取模型与连接测试只有在系统代理发生连接故障时才尝试一次备用直连；收到 HTTP 错误（如 401）不会切换连接，所有付费 POST 均不会自动重发。生成音频的下载也使用语音服务的网络设置。请求日志显示实际连接方式、代理地址、备用尝试及具体网络错误。

**请求日志**：记录语音生成、文本处理、模型获取的请求/响应、状态、HTTP 码、耗时与错误，支持筛选、展开、导出和清空。

</details>

## 选择配音方式

| 入口 | 适用场景与操作 |
| --- | --- |
| **单句配音** | 试一句台词。插入情感标签，调整语速、音调和音量 |
| **全文配音** | 朗读文章。粘贴文本或导入 TXT、Markdown，可先用 AI 整理再审核 |
| **精细配音** | 逐段打磨对白。手动添加或用 AI 拆分，逐段选角色和音色，调整顺序或单独重做 |
| **模型配音** | 按人物要求编排。输入原文和配音构想，逐段审核生成的脚本，也可直接编辑 JSON |

使用 AI 整理、拆分或模型配音前，在 **设置 → 模型配置** 填入 OpenAI 兼容服务的 Base URL（含 `/v1`）和密钥，获取并选择模型，或直接输入模型 ID。编排时会向文本模型提供文稿、[配音指南](docs/qwen-audio-guide.md)和可用音色。

**导出与重做** · 在生成结果中下载单段、合并音频或 ZIP。ZIP 包含脚本、音频和可用的时间戳文件。在历史记录中按类型或正文查找作品，可恢复编辑、重做单段或重试未完成片段。

**任务限制** · 每次最多 200 段，每段最多 20,000 字。取消后将停止后续片段，已发出的请求仍可能计费。服务重启会中断未完成任务，可从历史记录手动重试。工作站不会自动重发付费生成请求。

<details>
<summary>支持的模型、音色与合成参数</summary>

支持 Qwen-Audio-TTS 3.1 和 3.0 的 Flash、Plus 四种模型。生成前会校验音色、地域和控制能力。[音色清单](shared/voices.json) 收录 1,365 条模型与音色组合，同一音色可对应多个模型。

可在界面调整以下合成参数。

`voice`、`text`、`format`、`sample_rate`、`bit_rate`（Opus）、`volume`、`rate`、`pitch`、`seed`、`language_hints`、`instruction`、`enable_ssml`、`word_timestamp_enabled`、`hot_fix`、`enable_markdown_filter`、`enable_aigc_tag`、`aigc_propagator`、`aigc_propagate_id`。

时间戳选项自动启用 SSE；普通任务使用非流式 HTTP。PCM 下载保留原始文件，试听自动补 WAV 容器。

[配音指南](docs/qwen-audio-guide.md) 收录情感标签、方言、SSML、发音、脚本格式与排错说明，也可在工作站的「使用指南」中查阅和下载。

</details>

## 本地数据

服务仅监听 `127.0.0.1`，并检查 Host 和 Origin。**请勿直接暴露到公网。** 已保存的密钥不会出现在请求日志和设置读取响应中，文稿与日志正文仍需妥善保管。

- `data/studio.sqlite`：历史记录、任务状态、脱敏请求日志和加密配置。
- `data/secret.key`：配置加密的本机密钥。备份或迁移时应与数据库一起保护；同机文件加密不能代替操作系统访问控制。
- `data/audio/<任务ID>/`：生成音频、PCM 试听副本、合并 WAV、时间戳 JSON。
- 浏览器 localStorage：四个编辑器的未生成草稿，无 API 密钥。不同端口的草稿互相独立。

## 开发与验证

React 前端通过 Node.js / Express 本地服务访问 SQLite。运行 `npm run dev` 后打开 [开发界面](http://127.0.0.1:5173)，API 端口为 3001。在原终端按 Ctrl+C 结束开发进程。

```powershell
npm run voices:download
npm test
npm run build
npm audit
```

测试使用隔离临时目录和本地模拟服务，不调用付费 API。样本校验需要完整的试听文件，合并测试需要 FFmpeg。

<details>
<summary>手动验收与音色库维护</summary>

构建后运行 `node scripts/mock-server.mjs`，打开 [模拟工作站](http://127.0.0.1:3002)。模拟服务使用端口 3003，数据写入 `artifacts/qa-data`。账号权限、额度与实际音质需通过真实服务确认。

系统音色来源快照位于 `docs/audio-details/system-voices-source.json`，下载核验报告位于同目录。更新 Excel 后执行 `python -m pip install openpyxl`、`npm run voices:import`、`npm run voices:download` 重新导入。导入不会修改 Excel。

基础试听和系统样本分别位于 `docs/audio-details/play-sample` 和 `docs/audio-details/system-samples`，不进入 Git。下载任务可在「音频试听」中查看进度。样本来自阿里云，仅用于音色评估，使用条件以供应商约定为准。

</details>
