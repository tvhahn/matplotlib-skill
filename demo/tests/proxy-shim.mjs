// Test-only helper. This VM reaches the internet only through an authenticated egress
// proxy, and headless Chromium fails its CONNECT auth handshake. The shim listens on
// 127.0.0.1, forwards each CONNECT to the upstream proxy with preemptive
// Proxy-Authorization, then pipes bytes. Not shipped; not needed on Marlin.
import http from "node:http";
import net from "node:net";

export function startShim(upstreamUrl = process.env.HTTPS_PROXY, port = 0) {
  const up = new URL(upstreamUrl);
  const auth = Buffer.from(`${decodeURIComponent(up.username)}:${decodeURIComponent(up.password)}`).toString("base64");
  const server = http.createServer((req, res) => { res.writeHead(405); res.end("CONNECT only"); });
  server.on("connect", (req, client, head) => {
    const s = net.connect(Number(up.port || 80), up.hostname, () => {
      s.write(`CONNECT ${req.url} HTTP/1.1\r\nHost: ${req.url}\r\nProxy-Authorization: Basic ${auth}\r\n\r\n`);
    });
    let buf = Buffer.alloc(0);
    const onData = (d) => {
      buf = Buffer.concat([buf, d]);
      const i = buf.indexOf("\r\n\r\n");
      if (i < 0) return;
      s.off("data", onData);
      const status = buf.subarray(0, i).toString().split("\r\n")[0];
      if (!/ 200 /.test(status)) { client.end(`HTTP/1.1 502 Bad Gateway\r\n\r\n`); s.destroy(); return; }
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      const rest = buf.subarray(i + 4);
      if (rest.length) client.write(rest);
      if (head && head.length) s.write(head);
      s.pipe(client); client.pipe(s);
    };
    s.on("data", onData);
    s.on("error", () => client.destroy());
    client.on("error", () => s.destroy());
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })));
}
