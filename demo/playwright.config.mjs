// G5 browser gate: browser.spec (the page), share.spec (links, keep, intent, loader, the
// service worker), security.spec (a link's code waits for Run, the worker's lockdown, the
// service worker's hash checks), review.spec (the v3 review's other findings), second.spec and phone.spec (the second review's), sweep.spec (the pre-publish sweep's), owndata.spec (your own CSV) and plates.spec (plate presets, scrubbing
// plates, the proof control), one worker, one server. Serves demo/dist
// exactly as Marlin does (python3 -m http.server) on DEMO_PORT; share.spec also starts a
// second server of its own on DEMO_PORT + 1 for one test.
//   DEMO_PORT=8821 npx playwright test        # Marlin, or any machine with direct internet
//   DEMO_OUT=<dir> ...                         # serve and read another build
//   DEMO_PROXY_SHIM=1 npx playwright test     # the build VM (authenticated, TLS-intercepting egress proxy)
// BASE_URL overrides the server (e.g. http://127.0.0.1:8772 on Marlin, already serving).
import { defineConfig } from "@playwright/test";

const SHIM = !!process.env.DEMO_PROXY_SHIM;
const PORT = Number(process.env.DEMO_PORT || 8772);
export default defineConfig({
  testDir: "tests",
  testMatch: /(^|\/)(browser|share|owndata|plates|security|review|second|phone|sweep)\.spec\.mjs/,
  timeout: 240000,
  workers: 1,
  reporter: [["list"], ["json", { outputFile: ".cache/g5.json" }]],
  globalSetup: SHIM ? "./tests/shim-setup.mjs" : undefined,
  use: {
    baseURL: process.env.BASE_URL || `http://127.0.0.1:${PORT}`,
    proxy: SHIM ? { server: "http://127.0.0.1:18088", bypass: "127.0.0.1,localhost" } : undefined,
    ignoreHTTPSErrors: SHIM,
  },
  webServer: process.env.BASE_URL ? undefined : {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1 --directory ${process.env.DEMO_OUT || "dist"}`,
    url: `http://127.0.0.1:${PORT}/matplotlib-demo/`,
    reuseExistingServer: false,
  },
});
