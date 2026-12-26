#!/usr/bin/env node
/**
 * ELDO CLI — One Human. A Full Company. On Autopilot.
 * Open-Source Hub for ELDO & 13 AI Employees · Zero external npm dependencies · Node.js 20+
 *
 * Usage:
 *   npx eldobrowser                          Connect ELDO to your AI tools, then show all 13 AI Employees
 *   npx eldobrowser setup [--json]           Only connect: runs the installed ELDO's own `cab setup --skills-only`
 *   npx eldobrowser list [--json]            List every employee & companion tool
 *   npx eldobrowser info <id> [--json]       Show verified prompts, repo & install cmd
 *   npx eldobrowser prompts [--ready]        Print ready-to-paste trigger prompts
 *   npx eldobrowser teams                    List curated Autonomous Company teams
 *   npx eldobrowser hire <ids|team>          Hire AI employees (--dry-run | --yes)
 *   npx eldobrowser doctor [--json]          Inspect ELDO browser, agents & skills
 *   npx eldobrowser download [--open]        Get macOS / Windows ELDO installers
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { discoverEldo, findEldoNode, findInstalledCabs } from "../sdk/eldo-client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const REG = JSON.parse(readFileSync(join(ROOT, "registry", "employees.json"), "utf8"));
const CLI_CMD = process.env.ELDO_CLI_CMD || "npx eldobrowser";

const useColor = !process.env.NO_COLOR && (Boolean(process.stdout.isTTY) || process.env.FORCE_COLOR === "1");
const rgb = (r, g, b) => (s) => (useColor ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[0m` : String(s));
const bgRgb = (r, g, b, fg = [11, 10, 9]) => (s) =>
  useColor ? `\x1b[48;2;${r};${g};${b}m\x1b[38;2;${fg[0]};${fg[1]};${fg[2]}m${s}\x1b[0m` : String(s);

const pearl = rgb(255, 247, 232);
const goldHi = rgb(244, 206, 134);
const gold = rgb(231, 183, 102);
const amber = rgb(214, 137, 42);
const bronze = rgb(168, 104, 28);
const rail = rgb(148, 108, 48);
const railDim = rgb(78, 66, 48);
const white = rgb(248, 245, 238);
const soft = rgb(176, 170, 160);
const dim = rgb(124, 118, 110);
const bold = (s) => (useColor ? `\x1b[1m${s}\x1b[0m` : String(s));
const ok = rgb(52, 211, 153);
const goldBadge = bgRgb(235, 188, 104, [11, 10, 9]);
const darkPill = bgRgb(38, 33, 25, [244, 206, 134]);
const okPill = bgRgb(18, 52, 40, [82, 230, 176]);

const ANSI_RE = /\x1b\[[0-9;]*m/g;
const stripAnsi = (s) => String(s).replace(ANSI_RE, "");

function charWidth(cp) {
  if (cp === 0) return 0;
  if (
    (cp >= 0x1100 && cp <= 0x115f) ||
    (cp >= 0x2e80 && cp <= 0xa4cf && cp !== 0x303f) ||
    (cp >= 0xac00 && cp <= 0xd7a3) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0xfe10 && cp <= 0xfe19) ||
    (cp >= 0xfe30 && cp <= 0xfe6f) ||
    (cp >= 0xff00 && cp <= 0xff60) ||
    (cp >= 0xffe0 && cp <= 0xffe6) ||
    (cp >= 0x20000 && cp <= 0x2fffd)
  ) return 2;
  return 1;
}

function visLen(str) {
  let w = 0;
  for (const ch of stripAnsi(str)) w += charWidth(ch.codePointAt(0));
  return w;
}

function padRight(str, width) {
  return str + " ".repeat(Math.max(0, width - visLen(str)));
}

function truncatePlain(str, maxWidth) {
  if (maxWidth <= 2) return "";
  if (visLen(str) <= maxWidth) return str;
  let w = 0;
  let out = "";
  for (const ch of str) {
    const cw = charWidth(ch.codePointAt(0));
    if (w + cw > maxWidth - 1) break;
    out += ch;
    w += cw;
  }
  return out.trimEnd() + "…";
}

function termWidth() {
  const cols = Number(process.stdout.columns || process.env.COLUMNS || 114);
  return Math.max(80, Math.min(cols - 4, 118));
}

function sectionHeader(title, { accent = false, tag = "" } = {}) {
  const W = termWidth();
  const r = accent ? rail : railDim;
  const left = `  ${r("━━")} ${accent ? gold("◆") : dim("◆")} ${bold(white(title))} `;
  const right = tag ? ` ${tag}` : "";
  const fillLen = Math.max(4, W - visLen(left) - visLen(right) + 2);
  return `${left}${r("─".repeat(fillLen))}${right}`;
}

function railLine(content, { accent = false } = {}) {
  return `  ${accent ? rail("┃") : railDim("│")}  ${content}`;
}

function progressBar(done, total, width = 14) {
  const filled = total > 0 ? Math.round((done / total) * width) : 0;
  return `${ok("█".repeat(filled))}${railDim("░".repeat(Math.max(0, width - filled)))}`;
}

const args = process.argv.slice(2);
const cmd = (args[0] && !args[0].startsWith("-")) ? args[0] : (args.includes("--list") ? "list" : args.includes("--version") || args.includes("-v") ? "version" : args.includes("--help") || args.includes("-h") ? "help" : "list");
const rest = (args[0] && !args[0].startsWith("-")) ? args.slice(1) : args;

const hasFlag = (name) => rest.includes(name) || args.includes(name);
const flagVal = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 && rest[i + 1] && !rest[i + 1].startsWith("-") ? rest[i + 1] : null;
};

function detectAgentDirs(env = process.env, home = homedir()) {
  const claude = env.CLAUDE_CONFIG_DIR || join(home, ".claude");
  const codex = env.CODEX_HOME || join(home, ".codex");
  return [
    { id: "claude", label: "Claude Code", detect: [claude], skills: join(claude, "skills") },
    { id: "antigravity", label: "Antigravity", detect: [join(home, ".gemini", "config"), join(home, ".gemini", "antigravity")], skills: join(home, ".gemini", "config", "skills") },
    { id: "codex", label: "Codex", detect: [codex], skills: join(codex, "skills") },
    { id: "cursor", label: "Cursor", detect: [join(home, ".cursor")], skills: join(home, ".cursor", "skills") },
    { id: "agents", label: "Shared .agents", detect: [join(home, ".agents")], skills: join(home, ".agents", "skills") },
  ].filter((a) => a.detect.some((d) => existsSync(d)));
}

/** What each AI tool really holds, read from its own files: the ELDO guide (skill) and the eldo tools (MCP). */
function eldoLinks(dirs, env = process.env, home = homedir()) {
  const read = (file) => { try { return readFileSync(file, "utf8"); } catch { return ""; } };
  const jsonServer = (file) => { try { return Boolean(JSON.parse(read(file)).mcpServers?.eldo); } catch { return false; } };
  const configs = {
    claude: join(env.CLAUDE_CONFIG_DIR || home, ".claude.json"),
    cursor: join(home, ".cursor", "mcp.json"),
    antigravity: join(home, ".gemini", "antigravity", "mcp_config.json"),
    codex: join(env.CODEX_HOME || join(home, ".codex"), "config.toml"),
  };
  return dirs.map((d) => {
    const config = configs[d.id] || "";
    return {
      label: d.label,
      config,
      guide: /cab\.mjs/.test(read(join(d.skills, "connect-ai-browser", "SKILL.md"))),
      tools: !config || (d.id === "codex" ? /^\[mcp_servers\.eldo\]/m.test(read(config)) : jsonServer(config)),
    };
  });
}

function connectedAgents(dirs) {
  return findInstalledCabs().length ? eldoLinks(dirs).filter((l) => l.guide && l.tools).map((l) => l.label) : [];
}

function installedInAgents(empOrName, dirs) {
  const names = typeof empOrName === "string"
    ? [empOrName]
    : [...new Set([empOrName.skillName, ...(empOrName.skillAliases || [])].filter(Boolean))];
  return dirs
    .filter((d) => names.some((n) => existsSync(join(d.skills, n, "SKILL.md"))))
    .map((d) => d.label);
}

function isSkillInstalled(empOrName, dirs) {
  return installedInAgents(empOrName, dirs).length > 0;
}

function heroBanner({ browser = null, dirs = null, installedCount = null } = {}) {
  const W = termWidth();
  // Clean 5-line geometric solid-block ELDO wordmark (34 cols wide, liquid champagne gold gradient)
  const wordmark = [
    pearl("██████  ██      ██████   ██████ "),
    goldHi("██      ██      ██   ██ ██    ██"),
    gold("█████   ██      ██   ██ ██    ██"),
    amber("██      ██      ██   ██ ██    ██"),
    bronze("██████  ███████ ██████   ██████ "),
  ];

  const bStatus = browser
    ? browser.running
      ? `${okPill(bold(" ● RUNNING "))}  ${soft(`127.0.0.1:${browser.port}`)} ${dim(`· ${browser.mode} mode`)}`
      : findInstalledCabs().length
        ? `${darkPill(" ◐ INSTALLED ")}  ${dim("stopped — open ELDO")}`
        : `${darkPill(" ○ GET ELDO ")}  ${goldHi("https://eldobrowser.com")}`
    : `${gold("◆")} ${soft("On-Device Sessions · Isolated Gold Spaces · You Hold the Keys")}`;

  const crewStatus = installedCount !== null
    ? `${progressBar(installedCount, REG.employees.length, 14)}  ${bold(ok(`${installedCount}`))} ${dim(`/ ${REG.employees.length} ready`)}`
    : `${soft("13 Open-Source AI Employees")} ${dim("· Zero deps · MIT")}`;

  const meta = [
    `${goldBadge(bold(" ELDO "))} ${darkPill(` v${PKG.version} `)}  ${bold(goldHi("ONE HUMAN. A FULL COMPANY. ON AUTOPILOT."))}`,
    `${white("사람은 단 한 명. 회사는 24시간 완전 자동화")} ${dim("· CONNECT AI LAB")}`,
    `${gold("↗")} ${pearl("https://eldobrowser.com")}   ${dim("13 AI Employees · On-Device · You Hold the Keys")}`,
    `${dim("Browser")}  ${bStatus}`,
    `${dim("Crew   ")}  ${crewStatus}`,
  ];

  console.log("");
  console.log(`  ${rail("━".repeat(W))}`);
  console.log("");
  if (W >= 94) {
    for (let i = 0; i < wordmark.length; i++) {
      console.log(`  ${rail("┃")}  ${wordmark[i]}    ${meta[i]}`);
    }
  } else {
    for (const line of wordmark) console.log(`  ${rail("┃")}  ${line}`);
    console.log(`  ${rail("┃")}`);
    for (const line of meta) console.log(`  ${rail("┃")}  ${line}`);
  }
  if (dirs && dirs.length) {
    console.log(`  ${rail("┃")}`);
    const linked = connectedAgents(dirs);
    const agentsStr = (linked.length ? linked : dirs.map((d) => d.label)).map((l) => pearl(l)).join(dim(" · "));
    console.log(`  ${rail("┃")}  ${gold("◆")} ${dim(linked.length ? "Connected AI Agents" : "AI tools found, ELDO not connected yet")}  ${agentsStr}`);
  }
  console.log("");
  console.log(`  ${rail("━".repeat(W))}`);
  console.log("");
}

function header() {
  heroBanner();
}

function cmdList() {
  const dirs = detectAgentDirs();
  const browser = discoverEldo();
  const installed = new Set(REG.employees.filter((e) => isSkillInstalled(e, dirs)).map((e) => e.id));

  if (hasFlag("--json")) {
    console.log(JSON.stringify({
      version: PKG.version,
      website: REG.website,
      browser,
      agentsDetected: dirs.map((d) => d.label),
      agentsConnected: connectedAgents(dirs),
      installedEmployees: [...installed],
      teams: REG.teams,
      employees: REG.employees.map((e) => ({ ...e, installedIn: installedInAgents(e, dirs), ready: installed.has(e.id) })),
      companions: REG.companions,
    }, null, 2));
    return;
  }

  heroBanner({ browser, dirs, installedCount: installed.size });

  const W = termWidth();
  const groups = [
    ["browser-native", "BROWSER-POWERED AI EMPLOYEES (6)", darkPill(" Works with ELDO "), true],
    ["studio", "CREATIVE, MEDIA & GLOBAL STUDIO EMPLOYEES (7)", dim("MIT Open Source"), false],
  ];

  for (const [cat, title, tag, isAccent] of groups) {
    console.log(sectionHeader(title, { accent: isAccent, tag }));
    for (const e of REG.employees.filter((x) => x.category === cat)) {
      const isReady = installed.has(e.id);
      const mark = isReady ? ok("✓") : railDim("·");
      const idCol = padRight(isReady ? bold(goldHi(e.id)) : amber(e.id), 14);
      const nameCol = padRight(isReady ? bold(white(e.name)) : white(e.name), 26);
      const verCol = padRight(dim(`v${e.version}`), 7);
      const descW = Math.max(18, W - 56);
      const desc = soft(truncatePlain(e.summary, descW));
      console.log(railLine(`${mark} ${idCol} ${nameCol} ${verCol} ${desc}`, { accent: isAccent }));
    }
    console.log("");
  }

  console.log(sectionHeader("COMPANION OPEN-SOURCE TOOLS (2)"));
  for (const c of REG.companions) {
    const idCol = padRight(amber(c.id), 14);
    const nameCol = padRight(white(c.name), 34);
    console.log(railLine(`${railDim("·")} ${idCol} ${nameCol} ${gold(c.url)}`));
  }
  console.log("");

  const quick = [
    [`${CLI_CMD} hire --team solo-founder --dry-run`, "Preview solo-founder team install"],
    [`${CLI_CMD} info marketer`, "Inspect repo, status & verified prompts"],
    [`${CLI_CMD} prompts --ready`, "Copy-paste prompts for installed crew"],
    [`${CLI_CMD} download`, "Direct macOS (Notarized) & Windows links"],
  ];
  const cmdW = Math.max(...quick.map(([c]) => c.length)) + 2;
  console.log(sectionHeader("QUICK COMMANDS", { accent: true, tag: okPill(" ready ") }));
  for (const [c, desc] of quick) {
    const descW = Math.max(16, W - cmdW - 8);
    console.log(railLine(`${gold("❯")} ${padRight(bold(goldHi(c)), cmdW)} ${dim(truncatePlain(desc, descW))}`, { accent: true }));
  }
  console.log("");
}

/** The public guide with the `cab` of this computer written in. An app folder or `current` keeps its place over ELDO updates; a numbered copy does not. */
function guideText() {
  const cabs = findInstalledCabs().map((c) => c.cab);
  const cab = cabs.find((c) => !/connect-ai-browser[\\/]\d/.test(c)) || cabs[0];
  const node = findEldoNode();
  const line = cab
    ? `On this computer \`cab\` is \`${node ? `"${node}"` : "node"} "${cab}"\`.${node && process.platform === "win32" ? " In PowerShell start the line with `& `." : ""} If that file is gone, run \`${CLI_CMD} setup\` and read the \`connect-ai-browser\` guide it installs.`
    : `ELDO was not found on this computer when this guide was written. Run \`${CLI_CMD} setup\` to look again: it connects ELDO and corrects this guide. If it finds none, ask the user to install ELDO from ${REG.website}.`;
  return readFileSync(join(ROOT, "skills", "eldo-browser", "SKILL.md"), "utf8").replace("<!-- cab-command -->", () => line);
}

/** A guide from an earlier `skill --install` says what was true then, so it is written again. Returns the tools where that failed. */
function refreshGuides(dirs) {
  const ours = (file) => { try { const s = readFileSync(file, "utf8"); return /^name: eldo-browser\s*$/m.test(s) && s.includes("eldobrowser.com"); } catch { return false; } };
  const old = dirs.map((d) => ({ label: d.label, file: join(d.skills, "eldo-browser", "SKILL.md") })).filter((g) => ours(g.file));
  const text = old.length ? guideText() : "";
  return old.filter((g) => { try { writeFileSync(g.file, text); return false; } catch { return true; } }).map((g) => g.label);
}

/** Let the installed ELDO connect every AI tool on this computer, then look at what is really there. Never downloads ELDO. */
function connectEldo() {
  const cabs = findInstalledCabs();
  const dirs = detectAgentDirs();
  let error = "";
  if (cabs.length && dirs.length) {
    if (!hasFlag("--json")) console.log(`  ${dim("ELDO 를 연결하는 중입니다 · Connecting ELDO…")}`);
    const node = findEldoNode() || process.execPath;
    for (const { cab } of cabs) {
      const r = spawnSync(node, [cab, "setup", "--skills-only"], { encoding: "utf8", windowsHide: true });
      if (r.status === 0) { error = ""; break; }
      const lines = (r.stderr || r.stdout || r.error?.message || `exit ${r.status}`).trim().split("\n");
      error = (lines.find((l) => /Error\b.*: /.test(l)) || lines.at(-1)).trim();
    }
  }
  const stale = refreshGuides(dirs);
  const links = cabs.length && !error ? eldoLinks(dirs).map((l) => ({ ...l, guide: l.guide && !stale.includes(l.label) })) : [];
  return { eldoFound: cabs.length > 0, toolsFound: dirs.length > 0, error, links, ok: links.some((l) => l.guide) && links.every((l) => l.guide && (l.tools || !existsSync(l.config))) };
}

function reportConnection(r) {
  const say = (ko, en) => { console.log(railLine(white(ko), { accent: true })); console.log(railLine(dim(en), { accent: true })); };
  console.log(sectionHeader("CONNECT ELDO TO YOUR AI TOOLS", { accent: true }));
  if (!r.eldoFound) {
    say("아직 연결 안 됨. 이 컴퓨터에서 ELDO 를 찾지 못했습니다.", "Not connected yet. ELDO was not found on this computer.");
    say(`${REG.website} 에서 받아 설치하고 한 번 연 뒤 다시 실행하세요: ${CLI_CMD} setup`, `Get it at ${REG.website}, open it once, then run again: ${CLI_CMD} setup`);
  } else if (!r.toolsFound) {
    say("아직 연결 안 됨. AI 도구를 찾지 못했습니다.", "Not connected yet. No AI tool was found on this computer.");
    say(`Claude Code, Codex, Antigravity, Cursor 가운데 하나를 설치하고 한 번 연 뒤 다시 실행하세요: ${CLI_CMD} setup`, `Install Claude Code, Codex, Antigravity or Cursor, open it once, then run again: ${CLI_CMD} setup`);
  } else if (r.error) {
    say(`연결하지 못했습니다: ${r.error}`, "Could not connect. The reason is above.");
    say(`ELDO 를 ${REG.website} 에서 새로 받아 설치한 뒤 다시 실행하세요: ${CLI_CMD} setup`, `Install the newest ELDO from ${REG.website}, then run again: ${CLI_CMD} setup`);
  } else {
    for (const l of r.links) {
      const name = padRight(l.label, 16);
      if (l.guide && l.tools) console.log(railLine(`${ok("✓")} ${white(name)} ${ok("연결됨 · connected")}`, { accent: true }));
      else if (!l.guide) say(`! ${name} 연결 안 됨: ELDO 안내문을 넣지 못했습니다.`, `  ${name} not connected: the ELDO guide could not be written.`);
      else if (existsSync(l.config)) say(`! ${name} 안내문만 들어갔습니다. ${l.config} 을 읽지 못해 eldo 도구는 연결하지 못했습니다. 그 파일을 고친 뒤 다시 실행하세요.`, `  ${name} guide only: ${l.config} could not be read, so the eldo tools are not connected. Fix that file, then run again.`);
      else say(`! ${name} 안내문만 들어갔습니다. ${l.label} 를 한 번 연 뒤 다시 실행하면 eldo 도구도 연결됩니다.`, `  ${name} guide only. Open ${l.label} once and run again to add the eldo tools.`);
    }
    console.log(railLine("", { accent: true }));
    say("열어 둔 AI 도구는 껐다 켠 뒤 말해 보세요: ELDO 에서 이 사이트 열어 줘", "Restart AI tools that are already open, then ask: Open this site in ELDO");
  }
  console.log("");
}

function cmdSetup() {
  const r = connectEldo();
  if (hasFlag("--json")) {
    console.log(JSON.stringify({ ok: r.ok, eldoFound: r.eldoFound, connected: r.links.filter((l) => l.guide && l.tools).map((l) => l.label), notConnected: r.links.filter((l) => !(l.guide && l.tools)), error: r.error, website: REG.website }, null, 2));
  } else {
    reportConnection(r);
  }
  if (!r.ok) process.exitCode = 1;
}

/** `npx eldobrowser` with nothing after it: connect first, so everything shown below is already true, and end with the result. */
function cmdWelcome() {
  const r = connectEldo();
  cmdList();
  reportConnection(r);
  if (!r.ok) process.exitCode = 1;
}

function findStandaloneApp(id) {
  const key = String(id || "").toLowerCase().trim();
  return (REG.standaloneApps || []).find((a) => a.id === key || (a.aliases || []).includes(key)) || null;
}

function cmdInfo() {
  const id = rest.find((a) => !a.startsWith("-"));
  if (!id) {
    console.error(`Usage: ${CLI_CMD} info <employee-id> [--json]`);
    console.error(`Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  const app = findStandaloneApp(id);
  if (app) {
    if (hasFlag("--json")) {
      console.log(JSON.stringify({ ...app, standaloneApp: true }, null, 2));
      return;
    }
    header();
    console.log(sectionHeader(`${app.name} (${app.nameKo})`, { accent: true, tag: goldBadge(" DESKTOP APP ") }));
    console.log(railLine(`${gold("↗")} ${bold(goldHi(app.url))}`, { accent: true }));
    console.log(railLine(`  ${white(app.noteKo)}`, { accent: true }));
    console.log(railLine(`  ${dim(app.noteEn)}`, { accent: true }));
    console.log("");
    return;
  }
  const emp = REG.employees.find((e) => e.id === id || e.skillName === id || (e.skillAliases || []).includes(id));
  if (!emp) {
    console.error(`Unknown employee "${id}". Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  const dirs = detectAgentDirs();
  const agents = installedInAgents(emp, dirs);
  const payload = { ...emp, ready: agents.length > 0, installedIn: agents };
  if (hasFlag("--json")) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }
  header();
  console.log(sectionHeader(`${emp.name} (${emp.nameKo})`, { accent: true, tag: agents.length ? okPill(" ● Ready ") : darkPill(" +Hire ") }));
  console.log(railLine(`${padRight(dim("ID"), 12)} ${bold(goldHi(emp.id))}   ${dim(`v${emp.version} · ${emp.usesBrowser ? "Browser-Powered (ELDO)" : "Studio"}`)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Status"), 12)} ${agents.length ? ok(`Ready (${agents.join(" · ")})`) : soft("Not installed yet")}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Skill Dir"), 12)} ${white(emp.skillName)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("GitHub"), 12)} ${gold(emp.url)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("Summary"), 12)} ${soft(emp.summary)}`, { accent: true }));
  console.log(railLine(`${padRight(dim("설명"), 12)} ${white(emp.summaryKo)}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${gold("◆")} ${bold(white("Verified Trigger Prompts"))} ${dim("(Claude Code / Antigravity / Codex / Cursor)")}`, { accent: true }));
  console.log(railLine(`  ${goldBadge(" KO ")}  ${pearl(`“${emp.promptKo}”`)}`, { accent: true }));
  console.log(railLine(`  ${darkPill(" EN ")}  ${soft(`“${emp.promptEn}”`)}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} hire ${emp.id} --yes`))}`, { accent: true }));
  console.log(railLine(`  ${dim(`or directly: ${emp.runCommand}`)}`, { accent: true }));
  console.log("");
}

function cmdPrompts() {
  const dirs = detectAgentDirs();
  let items = REG.employees.map((e) => ({
    ...e,
    ready: isSkillInstalled(e, dirs),
    installedIn: installedInAgents(e, dirs),
  }));
  if (hasFlag("--browser")) items = items.filter((e) => e.usesBrowser);
  if (hasFlag("--studio")) items = items.filter((e) => !e.usesBrowser);
  if (hasFlag("--ready")) items = items.filter((e) => e.ready);

  if (hasFlag("--json")) {
    console.log(JSON.stringify(items.map((e) => ({
      id: e.id, name: e.name, nameKo: e.nameKo, ready: e.ready, usesBrowser: e.usesBrowser,
      promptKo: e.promptKo, promptEn: e.promptEn, url: e.url,
    })), null, 2));
    return;
  }

  header();
  console.log(sectionHeader(`VERIFIED AI EMPLOYEE PROMPTS (${items.length})`, { accent: true }));
  if (!items.length) {
    console.log(railLine(dim(`No matching installed employees yet. Run: ${CLI_CMD} hire --team solo-founder --yes`), { accent: true }));
    console.log("");
    return;
  }
  for (const e of items) {
    const mark = e.ready ? ok("● Ready") : dim("○ +Hire");
    console.log(railLine(`${padRight(bold(goldHi(e.id)), 14)} ${padRight(bold(white(e.name)), 26)} ${mark}`, { accent: true }));
    console.log(railLine(`  ${gold("KO")}  ${pearl(`“${e.promptKo}”`)}`, { accent: true }));
    console.log(railLine(`  ${dim("EN")}  ${dim(`“${e.promptEn}”`)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
  }
  console.log("");
}

function cmdTeams() {
  if (hasFlag("--json")) {
    console.log(JSON.stringify(REG.teams, null, 2));
    return;
  }
  header();
  console.log(sectionHeader("CURATED AUTONOMOUS COMPANY TEAMS", { accent: true }));
  for (const t of REG.teams) {
    console.log(railLine(`${padRight(bold(goldHi(t.id)), 16)} ${bold(white(t.name))} ${dim(`(${t.members.length} employees)`)}`, { accent: true }));
    console.log(railLine(`  ${soft(t.description)}`, { accent: true }));
    console.log(railLine(`  ${dim("Members:")} ${white(t.members.join(", "))}`, { accent: true }));
    console.log(railLine(`  ${gold("❯")} ${goldHi(`${CLI_CMD} hire --team ${t.id} --yes`)}`, { accent: true }));
    console.log(railLine("", { accent: true }));
  }
  console.log("");
}

function resolveSelection() {
  const teamId = flagVal("--team");
  const wantAll = hasFlag("--all");
  const pos = rest.filter((a, i) => !a.startsWith("-") && rest[i - 1] !== "--team");

  let ids = [];
  if (wantAll) {
    ids = REG.employees.map((e) => e.id);
  } else if (teamId) {
    const team = REG.teams.find((t) => t.id === teamId);
    if (!team) {
      console.error(`Unknown team "${teamId}". Available: ${REG.teams.map((t) => t.id).join(", ")}`);
      process.exit(1);
    }
    ids = [...team.members];
  } else if (pos.length) {
    for (const token of pos) {
      for (const part of token.split(",").map((s) => s.trim()).filter(Boolean)) {
        const team = REG.teams.find((t) => t.id === part);
        if (team) ids.push(...team.members);
        else ids.push(part);
      }
    }
  } else {
    console.error("Specify employee IDs or a team, e.g.:");
    console.error(`  ${CLI_CMD} hire --team solo-founder --dry-run`);
    console.error(`  ${CLI_CMD} hire accountant,marketer,writer --yes`);
    process.exit(1);
  }

  const unique = [...new Set(ids)];
  const map = new Map(REG.employees.map((e) => [e.id, e]));
  const standaloneHits = [];
  const kept = [];
  const unknown = [];
  for (const id of unique) {
    if (map.has(id)) kept.push(id);
    else {
      const app = findStandaloneApp(id);
      if (app) standaloneHits.push(app);
      else unknown.push(id);
    }
  }
  for (const app of standaloneHits) {
    console.log(`\n  ${gold("◆")} ${bold(white(app.name))} → ${bold(goldHi(app.url))}`);
    console.log(`    ${soft(app.noteKo)}`);
    console.log(`    ${dim(app.noteEn)}\n`);
  }
  if (unknown.length) {
    console.error(`Unknown employee ID(s): ${unknown.join(", ")}`);
    console.error(`Valid IDs: ${REG.employees.map((e) => e.id).join(", ")}`);
    process.exit(1);
  }
  return kept.map((id) => map.get(id));
}

function cmdHire() {
  const selected = resolveSelection();
  if (!selected.length) return;
  const dryRun = hasFlag("--dry-run") || !hasFlag("--yes");
  header();
  console.log(sectionHeader(`${dryRun ? "HIRE PLAN (DRY RUN)" : "HIRING AI EMPLOYEES"} — ${selected.length} selected`, { accent: true }));
  for (const e of selected) {
    console.log(railLine(`${gold("◆")} ${padRight(bold(goldHi(e.id)), 14)} ${padRight(white(e.name), 26)} ${dim(e.install.join(" "))}`, { accent: true }));
  }
  if (dryRun) {
    console.log(railLine("", { accent: true }));
    console.log(railLine(dim("Dry run only — nothing was executed. Run with --yes to install:"), { accent: true }));
    console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} hire ${selected.map((e) => e.id).join(",")} --yes`))}`, { accent: true }));
    console.log("");
    return;
  }
  console.log("");

  if (selected.some((e) => e.install.some((a) => a.startsWith("github:"))) && spawnSync("git", ["--version"], { stdio: "ignore", windowsHide: true }).status !== 0) {
    console.error("  ! Git 이 필요합니다. AI 직원은 GitHub 에서 받아 옵니다. https://git-scm.com/downloads 에서 Git 을 설치하고 터미널을 새로 연 뒤 다시 실행하세요.");
    console.error("    Git is needed: AI employees are fetched from GitHub. Install Git from https://git-scm.com/downloads, open a new terminal, then run this again.\n");
    process.exitCode = 1;
    return;
  }

  let passed = 0;
  let failed = 0;
  for (const e of selected) {
    console.log(`  ${gold("→")} Hiring ${bold(white(e.name))} ${dim(`(${e.repo})`)}…`);
    const [, ...npxArgs] = e.install;
    const r = process.platform === "win32"
      ? spawnSync("cmd.exe", ["/d", "/s", "/c", "npx", "--yes", ...npxArgs], { stdio: "inherit" })
      : spawnSync("npx", ["--yes", ...npxArgs], { stdio: "inherit" });
    if (r.status === 0) {
      console.log(`    ${ok("✓")} ${e.name} ready — try: “${e.promptKo}”\n`);
      passed++;
    } else {
      console.error(`    ! ${e.name} exited with status ${r.status ?? 1} (run manually: ${e.runCommand})\n`);
      failed++;
    }
  }
  console.log(`  ${bold("Summary:")} ${ok(`${passed} installed`)}${failed ? `, ${amber(`${failed} need manual check`)}` : ""}.`);
  if (!discoverEldo().running && selected.some((e) => e.usesBrowser)) {
    console.log(`  ${gold("◆")} Some hired employees use a browser — download ELDO at ${bold(goldHi("https://eldobrowser.com"))}`);
  }
  console.log("");
  if (failed > 0) process.exitCode = 1;
}

function cmdDoctor() {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const dirs = detectAgentDirs();
  const browser = discoverEldo();
  const installed = REG.employees.filter((e) => isSkillInstalled(e, dirs)).map((e) => e.id);
  const eldoSkillInstalled = isSkillInstalled("eldo-browser", dirs) || isSkillInstalled("connect-ai-browser", dirs);
  const eldoInstalled = findInstalledCabs().length > 0;
  const linked = connectedAgents(dirs);

  const report = {
    ok: nodeMajor >= 20,
    node: process.versions.node,
    platform: `${process.platform}/${process.arch}`,
    eldoBrowser: browser,
    eldoInstalled,
    agentsConnected: linked,
    eldoSkillInstalled,
    agentsDetected: dirs.map((d) => ({ id: d.id, label: d.label, skills: d.skills })),
    installedEmployees: installed,
    totalCatalogEmployees: REG.employees.length,
    downloadUrl: REG.website,
  };

  if (hasFlag("--json")) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  heroBanner({ browser, dirs, installedCount: installed.length });
  console.log(sectionHeader("ELDO ENVIRONMENT DOCTOR", { accent: true }));
  console.log(railLine(`${nodeMajor >= 20 ? ok("✓ ok  ") : amber("! warn")} Node.js ${white(process.versions.node)} ${dim(`(${process.platform}/${process.arch})`)}`, { accent: true }));
  console.log(railLine(`${browser.running ? ok("✓ ok  ") : amber("· info")} ELDO Browser: ${browser.running ? ok(`running at ${browser.baseUrl} (${browser.mode})`) : dim(eldoInstalled ? "installed, not running — open ELDO" : `not installed — download at ${REG.website}`)}`, { accent: true }));
  console.log(railLine(`${linked.length ? ok("✓ ok  ") : amber("· info")} ELDO connected to: ${linked.length ? ok(linked.join(", ")) : dim(`no AI tool yet (run: ${CLI_CMD} setup)`)}`, { accent: true }));
  console.log(railLine(`${dirs.length ? ok("✓ ok  ") : amber("· info")} AI Coding Agents: ${dirs.length ? white(dirs.map((d) => d.label).join(", ")) : dim("none detected")}`, { accent: true }));
  console.log(railLine(`${installed.length ? ok("✓ ok  ") : amber("· info")} Hired AI Employees: ${ok(`${installed.length}/${REG.employees.length}`)}${installed.length ? dim(` (${installed.join(", ")})`) : ""}`, { accent: true }));
  console.log("");
}

function cmdDownload() {
  header();
  console.log(sectionHeader("DOWNLOAD ELDO — ONE HUMAN. A FULL COMPANY. ON AUTOPILOT.", { accent: true }));
  console.log(railLine(`${padRight(bold(white("Website")), 24)} ${goldHi(REG.website)}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("macOS (Apple Silicon)")), 24)} ${pearl(REG.downloads.macosArm64)}  ${ok("Apple Notarized")}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("macOS (Intel)")), 24)} ${pearl(REG.downloads.macosX64)}  ${ok("Apple Notarized")}`, { accent: true }));
  console.log(railLine(`${padRight(bold(white("Windows (64-bit)")), 24)} ${pearl(REG.downloads.windowsX64)}`, { accent: true }));
  console.log("");
  if (hasFlag("--open")) {
    const opener = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const oArgs = process.platform === "win32" ? ["/c", "start", "", REG.website] : [REG.website];
    spawnSync(opener, oArgs, { stdio: "ignore" });
  }
}

function cmdSkill() {
  if (!hasFlag("--install")) {
    console.log(readFileSync(join(ROOT, "skills", "eldo-browser", "SKILL.md"), "utf8"));
    return;
  }
  const customDir = flagVal("--dir");
  const targets = customDir ? [{ label: "custom", skills: customDir }] : detectAgentDirs();
  if (!targets.length) {
    console.log("No AI coding agent folder detected. Pass --dir <skills folder>.");
    return;
  }
  const guide = guideText();
  for (const t of targets) {
    const destDir = join(t.skills, "eldo-browser");
    mkdirSync(destDir, { recursive: true });
    writeFileSync(join(destDir, "SKILL.md"), guide);
    console.log(`${ok("✓")} Installed eldo-browser skill for ${t.label} -> ${join(destDir, "SKILL.md")}`);
  }
  if (!customDir) console.log("");
  if (!customDir && !connectedAgents(targets).length) {
    console.log(`  안내문만 넣었습니다. ELDO 는 아직 연결 안 됨. 연결하려면: ${CLI_CMD} setup`);
    console.log(`  Only the guide was copied. ELDO is not connected yet. To connect: ${CLI_CMD} setup`);
  }
}

function cmdHelp() {
  header();
  console.log(sectionHeader("USAGE & COMMANDS", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} <command> [options]`))}`, { accent: true }));
  console.log(railLine("", { accent: true }));
  console.log(railLine(`${padRight(amber("setup [--json]"), 36)} ${soft("Connect the ELDO on this computer to Claude Code, Codex, Antigravity, Cursor")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("list [--json]"), 36)} ${soft("Browse all 13 open-source AI Employees & tools")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("info <id> [--json]"), 36)} ${soft("Inspect one employee's repo, status & verified prompts")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("prompts [--browser|--studio|--ready]"), 36)} ${soft("Print copy-paste trigger prompts from SKILL.md")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("teams [--json]"), 36)} ${soft("View curated Autonomous Company starter teams")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("hire <ids|--team name|--all>"), 36)} ${soft("Hire AI employees (--dry-run default, --yes to run)")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("doctor [--json]"), 36)} ${soft("Check ELDO browser, coding agents & installed skills")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("download [--open]"), 36)} ${soft("Show direct macOS & Windows installer URLs")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("skill [--install] [--dir path]"), 36)} ${soft("Print or install the public ELDO agent SKILL.md")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("social <init|upload|monitor>"), 36)} ${soft("YouTube · TikTok · Reels universal automation & monitor")}`, { accent: true }));
  console.log(railLine(`${padRight(amber("version"), 36)} ${soft("Print CLI version")}`, { accent: true }));
  console.log("");
}


function cmdSocial() {
  const sub = args[1] || "help";
  const socialHome = join(homedir(), ".eldo-studio");
  if (sub === "init") {
    mkdirSync(join(socialHome, "profiles", "tiktok"), { recursive: true });
    mkdirSync(join(socialHome, "profiles", "instagram"), { recursive: true });
    const dst = join(socialHome, "config.json");
    if (!existsSync(dst)) {
      copyFileSync(join(ROOT, "social", "config.example.json"), dst);
      console.log(`${ok("✓")} Created ${dst}`);
    } else {
      console.log(`${ok("✓")} Config already exists at ${dst}`);
    }
    console.log(soft("Put your own YouTube client_secret.json / token.json in ~/.eldo-studio/ (never commit credentials to git)."));
    return;
  }
  if (sub === "upload") {
    const py = process.platform === "win32" ? "python" : "python3";
    const r = spawnSync(py, [join(ROOT, "social", "auto_upload.py"), ...args.slice(2)], { stdio: "inherit" });
    process.exitCode = r.status ?? 1;
    return;
  }
  if (sub === "monitor") {
    const py = process.platform === "win32" ? "python" : "python3";
    const r = spawnSync(py, [join(ROOT, "social", "yt_monitor.py"), ...args.slice(2)], { stdio: "inherit" });
    process.exitCode = r.status ?? 1;
    return;
  }
  console.log("Usage: eldo social <init|upload|monitor>");
  console.log("  eldo social init");
  console.log('  eldo social upload --video <mp4> --platforms youtube tiktok instagram --title "..." --caption "..."');
  console.log("  eldo social monitor");
}

switch (cmd) {
  case "list": args.length ? cmdList() : cmdWelcome(); break;
  case "setup": cmdSetup(); break;
  case "info": cmdInfo(); break;
  case "prompts": cmdPrompts(); break;
  case "teams": cmdTeams(); break;
  case "hire": case "install": cmdHire(); break;
  case "doctor": cmdDoctor(); break;
  case "download": cmdDownload(); break;
  case "skill": cmdSkill(); break;
  case "social": cmdSocial(); break;
  case "version": console.log(`eldo ${PKG.version}`); break;
  case "help": cmdHelp(); break;
  default:
    console.error(`모르는 명령입니다: ${cmd} · Unknown command: ${cmd}`);
    cmdHelp();
    process.exitCode = 1;
}
