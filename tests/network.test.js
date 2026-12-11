import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import {
  resolveRoute,
  validateNetwork,
  openNetwork,
  networkError,
} from "../server/network.js";

test("system proxy is resolved afresh, per protocol, bypass and off; explicit modes are independent", async () => {
  let system = {
    enabled: true,
    server: "http=127.0.0.1:7890;https=127.0.0.1:7891",
    bypass: "*.internal;<local>",
  };
  const reader = async () => system;
  assert.equal(
    (await resolveRoute("https://example.com", { mode: "system" }, reader))
      .proxyUrl,
    "http://127.0.0.1:7891",
  );
  assert.equal(
    (await resolveRoute("http://a.internal", { mode: "system" }, reader)).route,
    "direct",
  );
  assert.equal(
    (await resolveRoute("http://127.0.0.1", { mode: "system" }, reader)).route,
    "direct",
  );
  system = { enabled: false };
  assert.equal(
    (await resolveRoute("https://example.com", { mode: "system" }, reader))
      .route,
    "direct",
  );
  assert.equal(
    (
      await resolveRoute(
        "https://example.com",
        { mode: "proxy", proxyUrl: "http://127.0.0.1:7890" },
        reader,
      )
    ).route,
    "proxy",
  );
  assert.equal(
    (
      await resolveRoute("https://example.com", { mode: "direct" }, () => {
        throw Error("must not read system");
      })
    ).route,
    "direct",
  );
  await assert.rejects(
    resolveRoute("https://example.com", { mode: "system" }, async () => ({
      enabled: false,
      pac: "http://pac.example",
    })),
    /PAC/,
  );
  for (const proxyUrl of [
    "socks5://127.0.0.1:7890",
    "http://user:secret@localhost:7890",
    "invalid",
  ])
    assert.throws(() => validateNetwork({ mode: "proxy", proxyUrl }));
  assert.match(
    networkError(
      { message: "fetch failed", cause: { code: "ECONNREFUSED" } },
      { route: "proxy", proxyUrl: "http://localhost:7890" },
    ).message,
    /无法连接代理/,
  );
  assert.match(
    networkError(
      { message: "fetch failed", cause: { code: "ENOTFOUND" } },
      { route: "direct" },
    ).message,
    /域名解析失败/,
  );
});

test("real HTTP CONNECT proxy, direct mode, safe GET fallback and no POST replay", async (t) => {
  let hits = 0,
    connects = 0;
  const sockets = new Set();
  const upstream = http.createServer((req, res) => {
    hits++;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "mock-model" }] }));
  });
  upstream.listen(0, "0.0.0.0");
  await once(upstream, "listening");
  const proxy = http.createServer();
  proxy.on("connect", (req, client, head) => {
    connects++;
    const target = net.connect(upstream.address().port, "127.0.0.1", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) target.write(head);
      client.pipe(target);
      target.pipe(client);
    });
    for (const s of [client, target]) {
      sockets.add(s);
      s.on("error", () => s.destroy());
      s.on("close", () => sockets.delete(s));
    }
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  t.after(async () => {
    for (const s of sockets) s.destroy();
    upstream.closeAllConnections();
    await Promise.all([
      new Promise((r) => proxy.close(r)),
      new Promise((r) => upstream.close(r)),
    ]);
  });
  const url = `http://127.0.0.2:${upstream.address().port}/models`,
    proxyUrl = `http://127.0.0.1:${proxy.address().port}`;
  for (const mode of ["proxy", "direct"]) {
    const connection = await openNetwork(url, {}, { mode, proxyUrl });
    assert.equal((await connection.response.json()).data[0].id, "mock-model");
    assert.equal(connection.network.route, mode);
    await connection.close();
  }
  assert.equal(connects, 1);
  assert.equal(hits, 2);
  const unused = net.createServer();
  unused.listen(0, "127.0.0.1");
  await once(unused, "listening");
  const dead = `http://127.0.0.1:${unused.address().port}`;
  await new Promise((r) => unused.close(r));
  const reader = async () => ({ enabled: true, server: dead });
  const fallback = await openNetwork(
    url,
    {},
    { mode: "system" },
    { reader, allowFallback: true },
  );
  assert.equal(fallback.network.route, "direct");
  assert.equal(fallback.network.attempts.length, 2);
  await fallback.response.json();
  await fallback.close();
  const before = hits;
  await assert.rejects(
    openNetwork(
      url,
      { method: "POST", body: "{}" },
      { mode: "system" },
      { reader, allowFallback: true },
    ),
    /无法连接代理/,
  );
  assert.equal(
    hits,
    before,
    "a paid POST must not be retried via direct connection",
  );
  await assert.rejects(
    openNetwork(
      url,
      {},
      { mode: "proxy", proxyUrl: dead },
      { allowFallback: true },
    ),
    /无法连接代理/,
  );
});
