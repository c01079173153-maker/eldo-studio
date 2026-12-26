// npx eldobrowser 가 정말로 연결하는지. 진짜 CLI 를 빈 집(HOME)에서 부른다.
// 깔려 있는 ELDO 자리에는 진짜 `cab setup --skills-only` 와 같은 파일을 쓰는 작은 대역을 둔다.
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as sdk from "../sdk/eldo-client.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(ROOT, "bin", "eldo.mjs");

const STAND_IN_CAB = `
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os"; import { join } from "node:path"; import { fileURLToPath } from "node:url";
const me = fileURLToPath(import.meta.url), h = homedir(), a = process.argv.slice(2);
// 진짜 cab 처럼: ELDO 가 받아 둔 Node 로 불리면 그 전체 경로를, 아니면 node 를 적는다
const command = existsSync(join(process.execPath, "..", "..", "..", "app")) || /connect-ai.browser.node/.test(process.execPath) ? process.execPath : "node";
appendFileSync(join(h, "cab-calls.txt"), a.join(" ") + "\\n");
if (process.env.STAND_IN_FAIL) { console.error("npm in runtime folder failed: no space left on device"); process.exit(1); }
if (a[0] !== "setup" || !a.includes("--skills-only")) process.exit(9); // 엔진을 내려받거나 창을 띄우는 길을 부르면 안 된다
for (const d of [".claude", ".codex", ".cursor"]) if (existsSync(join(h, d))) {
  mkdirSync(join(h, d, "skills", "connect-ai-browser"), { recursive: true });
  writeFileSync(join(h, d, "skills", "connect-ai-browser", "SKILL.md"), "On this computer the command is \`node " + me + "\`");
}
const json = (f) => { let o = {}; if (existsSync(f)) { try { o = JSON.parse(readFileSync(f, "utf8")); } catch { return; } } o.mcpServers = { ...o.mcpServers, eldo: { command, args: [me, "mcp"] } }; writeFileSync(f, JSON.stringify(o)); };
if (existsSync(join(h, ".claude.json"))) json(join(h, ".claude.json"));
if (existsSync(join(h, ".cursor"))) json(join(h, ".cursor", "mcp.json"));
if (existsSync(join(h, ".codex"))) writeFileSync(join(h, ".codex", "config.toml"), "[mcp_servers.eldo]\\ncommand = " + JSON.stringify(command) + "\\nargs = [" + JSON.stringify(me) + ", \\"mcp\\"]\\n");
`;

function installApp(app, version = "99.0.0") {
  mkdirSync(join(app, "bin"), { recursive: true });
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "connect-ai-browser", type: "module", version }));
  writeFileSync(join(app, "bin", "cab.mjs"), STAND_IN_CAB);
  return join(app, "bin", "cab.mjs");
}

/** Node 가 없는 컴퓨터에서 ELDO 가 스스로 받아 둔 Node. dir 은 맥 · 윈도우에서는 ~/.connect-ai/browser, 리눅스에서는 깔린 폴더다. */
function ownNode(dir) {
  const file = join(dir, "node", process.platform === "win32" ? "node.exe" : join("bin", "node"));
  mkdirSync(dirname(file), { recursive: true });
  cpSync(process.execPath, file, { mode: constants.COPYFILE_FICLONE });
  return file;
}

/** 새 컴퓨터 한 대: AI 도구 폴더와, 원하면 깔려 있는 ELDO. */
function computer(t, { tools = [".claude", ".codex", ".cursor"], eldo = true } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "eldo-npm-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  for (const d of tools) mkdirSync(join(home, d), { recursive: true });
  if (tools.includes(".claude")) writeFileSync(join(home, ".claude.json"), "{}");
  const env = { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: "1", ELDO_CAB_BIN: eldo ? installApp(join(home, "ELDO", "app")) : join(home, "no-eldo", "cab.mjs") };
  for (const k of ["CLAUDE_CONFIG_DIR", "CODEX_HOME", "CONNECT_AI_HOME", "ELDO_HOME", "CAB_HOME", "LOCALAPPDATA"]) delete env[k];
  const run = (args, more = {}) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", env: { ...env, ...more } });
  const calls = () => (existsSync(join(home, "cab-calls.txt")) ? readFileSync(join(home, "cab-calls.txt"), "utf8").trim().split("\n") : []);
  return { home, run, calls };
}

const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).length;

for (const args of [["setup"], []]) {
  const name = ["npx eldobrowser", ...args].join(" ");

  test(`${name}: ELDO 가 깔려 있으면 AI 도구를 모두 연결하고 연결한 것을 말한다`, (t) => {
    const pc = computer(t);
    const r = pc.run(args);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(pc.calls(), ["setup --skills-only"]);
    for (const d of [".claude", ".codex", ".cursor"]) assert.ok(existsSync(join(pc.home, d, "skills", "connect-ai-browser", "SKILL.md")), d);
    for (const label of ["Claude Code", "Codex", "Cursor"]) assert.match(r.stdout, new RegExp(`✓ ${label}\\s+연결됨 · connected`));
  });

  test(`${name}: ELDO 가 없으면 연결 안 됨과 받는 곳을 말하고 실패로 끝난다`, (t) => {
    const pc = computer(t, { eldo: false });
    const before = files(pc.home);
    const r = pc.run(args);
    assert.equal(r.status, 1);
    assert.match(r.stdout, /아직 연결 안 됨/);
    assert.match(r.stdout, /Not connected yet/);
    assert.match(r.stdout, /https:\/\/eldobrowser\.com/);
    assert.doesNotMatch(r.stdout, /Connected AI Agents/);
    assert.equal(files(pc.home), before, "스스로 내려받거나 설치하지 않는다");
  });
}

test("설정 파일이 깨진 AI 도구는 연결됐다고 하지 않고 어느 파일인지 말한다", (t) => {
  const pc = computer(t);
  writeFileSync(join(pc.home, ".cursor", "mcp.json"), "{ broken");
  const r = pc.run(["setup"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /✓ Claude Code\s+연결됨/);
  assert.doesNotMatch(r.stdout, /✓ Cursor\s+연결됨/);
  assert.match(r.stdout, /! Cursor/);
  assert.match(r.stdout, /mcp\.json/);
  assert.equal(readFileSync(join(pc.home, ".cursor", "mcp.json"), "utf8"), "{ broken");
});

test("ELDO 의 연결이 실패하면 까닭을 말하고 실패로 끝난다", (t) => {
  const pc = computer(t);
  const r = pc.run(["setup"], { STAND_IN_FAIL: "1" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /연결하지 못했습니다/);
  assert.match(r.stdout, /no space left on device/);
  assert.doesNotMatch(r.stdout, /연결됨/);
});

test("AI 도구용 사본이 깨졌으면 앱 폴더의 ELDO 로 연결하고, 둘 다 안 되면 진짜 오류 줄을 보여 준다", (t) => {
  const pc = computer(t);
  const broken = join(pc.home, ".connect-ai", "connect-ai-browser", "99.0.1");
  installApp(broken, "99.0.1");
  writeFileSync(join(broken, "bin", "cab.mjs"), 'import "../lib/gone.mjs";');
  const local = join(pc.home, "Local");
  installApp(join(local, "ELDO", "app"), "99.0.0");
  const r = pc.run(["setup"], { ELDO_CAB_BIN: "", LOCALAPPDATA: local });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /✓ Codex\s+연결됨/);
  const both = pc.run(["setup"], { ELDO_CAB_BIN: join(broken, "bin", "cab.mjs") });
  assert.equal(both.status, 1);
  assert.match(both.stdout, /연결하지 못했습니다: .*Cannot find module/);
});

// 독이나 시작 메뉴에서 켠 AI 앱은 터미널에만 있는 node(nvm 등)를 찾지 못한다. ELDO 가 적어 둔 전체 경로가 node 로 바뀌면 그 앱의 연결이 끊긴다.
for (const [where, dir] of [["맥 · 윈도우", [".connect-ai", "browser"]], ["리눅스", ["ELDO"]]]) {
  test(`ELDO 가 받아 둔 Node 로 연결된 컴퓨터에서는 다른 Node 로 setup 을 해도 그 전체 경로가 남는다 (${where})`, (t) => {
    const pc = computer(t), node = ownNode(join(pc.home, ...dir));
    const r = pc.run(["setup"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(JSON.parse(readFileSync(join(pc.home, ".cursor", "mcp.json"), "utf8")).mcpServers.eldo.command, node);
    assert.ok(readFileSync(join(pc.home, ".codex", "config.toml"), "utf8").includes(JSON.stringify(node)));
    // 터미널의 PATH 에 node 가 없어도 안내문의 cab 명령은 된다
    pc.run(["skill", "--install"]);
    const [, line] = readFileSync(join(pc.home, ".claude", "skills", "eldo-browser", "SKILL.md"), "utf8").match(/On this computer `cab` is `([^`]+)`/);
    const typed = spawnSync(`${line} setup --skills-only`, { shell: true, encoding: "utf8", env: { ...process.env, PATH: "/usr/bin:/bin", HOME: pc.home, USERPROFILE: pc.home } });
    assert.equal(typed.status, 0, line + typed.stderr);
  });
}

test("ELDO 가 받아 둔 Node 를 돌릴 수 없으면 지금 Node 로 연결한다", (t) => {
  const pc = computer(t), node = ownNode(join(pc.home, ".connect-ai", "browser"));
  writeFileSync(node, "내려받다 끊긴 파일");
  const r = pc.run(["setup"]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /✓ Cursor\s+연결됨/);
});

test("AI 도구가 하나도 없으면 연결했다고 하지 않는다", (t) => {
  const pc = computer(t, { tools: [] });
  const r = pc.run(["setup"]);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /AI 도구를 찾지 못했습니다/);
});

test("setup --json 은 프로그램이 읽을 수 있는 사실만 돌려준다", (t) => {
  const pc = computer(t);
  const r = pc.run(["setup", "--json"]);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.ok, true);
  assert.deepEqual(out.connected, ["Claude Code", "Codex", "Cursor"]);
  const none = computer(t, { eldo: false }).run(["setup", "--json"]);
  assert.equal(none.status, 1);
  assert.equal(JSON.parse(none.stdout).ok, false);
  assert.deepEqual(JSON.parse(none.stdout).connected, []);
});

test("폴더만 있는 AI 도구를 list 와 doctor 가 연결됐다고 하지 않는다", (t) => {
  const pc = computer(t);
  for (const c of ["list", "doctor"]) assert.doesNotMatch(pc.run([c]).stdout, /Connected AI Agents/, c);
  assert.match(pc.run(["doctor"]).stdout, /ELDO connected to: no AI tool yet \(run: npx eldobrowser setup\)/);
  pc.run(["setup"]);
  assert.match(pc.run(["doctor"]).stdout, /ELDO connected to: Claude Code, Codex, Cursor/);
  assert.match(pc.run(["list"]).stdout, /Connected AI Agents\s+Claude Code · Codex · Cursor/);
  assert.deepEqual(JSON.parse(pc.run(["list", "--json"]).stdout).agentsConnected, ["Claude Code", "Codex", "Cursor"]);
});

test("윈도우 · 리눅스 · 맥에 깔린 ELDO 를 찾고, 여러 개면 새 버전부터 쓴다", (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "eldo-find-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const mine = (env = {}) => sdk.findInstalledCabs({ env, home }).filter((c) => c.cab.startsWith(home));
  assert.deepEqual(mine(), []);
  const local = join(home, "AppData", "Local");
  const win = installApp(join(local, "ELDO", "app"), "0.8.27");
  assert.deepEqual(mine({ LOCALAPPDATA: local }).map((c) => c.cab), [win]);
  const linux = installApp(join(home, ".local", "opt", "eldo", "app"), "0.8.28");
  const mac = installApp(join(home, "Applications", "ELDO.app", "Contents", "Resources", "app"), "0.8.26");
  const copy = installApp(join(home, ".connect-ai", "connect-ai-browser", "0.8.28"), "0.8.28");
  installApp(join(home, ".connect-ai", "connect-ai-browser", "0.8.9"), "0.8.9");
  assert.deepEqual(mine({ LOCALAPPDATA: local }).slice(0, 4).map((c) => c.cab), [copy, linux, win, mac]);
  // install.sh --prefix 로 고른 폴더: 설치기가 만든 eldo 명령에 적혀 있다
  const chosen = installApp(join(home, "my tools", "app"), "0.8.29");
  mkdirSync(join(home, ".local", "bin"));
  writeFileSync(join(home, ".local", "bin", "eldo"), `#!/usr/bin/env bash\nset -euo pipefail\nPREFIX="${join(home, "my tools")}"\n`);
  assert.equal(mine()[0].cab, chosen);
  // 고른 폴더가 있어도 보통 자리에 깔린 것을 놓치지 않는다. 고른 폴더를 직접 지운 사람은 그것뿐이다
  assert.ok(mine().some((c) => c.cab === linux), "보통 자리의 ELDO 를 놓쳤다");
  writeFileSync(join(home, ".local", "bin", "eldo"), `PREFIX="${join(home, ".local", "opt", "eldo")}"\n`);
  assert.equal(mine().filter((c) => c.cab === linux).length, 1, "같은 ELDO 를 두 번 적었다");
});

test("Git 이 없으면 채용하기 전에 Git 을 설치하라고 말한다", (t) => {
  const pc = computer(t);
  const bin = join(pc.home, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "npx"), `#!/bin/sh\necho called >> "${join(pc.home, "npx-calls.txt")}"\nexit 1\n`);
  chmodSync(join(bin, "npx"), 0o755);
  const r = pc.run(["hire", "accountant", "--yes"], { PATH: bin });
  assert.equal(r.status, 1);
  assert.match(r.stdout + r.stderr, /Git 이 필요합니다/);
  assert.match(r.stdout + r.stderr, /Git is needed/);
  assert.match(r.stdout + r.stderr, /https:\/\/git-scm\.com/);
  assert.ok(!existsSync(join(pc.home, "npx-calls.txt")), "Git 없이 실패할 명령을 돌리지 않는다");
});

test("모르는 명령은 성공으로 끝나지 않는다", (t) => {
  const r = computer(t).run(["conect"]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /conect/);
});

test("skill --install 이 넣는 안내문에 적힌 cab 명령과 SDK 주소가 이 컴퓨터에서 그대로 된다", async (t) => {
  const pc = computer(t);
  const r = pc.run(["skill", "--install"]);
  assert.equal(r.status, 0, r.stderr);
  const guide = readFileSync(join(pc.home, ".claude", "skills", "eldo-browser", "SKILL.md"), "utf8");
  const [, cab] = guide.match(/On this computer `cab` is `node "([^"]+)"`/) || [];
  assert.ok(cab, "안내문에 이 컴퓨터의 cab 명령이 없다");
  assert.equal(spawnSync(process.execPath, [cab, "setup", "--skills-only"], { env: { ...process.env, HOME: pc.home, USERPROFILE: pc.home } }).status, 0);
  for (const tool of ["eldo_open", "eldo_act", "eldo_ask_human", "eldo_done"]) assert.ok(guide.includes(tool), tool);
  assert.match(guide, /npx eldobrowser setup/);
  const [, from] = guide.match(/from "([^"]+)"/);
  assert.equal(typeof (await import(from)).discoverEldo, "function", from);
});

test("ELDO 가 없을 때 넣은 안내문은 먼저 setup 을 하라고 하고, 말로도 알린다", (t) => {
  const pc = computer(t, { eldo: false });
  const r = pc.run(["skill", "--install"]);
  assert.match(r.stdout, /아직 연결 안 됨/);
  assert.match(readFileSync(join(pc.home, ".codex", "skills", "eldo-browser", "SKILL.md"), "utf8"), /ELDO was not found on this computer/);
});

test("전에 넣어 둔 안내문(eldo-browser)은 setup 이 지금 상태로 고쳐 쓰고, 넣지 않은 도구나 내가 만든 안내문은 그대로 둔다", (t) => {
  const pc = computer(t, { eldo: false }), guide = (tool) => join(pc.home, tool, "skills", "eldo-browser", "SKILL.md");
  const put = (tool, text) => { mkdirSync(dirname(guide(tool)), { recursive: true }); writeFileSync(guide(tool), text); };
  pc.run(["skill", "--install"]); // ELDO 를 깔기 전
  put(".codex", `---\nname: eldo-browser\ndescription: ELDO — The Browser for AI Agents (by CONNECT AI LAB, https://eldobrowser.com).\n---\n\nHire any of the **14 open-source AI employees** with \`npx eldobrowser\`.\n`); // 1.2.0 이 넣은 것
  put(".cursor", "---\nname: eldo-browser\ndescription: 내가 쓴 메모\n---\n");
  mkdirSync(join(pc.home, ".agents"));
  const cab = installApp(join(pc.home, "ELDO", "app"));
  const r = pc.run(["setup"], { ELDO_CAB_BIN: cab });
  assert.match(r.stdout, /✓ Claude Code\s+연결됨/);
  for (const tool of [".claude", ".codex"]) {
    const text = readFileSync(guide(tool), "utf8");
    assert.doesNotMatch(text, /was not found|14 open-source/, tool);
    assert.ok(text.includes(`"${cab}"`), tool);
  }
  assert.match(readFileSync(guide(".cursor"), "utf8"), /내가 쓴 메모/);
  assert.equal(existsSync(guide(".agents")), false);
  // ELDO 를 지운 뒤에는 없다고 한다
  pc.run(["setup"]);
  assert.match(readFileSync(guide(".codex"), "utf8"), /ELDO was not found on this computer/);
});

const texts = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (/^(\.git|node_modules)$/.test(e.name) ? [] : e.isDirectory() ? texts(join(dir, e.name)) : /\.(md|mjs|json|yml|svg)$/.test(e.name) ? [join(dir, e.name)] : []));
const OURS = /^(eldobrowser|eldophone|eldodesktop|github:wonseokjung\/[\w.-]+)$/;
/** 글 안에서 "내려받아 실행하라" 고 적힌 npm 이름. */
const toldToRun = (text) => [...text.matchAll(/\b(?:npx|npm exec|pnpm dlx|yarn dlx|bunx)((?: +-{1,2}[\w-]+)*) +(@?[a-z0-9][\w.@:/-]*)/g)].map((m) => m[2]);

test("실행하라고 적힌 npx 이름은 우리가 등록한 이름뿐이다", () => {
  assert.deepEqual(toldToRun("run `npx connect-ai-browser setup` or `npx --yes connect-ai-developer`, `npx eldobrowser`"), ["connect-ai-browser", "connect-ai-developer", "eldobrowser"]);
  const bad = texts(ROOT).filter((f) => !f.endsWith("connect.test.mjs")).flatMap((f) => toldToRun(readFileSync(f, "utf8")).filter((n) => !OURS.test(n)).map((n) => `${f.slice(ROOT.length + 1)}: npx ${n}`));
  assert.deepEqual(bad, []);
});

test("글에 적힌 AI 직원 수가 실제 목록과 같다", () => {
  const count = JSON.parse(readFileSync(join(ROOT, "registry", "employees.json"), "utf8")).employees.length;
  const wrong = texts(ROOT).filter((f) => !f.includes("tests")).flatMap((f) => [...readFileSync(f, "utf8").matchAll(/(\d+) (?:\*\*)?(?:open-source AI|Open-Source AI|AI Employees)/g)].filter((m) => Number(m[1]) !== count).map((m) => `${f.slice(ROOT.length + 1)}: ${m[0]}`));
  assert.deepEqual(wrong, []);
});
