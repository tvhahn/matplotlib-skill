// Cross-engine pass (not a gate): tests/crossbrowser.spec.mjs in Firefox and WebKit,
// with Chromium at the same sizes as the control (a check that also fails in Chromium is
// a test fault, not an engine one). Serve demo/dist first, then:
//   python3 -m http.server 8892 --bind 127.0.0.1 --directory dist &
//   BASE_URL=http://127.0.0.1:8892 npx playwright test -c playwright.cross.config.mjs
//   CROSS_OUT=<dir>   screenshots and facts (default .cache/cross)
//   --project=webkit-iphone   one engine and size
import { defineConfig, devices } from "@playwright/test";

const DESKTOP = { viewport: { width: 1440, height: 900 } };
// Firefox has no isMobile: a 390x844 touch screen with an Android Firefox user agent.
const FIREFOX_PHONE = {
  viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 3,
  userAgent: "Mozilla/5.0 (Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0",
};
const PIXEL = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 };
export default defineConfig({
  testDir: "tests",
  testMatch: /crossbrowser\.spec\.mjs/,
  timeout: 300000,
  workers: Number(process.env.CROSS_WORKERS || 4),
  fullyParallel: true,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: `${process.env.CROSS_OUT || ".cache/cross"}/results.json` }]],
  outputDir: `${process.env.CROSS_OUT || ".cache/cross"}/test-results`,
  use: { baseURL: process.env.BASE_URL || "http://127.0.0.1:8892", acceptDownloads: true, actionTimeout: 20000 },
  projects: [
    { name: "chromium-desktop", use: { browserName: "chromium", ...DESKTOP } },
    { name: "chromium-phone", use: { browserName: "chromium", ...PIXEL } },
    { name: "firefox-desktop", use: { browserName: "firefox", ...DESKTOP } },
    { name: "firefox-phone", use: { browserName: "firefox", ...FIREFOX_PHONE } },
    { name: "webkit-desktop", use: { browserName: "webkit", ...DESKTOP } },
    { name: "webkit-iphone", use: { ...devices["iPhone 14"], browserName: "webkit" } },
  ],
});
