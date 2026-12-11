// G5 browser gate. Serves demo/dist exactly as Marlin does (python3 -m http.server).
//   npx playwright test                       # Marlin, or any machine with direct internet
//   DEMO_PROXY_SHIM=1 npx playwright test     # the build VM (authenticated, TLS-intercepting egress proxy)
// BASE_URL overrides the server (e.g. http://127.0.0.1:8772 on Marlin, already serving).
import { defineConfig } from "@playwright/test";

const SHIM = !!process.env.DEMO_PROXY_SHIM;
const PORT = Number(process.env.DEMO_PORT || 8772);
export default defineConfig({
  testDir: "tests",
  testMatch: /browser\.spec\.mjs/,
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
