// R2 probe: launch headless Chromium, load about:blank, fetch one CDN file via the proxy shim.
import { chromium } from "@playwright/test";
import { startShim } from "./proxy-shim.mjs";
const shim = await startShim();
const browser = await chromium.launch({ proxy: { server: shim.url, bypass: "127.0.0.1,localhost" } });
// The egress proxy re-signs TLS with a VM-local CA that Chromium (NSS) does not trust;
// the system store does. Test-environment only.
const page = await (await browser.newContext({ ignoreHTTPSErrors: true })).newPage();
await page.goto("about:blank");
const r = await page.goto("https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.js");
console.log(JSON.stringify({ chromium: browser.version(), about_blank: "ok", cdn_status: r.status() }));
await browser.close(); shim.server.close();
