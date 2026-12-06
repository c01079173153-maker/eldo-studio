#!/usr/bin/env node
/**
 * ELDO CLI — One Human. A Full Company. On Autopilot.
 * Open-Source Hub for ELDO & 14 AI Employees · Zero external npm dependencies · Node.js 20+
 *
 * Usage:
 *   npx github:wonseokjung/eldo                          Show ELDO status & all 14 AI Employees
 *   npx github:wonseokjung/eldo list [--json]            List every employee & companion tool
 *   npx github:wonseokjung/eldo info <id> [--json]       Show verified prompts, repo & install cmd
 *   npx github:wonseokjung/eldo prompts [--ready]        Print ready-to-paste trigger prompts
 *   npx github:wonseokjung/eldo teams                    List curated Autonomous Company teams
 *   npx github:wonseokjung/eldo hire <ids|team>          Hire AI employees (--dry-run | --yes)
 *   npx github:wonseokjung/eldo doctor [--json]          Inspect ELDO browser, agents & skills
 *   npx github:wonseokjung/eldo download [--open]        Get macOS / Windows ELDO installers
 */
import { readFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { discoverEldo, resolveEldoHome } from "../sdk/eldo-client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const REG = JSON.parse(readFileSync(join(ROOT, "registry", "employees.json"), "utf8"));
const CLI_CMD = process.env.ELDO_CLI_CMD || "npx github:wonseokjung/eldo";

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
      : existsSync(resolveEldoHome())
        ? `${darkPill(" ◐ INSTALLED ")}  ${dim("stopped — launch ELDO.app")}`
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
    const agentsStr = dirs.map((d) => pearl(d.label)).join(dim(" · "));
    console.log(`  ${rail("┃")}  ${gold("◆")} ${dim("Connected AI Agents")}  ${agentsStr}`);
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

  const report = {
    ok: nodeMajor >= 20,
    node: process.versions.node,
    platform: `${process.platform}/${process.arch}`,
    eldoBrowser: browser,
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
  console.log(railLine(`${browser.running ? ok("✓ ok  ") : amber("· info")} ELDO Browser: ${browser.running ? ok(`running at ${browser.baseUrl} (${browser.mode})`) : dim(`not running — download at ${REG.website}`)}`, { accent: true }));
  console.log(railLine(`${eldoSkillInstalled ? ok("✓ ok  ") : amber("· info")} ELDO Agent Skill: ${eldoSkillInstalled ? ok("installed") : dim(`not installed (run: ${CLI_CMD} skill --install)`)}`, { accent: true }));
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
  const src = join(ROOT, "skills", "eldo-browser", "SKILL.md");
  if (!hasFlag("--install")) {
    console.log(readFileSync(src, "utf8"));
    return;
  }
  const customDir = flagVal("--dir");
  const targets = customDir ? [{ label: "custom", skills: customDir }] : detectAgentDirs();
  if (!targets.length) {
    console.log("No AI coding agent folder detected. Pass --dir <skills folder>.");
    return;
  }
  for (const t of targets) {
    const destDir = join(t.skills, "eldo-browser");
    mkdirSync(destDir, { recursive: true });
    copyFileSync(src, join(destDir, "SKILL.md"));
    console.log(`${ok("✓")} Installed eldo-browser skill for ${t.label} -> ${join(destDir, "SKILL.md")}`);
  }
}

function cmdHelp() {
  header();
  console.log(sectionHeader("USAGE & COMMANDS", { accent: true }));
  console.log(railLine(`${gold("❯")} ${bold(goldHi(`${CLI_CMD} <command> [options]`))}`, { accent: true }));
  console.log(railLine("", { accent: true }));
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
  case "list": cmdList(); break;
  case "info": cmdInfo(); break;
  case "prompts": cmdPrompts(); break;
  case "teams": cmdTeams(); break;
  case "hire": case "install": cmdHire(); break;
  case "doctor": cmdDoctor(); break;
  case "download": cmdDownload(); break;
  case "skill": cmdSkill(); break;
  case "social": cmdSocial(); break;
  case "version": console.log(`eldo ${PKG.version}`); break;
  case "help": default: cmdHelp(); break;
}
