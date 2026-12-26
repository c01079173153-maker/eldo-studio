/**
 * ELDO Open-Source Local Control Plane SDK (Zero dependencies · Node 20+).
 *
 * Lets any external AI agent, orchestrator, or CONNECT AI HQ discover a running
 * ELDO desktop browser daemon on 127.0.0.1, inspect live agent spaces, manage
 * routines/approvals, and subscribe to real-time SSE events.
 *
 * Download ELDO Browser: https://eldobrowser.com
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/** Resolve the ELDO local runtime directory (respects ELDO_HOME / CAB_HOME). */
export function resolveEldoHome(home) {
  return home || process.env.ELDO_HOME || process.env.CAB_HOME || join(homedir(), ".connect-ai", "browser");
}

/**
 * The `cab` command of every ELDO installed on this computer, newest version first: [{ cab, version }].
 * At the same version the copy ELDO keeps for AI tools comes before the app folder. ELDO_CAB_BIN names one file and nothing else is looked at.
 */
export function findInstalledCabs({ env = process.env, home = homedir() } = {}) {
  if (env.ELDO_CAB_BIN) return existsSync(env.ELDO_CAB_BIN) ? [{ cab: env.ELDO_CAB_BIN, version: "" }] : [];
  const copies = join(env.CONNECT_AI_HOME || join(home, ".connect-ai"), "connect-ai-browser");
  let versions = [];
  const linux = [join(home, ".local", "opt", "eldo")];
  try { versions = readdirSync(copies).filter((d) => /^\d+\.\d+\.\d+$/.test(d)); } catch {}
  // The `eldo` command of the Linux installer names the folder it was given with --prefix.
  try { linux.unshift(readFileSync(join(home, ".local", "bin", "eldo"), "utf8").match(/^PREFIX="(.+)"$/m)?.[1] || linux[0]); } catch {}
  const nums = (v) => v.split(".").map(Number);
  return [
    ...["current", ...versions].map((v) => join(copies, v)),
    "/Applications/ELDO.app/Contents/Resources/app",
    join(home, "Applications", "ELDO.app", "Contents", "Resources", "app"),
    ...(env.LOCALAPPDATA ? [join(env.LOCALAPPDATA, "ELDO", "app")] : []),
    ...[...new Set(linux)].map((dir) => join(dir, "app")),
    "/opt/eldo/app",
  ]
    .map((dir) => ({ cab: join(dir, "bin", "cab.mjs"), version: String(readJsonSafe(join(dir, "package.json"), {})?.version || "0.0.0") }))
    .filter((c) => existsSync(c.cab))
    .sort((a, b) => { const [x, y] = [nums(a.version), nums(b.version)]; return y[0] - x[0] || y[1] - x[1] || y[2] - x[2] || 0; });
}

/**
 * The Node ELDO downloaded for itself, or "" when it runs on the computer's own: in ELDO's folder (macOS, Windows) or beside the app (Linux).
 * ELDO writes the Node it is run with into the AI tools, and an app opened from the Dock finds only this one, by its full path.
 */
export function findEldoNode({ env = process.env, home = homedir() } = {}) {
  const runs = (node) => spawnSync(node, ["-p", "parseInt(process.versions.node) >= 20"], { encoding: "utf8", windowsHide: true }).stdout?.trim() === "true";
  return [env.CAB_HOME || join(home, ".connect-ai", "browser"), ...findInstalledCabs({ env, home }).map((c) => join(c.cab, "..", "..", ".."))]
    .map((dir) => join(dir, "node", process.platform === "win32" ? "node.exe" : join("bin", "node")))
    .find((node) => existsSync(node) && runs(node)) || "";
}

/** Auto-discover a running local ELDO daemon without starting anything. */
export function discoverEldo({ home } = {}) {
  const dir = resolveEldoHome(home);
  const run = readJsonSafe(join(dir, "run.json"), null);
  if (!run || !isAlive(run.daemonPid)) {
    return { running: false, home: dir, downloadUrl: "https://eldobrowser.com" };
  }
  const token = (() => {
    try {
      return readFileSync(join(dir, "token"), "utf8").trim();
    } catch {
      return "";
    }
  })();
  return {
    running: true,
    home: dir,
    port: run.proxyPort,
    mode: run.mode,
    headless: Boolean(run.headless),
    daemonPid: run.daemonPid,
    chromePid: run.chromePid,
    startedAt: run.startedAt,
    baseUrl: `http://127.0.0.1:${run.proxyPort}`,
    hasToken: Boolean(token),
  };
}

/** Create a lightweight HTTP + SSE client bound to the local ELDO daemon. */
export function createEldoClient({ home, timeout = 8000 } = {}) {
  const dir = resolveEldoHome(home);

  function conn() {
    const run = readJsonSafe(join(dir, "run.json"), null);
    if (!run || !isAlive(run.daemonPid)) {
      const err = new Error("ELDO_NOT_RUNNING: Start ELDO Browser first (https://eldobrowser.com)");
      err.code = "ELDO_NOT_RUNNING";
      throw err;
    }
    const token = readFileSync(join(dir, "token"), "utf8").trim();
    return { baseUrl: `http://127.0.0.1:${run.proxyPort}`, token, run };
  }

  async function req(method, path, body) {
    const { baseUrl, token } = conn();
    const headers = { "x-cab-token": token, accept: "application/json" };
    const init = { method, headers, signal: AbortSignal.timeout(timeout) };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${path}`, init);
    const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
    if (!res.ok) {
      const err = new Error(data.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /** Subscribe to real-time SSE events (snapshot, spaces, routines, approvals, bridge). */
  async function subscribe(onEvent, { signal } = {}) {
    const { baseUrl, token } = conn();
    const res = await fetch(`${baseUrl}/api/events`, {
      headers: { "x-cab-token": token, accept: "text/event-stream" },
      signal,
    });
    if (!res.ok || !res.body) throw new Error(`ELDO_SSE: HTTP ${res.status}`);
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    const loop = (async () => {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let idx;
          while ((idx = buf.indexOf("\n\n")) >= 0) {
            const raw = buf.slice(0, idx);
            buf = buf.slice(idx + 2);
            if (!raw.trim() || raw.startsWith(":")) continue;
            let event = "message";
            const dataLines = [];
            for (const line of raw.split("\n")) {
              if (line.startsWith("event:")) event = line.slice(6).trim();
              else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
            }
            if (!dataLines.length) continue;
            let data = dataLines.join("\n");
            try { data = JSON.parse(data); } catch {}
            onEvent({ event, data });
          }
        }
      } catch (e) {
        if (e?.name !== "AbortError") throw e;
      }
    })();
    return { close: () => reader.cancel().catch(() => {}), done: loop };
  }

  return {
    discover: () => discoverEldo({ home: dir }),
    health: () => req("GET", "/api/health"),
    crew: () => req("GET", "/api/crew"),
    spaces: () => req("GET", "/api/spaces"),
    frontSpace: (id) => req("POST", `/api/spaces/${Number(id)}/front`),
    forgetSpace: (id) => req("POST", `/api/spaces/${Number(id)}/forget`),
    routines: () => req("GET", "/api/routines"),
    createRoutine: (spec) => req("POST", "/api/routines", spec),
    runRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/run`),
    pauseRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/pause`),
    resumeRoutine: (id) => req("POST", `/api/routines/${encodeURIComponent(id)}/resume`),
    deleteRoutine: (id) => req("DELETE", `/api/routines/${encodeURIComponent(id)}`),
    approvals: () => req("GET", "/api/approvals"),
    answerApproval: (id, ok) => req("POST", `/api/approvals/${encodeURIComponent(id)}`, { ok: Boolean(ok) }),
    audit: (limit = 30) => req("GET", `/api/audit?limit=${Number(limit) || 30}`),
    subscribe,
  };
}
