# 千问语音工作站

面向个人本机的 Qwen-Audio-TTS 配音工作台。React 前端、Node.js/Express 本地服务、SQLite 持久化。支持 3.1 / 3.0 的 flash / plus 四种模型。

## 启动

需要 Node.js **24 或更高版本**。多段合并需要可在 PATH 中执行的 FFmpeg；没有 FFmpeg 时仍可逐段生成和下载。

```powershell
npm install
npm run voices:download
npm run build
npm start
```

打开 [http://127.0.0.1:3001](http://127.0.0.1:3001)。开发模式执行 `npm run dev`，前端地址为 [http://127.0.0.1:5173](http://127.0.0.1:5173)，API 为 3001。

Windows 下也可以双击根目录的 **`start-service.cmd`** 启动服务并打开浏览器，双击 **`stop-service.cmd`** 停止。启动会检查 Node.js 版本、在缺少依赖时安装依赖，并重新构建前端；服务在后台运行，关闭浏览器或启动窗口不会停止服务。重复启动不会创建第二个服务。日志与进程记录保存在 `data/service-3001.*`，停止时验证项目路径及进程身份，不会按端口批量结束其他 Node.js 程序。

命令行也可使用 `powershell -ExecutionPolicy Bypass -File scripts/start-service.ps1` / `scripts/stop-service.ps1`。两者均支持 `-Port 3005` 指定端口（启动与停止须保持一致）；启动脚本额外支持 `-OpenBrowser`。脚本也能识别和停止通过 `npm start` 启动的当前项目服务；开发模式的 Vite 与 watch 进程请在原终端按 Ctrl+C 结束。

本机已提供的基础试听文件在 `docs/audio-details/play-sample`，下载的系统音色在 `docs/audio-details/system-samples`。音频体积较大，不进入 Git；`voices:download` 会补齐缺失的基础试听并下载 192 个系统样本，已有文件会跳过。首次下载基础音色包可能需要较长时间和数百 MB 存储空间。音色样本来自阿里云官方，仅用于音色评估，其使用条件以供应商约定为准。

## 首次配置

「设置 → 网络配置」为语音服务和文本模型分别提供三种模式：**跟随系统代理**（默认，每次请求读取 Windows 当前的静态代理开关/地址和绕过列表）、**直接连接**、**指定代理**（HTTP/HTTPS 地址，例如 `http://127.0.0.1:7890`）。旧配置自动使用默认模式，原有密钥保留。修改后保存立即生效，无需重启。

系统代理关闭时会直连；如果接口无法直连，仍需启动代理。PAC 自动脚本、SOCKS 和代理账号密码目前不支持，请使用代理软件提供的 HTTP 端口。非 Windows 主机的跟随系统模式读取 `HTTPS_PROXY` / `HTTP_PROXY` / `NO_PROXY` 环境变量。本地回环地址在系统模式下直连。

连接测试使用当前表单和已保存的密钥，不保存修改：文本模型测试 GET `/models`；语音测试 GET 合成地址，不发送生成正文。语音接口返回 400/405/415/422 时仅说明网络可达，不代表已验证合成权限或音质。获取模型与连接测试只有在系统代理发生连接故障时才尝试一次备用直连；收到 HTTP 错误（如 401）不会切换连接，所有付费 POST 均不会自动重发。生成音频的下载也使用语音服务的网络设置。请求日志显示实际连接方式、代理地址、备用尝试及具体网络错误。

1. 打开「设置 → 语音配置」，填写请求地址、业务空间 ID、地域与对应的 API Key。默认地址支持 `{WorkspaceId}`、`{Region}` 自动替换，也接受完整网关地址。
2. 如需 AI 整理、拆分或模型配音，在「模型配置」填写 OpenAI 兼容服务 Base URL（含 `/v1`）与密钥，点击「获取模型」后选择模型，也可直接输入模型 ID。
3. 在「音频试听」按模型查看系统/基础音色，先试听，再开始创作。音色筛选会保留模型归属，生成时会校验地域与控制能力。

## 创作流程

- **全文配音**：输入或导入 TXT/Markdown 文稿；可启用 AI 文稿处理，先整理、审核，再生成。
- **单句配音**：单行正文，支持快速插入情感标签与全部声音参数。
- **精细配音**：AI 拆分或手动添加片段；逐段设置角色、正文、音色、模型、格式、采样率、速度、音调、音量、语种、指令与高级参数；支持排序和单段生成。
- **模型配音**：提供原文及人物/效果要求，模型读取完整配音指南和本次可用音色，生成固定格式脚本；可逐段编辑或修改 JSON，确认审核后合成。
- **生成结果**：查看进度、取消任务，试听或下载每段及合并音频；失败可重试未完成片段，也可单段重做；ZIP 包含脚本、音频和可用的时间戳文件。
- **历史记录**：按四种创作类型筛选，搜索正文，恢复编辑、下载、重试或删除作品。
- **请求日志**：记录语音生成、文本处理、模型获取的请求/响应、状态、HTTP 码、耗时与错误，支持筛选、展开、导出和清空。

所有 input 合成参数均有控件：`voice`、`text`、`format`、`sample_rate`、`bit_rate`（Opus）、`volume`、`rate`、`pitch`、`seed`、`language_hints`、`instruction`、`enable_ssml`、`word_timestamp_enabled`、`hot_fix`、`enable_markdown_filter`、`enable_aigc_tag`、`aigc_propagator`、`aigc_propagate_id`。时间戳选项自动启用 SSE；普通任务使用非流式 HTTP。PCM 下载保留原始文件，试听自动补 WAV 容器。

## 配音资料和脚本

完整说明见 [docs/qwen-audio-guide.md](docs/qwen-audio-guide.md)，工作站「使用指南」也可查阅和下载。资料包括模型音色匹配、地域、语言和发音、Markdown、指令、方言、全部情感/副语言标签、SSML、LaTeX、SSE、复刻/设计音色、脚本格式和排错。模型每次编排会读取此文档，而非依赖其记忆。

`shared/voices.json` 包含 1,365 条模型/音色记录：3.0 基础音色各 597 条，3.0 plus 系统 2 条，3.0 flash 系统 12 条，3.1 plus 系统 4 条，3.1 flash 系统 153 条。系统音色来源快照位于 `docs/audio-details/system-voices-source.json`，下载核验报告位于同目录。更新 Excel 后执行 `python -m pip install openpyxl`、`npm run voices:import`、`npm run voices:download` 重新导入。导入不会修改 Excel。

## 本地数据

- `data/studio.sqlite`：历史记录、任务状态、脱敏请求日志和加密配置。
- `data/secret.key`：配置加密的本机密钥。备份或迁移时应与数据库一起保护；同机文件加密不能代替操作系统访问控制。
- `data/audio/<任务ID>/`：生成音频、PCM 试听副本、合并 WAV、时间戳 JSON。
- 浏览器 localStorage：四个编辑器的未生成草稿，无 API 密钥。不同端口的草稿互相独立。

服务仅监听 127.0.0.1，并检查 Host / Origin。不要直接将此个人工作站暴露到公网。应用不在请求日志或设置读取响应中返回保存的密钥，但文稿和日志正文仍属于本地内容。`data/`、`.env` 和音频资源目录已忽略，避免误提交到公开仓库。

服务重启会将未完成任务标为中断，可从历史记录重试。取消会阻止后续片段，请求已经发到供应商时可能已计费。应用不会自动重试付费生成请求。单次最多 200 段，每段 20000 字，为工作站的限制；大文稿可先按语义拆分。

## 验证

```powershell
npm test
npm run build
npm audit
```

测试使用隔离临时目录和本地模拟供应商，不会调用付费 API。覆盖参数/模型/地域校验、全部样本文件、加密配置、模型获取、AI 整理与脚本、四类生成、SSE、时间戳、持久化、合并、取消、失败重试、ZIP 导出和日志脱敏。音色文件验证前请先运行下载命令；合并测试需要 FFmpeg。

手工界面验收可运行 `node scripts/mock-server.mjs`，打开 3002 端口。该环境使用 `artifacts/qa-data` 和 3003 端口的模拟供应商，与正式 data 隔离。真实上游的账号权限、额度及最终合成效果，需配置你的密钥后实际试听确认。
