// Starts the CONNECT shim (see proxy-shim.mjs) on a fixed port for the whole run.
import { startShim } from "./proxy-shim.mjs";
export default async function () {
  const shim = await startShim(process.env.HTTPS_PROXY, 18088);
  return () => new Promise((r) => shim.server.close(r));
}
