// A browser nobody sees, for scripts that need a graphics chip or the fonts of
// the site. Set CHROME if yours is not in one of the usual places.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const USUAL = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function open(url = "about:blank") {
  const chrome = USUAL.find((f) => f && existsSync(f));
  if (!chrome) throw new Error("no Chrome found: say where it is in CHROME");
  const home = mkdtempSync(join(tmpdir(), "darkroom-"));
  const child = spawn(chrome, [
    "--headless=new", "--enable-gpu", "--ignore-gpu-blocklist", "--no-first-run", "--remote-debugging-port=0",
    `--user-data-dir=${home}`, ...(process.env.CHROME_FLAGS || "").split(" ").filter(Boolean), url,
  ], { stdio: "ignore" });

  // the port it has picked is the first line of a file it leaves in its folder
  const note = join(home, "DevToolsActivePort");
  let page = null;
  for (let i = 0; i < 80 && !page; i++) {
    await sleep(150);
    if (!existsSync(note)) continue;
    const port = readFileSync(note, "utf8").split("\n")[0];
    const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
    page = list.find((t) => t.type === "page");
  }
  if (!page) throw new Error("Chrome did not answer");

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const waiting = new Map();
  let id = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error) w.reject(new Error(m.error.message));
    else w.resolve(m.result);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  if (url !== "about:blank") while (!(await ev("location.href !== 'about:blank' && document.readyState === 'complete'").catch(() => false))) await sleep(100);
  const close = async () => {
    ws.close();
    const gone = new Promise((r) => child.once("exit", r));
    child.kill();
    await gone;
    rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  };
  return { ev, send, close };
}
