import { chromium } from "playwright";
import http from "node:http";
import net from "node:net";

// Launch Chromium. If the host only reaches the internet through an
// authenticated HTTPS_PROXY (common in CI sandboxes), start a tiny local relay
// that injects Proxy-Authorization, because Chromium does not send proxy
// credentials for WebSocket CONNECTs (Convex uses a WebSocket).
let relayPort;
async function startRelay(upstream) {
  if (relayPort) return relayPort;
  const auth = upstream.username
    ? "Basic " + Buffer.from(`${decodeURIComponent(upstream.username)}:${decodeURIComponent(upstream.password)}`).toString("base64")
    : null;
  const isLoopback = (h) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h);
  const server = http.createServer((req, res) => {
    // Playwright always proxies loopback (it appends <-loopback> to the
    // bypass list), so serve local URLs (vite preview) directly.
    let target;
    try { target = new URL(req.url); } catch { /* relative */ }
    if (target && isLoopback(target.hostname)) {
      const direct = http.request({
        host: target.hostname.replace(/^\[|\]$/g, ""), port: target.port || 80, method: req.method,
        path: target.pathname + target.search, headers: req.headers,
      }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
      direct.on("error", () => res.destroy());
      req.pipe(direct);
      return;
    }
    // Plain-HTTP proxying (rare: everything we hit is https)
    const up = http.request({
      host: upstream.hostname, port: upstream.port, method: req.method, path: req.url,
      headers: { ...req.headers, ...(auth ? { "proxy-authorization": auth } : {}) },
    }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
    up.on("error", () => res.destroy());
    req.pipe(up);
  });
  server.on("connect", (req, client, head) => {
    const [h, p] = req.url.split(":");
    if (isLoopback(h)) {
      const direct = net.connect(Number(p), h, () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        if (head?.length) direct.write(head);
        direct.pipe(client);
        client.pipe(direct);
      });
      direct.on("error", () => client.destroy());
      client.on("error", () => direct.destroy());
      return;
    }
    const up = net.connect(Number(upstream.port), upstream.hostname, () => {
      up.write(`CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\n${auth ? `Proxy-Authorization: ${auth}\r\n` : ""}\r\n`);
      if (head?.length) up.write(head);
      up.pipe(client);
      client.pipe(up);
    });
    up.on("error", () => client.destroy());
    client.on("error", () => up.destroy());
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  server.unref();
  relayPort = server.address().port;
  return relayPort;
}

export async function launch(bypassHost) {
  const raw = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY;
  if (!raw) return chromium.launch();
  const port = await startRelay(new URL(raw));
  return chromium.launch({
    proxy: {
      server: `http://127.0.0.1:${port}`,
      bypass: ["localhost", "127.0.0.1", bypassHost].filter(Boolean).join(","),
    },
  });
}
