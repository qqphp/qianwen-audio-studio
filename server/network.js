import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Agent, ProxyAgent, fetch } from "undici";
const exec = promisify(execFile);
export const networkDefaults = { mode: "system", proxyUrl: "" };
export function validateNetwork(raw = networkDefaults) {
  if (
    !raw ||
    typeof raw !== "object" ||
    !["system", "direct", "proxy"].includes(raw.mode)
  )
    throw Error("无效的网络连接模式");
  const proxyUrl = typeof raw.proxyUrl === "string" ? raw.proxyUrl.trim() : "";
  if (proxyUrl) {
    let u;
    try {
      u = new URL(proxyUrl);
    } catch {
      throw Error("请输入有效的代理地址，例如 http://127.0.0.1:7890");
    }
    if (
      !["http:", "https:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      u.pathname !== "/"
    )
      throw Error("代理地址仅支持不含账号密码的 HTTP(S) 地址");
  }
  if (raw.mode === "proxy" && !proxyUrl)
    throw Error("指定代理模式需要填写代理地址");
  return { mode: raw.mode, proxyUrl };
}
export async function readSystemProxy() {
  if (process.platform !== "win32")
    return {
      enabled: !!(process.env.HTTPS_PROXY || process.env.HTTP_PROXY),
      server: process.env.HTTPS_PROXY || process.env.HTTP_PROXY || "",
      bypass: process.env.NO_PROXY || "",
    };
  const { stdout } = await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "$p=Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'; @{ enabled=($p.ProxyEnable -eq 1); server=$p.ProxyServer; bypass=$p.ProxyOverride; pac=$p.AutoConfigURL } | ConvertTo-Json -Compress",
    ],
    { windowsHide: true, timeout: 5000 },
  );
  return JSON.parse(stdout.trim());
}
function bypasses(host, rules = "") {
  return String(rules || "")
    .split(/[;,]/)
    .map((r) => r.trim())
    .filter(Boolean)
    .some((rule) => {
      if (rule === "<local>") return !host.includes(".");
      if (rule === "*") return true;
      const pattern = rule
        .replace(/^\./, "*.")
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      return new RegExp("^" + pattern + "$", "i").test(host);
    });
}
export async function resolveRoute(url, raw, reader = readSystemProxy) {
  const setting = validateNetwork(raw || networkDefaults),
    target = new URL(url);
  if (setting.mode === "direct") return { mode: "direct", route: "direct" };
  if (setting.mode === "proxy")
    return { mode: "proxy", route: "proxy", proxyUrl: setting.proxyUrl };
  // Local API calls and private development servers must never leave this machine.
  if (["localhost", "127.0.0.1", "[::1]"].includes(target.hostname))
    return { mode: "system", route: "direct" };
  const system = await reader();
  if (!system.enabled) {
    if (system.pac)
      throw Error(
        "检测到系统 PAC 自动代理，目前请使用“指定代理”填写 HTTP 代理端口",
      );
    return { mode: "system", route: "direct" };
  }
  if (bypasses(target.hostname, system.bypass))
    return { mode: "system", route: "direct" };
  const entries = String(system.server || "").split(";");
  let address =
    entries
      .find((e) => e.startsWith(target.protocol.slice(0, -1) + "="))
      ?.split("=")
      .slice(1)
      .join("=") || entries.find((e) => !e.includes("="));
  if (!address) return { mode: "system", route: "direct" };
  if (!address.includes("://")) address = "http://" + address;
  validateNetwork({ mode: "proxy", proxyUrl: address });
  return { mode: "system", route: "proxy", proxyUrl: address };
}
export function networkError(error, route) {
  const codes = [];
  function visit(e) {
    if (!e) return;
    if (e.code) codes.push(e.code);
    visit(e.cause);
    for (const item of e.errors || []) visit(item);
  }
  visit(error);
  let description;
  if (error.name === "AbortError") description = "请求已取消";
  else if (
    error.name === "TimeoutError" ||
    codes.some((c) => /TIMEOUT|TIMEDOUT/.test(c))
  )
    description = "连接或读取超时，请检查网络与代理是否可用";
  else if (codes.includes("ECONNREFUSED"))
    description =
      route?.route === "proxy"
        ? "无法连接代理，请确认代理软件已启动、端口正确"
        : "目标服务拒绝连接，请检查地址和端口";
  else if (codes.some((c) => /ENOTFOUND|EAI_AGAIN/.test(c)))
    description = "域名解析失败，请检查 DNS 或代理";
  else if (codes.some((c) => /CERT|TLS|SSL/.test(c)))
    description = "TLS 证书或安全连接验证失败，请检查证书和代理设置";
  else
    description =
      error.message === "fetch failed"
        ? "网络连接失败，请检查代理与目标地址"
        : error.message;
  const label = route
    ? route.route === "proxy"
      ? `代理 ${route.proxyUrl}`
      : "直连"
    : "网络配置";
  const result = new Error(
    `${description}（${label}${codes.length ? "；" + [...new Set(codes)].join(", ") : ""}）`,
  );
  result.code = codes[0] || error.name;
  result.network = route;
  return result;
}
export async function openNetwork(
  url,
  init = {},
  config,
  {
    allowFallback = false,
    reader = readSystemProxy,
    connectTimeout = 8000,
  } = {},
) {
  let route;
  try {
    route = await resolveRoute(url, config, reader);
  } catch (e) {
    throw networkError(e);
  }
  const attempts = [];
  const open = async (r) => {
    const agent =
      r.route === "proxy"
        ? new ProxyAgent({
            uri: r.proxyUrl,
            connect: { timeout: connectTimeout },
            requestTls: { timeout: connectTimeout },
            proxyTls: { timeout: connectTimeout },
          })
        : new Agent({ connect: { timeout: connectTimeout } });
    try {
      const response = await fetch(url, { ...init, dispatcher: agent });
      attempts.push({ ...r, status: response.status });
      return {
        response,
        network: { ...r, attempts },
        close: () => agent.destroy(),
      };
    } catch (e) {
      await agent.destroy();
      const error = networkError(e, r);
      attempts.push({ ...r, error: error.message, code: error.code });
      error.network = { ...r, attempts: [...attempts] };
      throw error;
    }
  };
  try {
    return await open(route);
  } catch (e) {
    // Only a read-only GET can change route. POST generation is never replayed.
    if (
      !allowFallback ||
      (init.method || "GET") !== "GET" ||
      init.body ||
      route.mode !== "system" ||
      route.route !== "proxy" ||
      init.signal?.aborted ||
      ![
        "ECONNREFUSED",
        "ECONNRESET",
        "ENOTFOUND",
        "EAI_AGAIN",
        "UND_ERR_CONNECT_TIMEOUT",
        "UND_ERR_SOCKET",
      ].includes(e.code)
    )
      throw e;
    try {
      return await open({ mode: "system", route: "direct", fallback: true });
    } catch (error) {
      error.message = "代理连接失败，备用直连也未成功：" + error.message;
      throw error;
    }
  }
}
