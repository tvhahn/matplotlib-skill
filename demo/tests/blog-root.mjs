// The root-relative files the page's head names from the blog (favicons, feed, LLM files;
// demo/tests/static_checks.py BLOG_ROOT holds the same list). On tvhahn.com they are the
// blog's own; the local preview serves only /matplotlib-demo/, so a browser that fetches
// one (a favicon) logs a failed load there. G5 tolerates exactly these, nothing else.
export const BLOG_ROOT = ["/favicon.svg", "/favicon-32.png", "/favicon-16.png",
  "/apple-touch-icon.png", "/rss.xml", "/llms.txt", "/llms-full.txt"];
const onBlogRoot = (u) => { try { return BLOG_ROOT.includes(new URL(u).pathname); } catch { return false; } };
// A console message that is a failed load of one of them (the browser names the URL as
// the message's location, or in its text).
export function blogRoot(m) {
  const loc = (m.location && m.location()) || {};
  const urls = [loc.url || "", ...(m.text().match(/https?:\/\/\S+/g) || [])];
  return /Failed to load|404|not found/i.test(m.text()) && urls.some(onBlogRoot);
}
