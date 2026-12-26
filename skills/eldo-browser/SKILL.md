---
name: eldo-browser
description: ELDO, the browser the user installed on their own computer for working with AI agents (by CONNECT AI LAB, https://eldobrowser.com). Use when a task needs a web app the user is signed in to (Hometax, YouTube Studio, Naver Blog, Threads, X, Instagram, SaaS dashboards). The user signs in; the agent works in its own gold-framed window with the `eldo_open` tools or the `cab` command, and hands logins, 2FA, CAPTCHA and payments to the user.
---

# ELDO — The Browser for AI Agents

ELDO is a browser the user installed on their own computer. The user signs in; the agent works only in its own gold-framed window. The user can watch it and stop it at any time. At passwords, 2FA, human checks and payments, stop and hand over to the user. If you do not know whether something is allowed, ask the user.

ELDO 는 사용자가 자기 컴퓨터에 설치한 브라우저입니다. 로그인은 사용자가 직접 하고, AI 는 금색 테두리의 자기 창에서만 일합니다. 사용자는 언제든 보고 멈출 수 있습니다. 비밀번호, 2단계 인증, 사람 확인, 결제에서는 멈추고 사용자에게 넘깁니다. 허용되는 일인지 모르면 사용자에게 묻습니다.

## Setup (once)

1. The user installs **ELDO** from **https://eldobrowser.com** (macOS, Windows, Linux) and opens it once.
2. Connect the AI tools on this computer. The command says which ones are connected, and ends with an error when ELDO is not installed:
   ```bash
   npx eldobrowser setup
   ```
3. Restart the AI tool so the `eldo_*` tools appear.

## How to use it

**With the `eldo_*` tools (MCP):**

1. `eldo_open({ url, name })` opens your own window and returns `spaceId` and an outline of the page.
2. `eldo_act`, `eldo_batch` and `eldo_snapshot` work on that `spaceId`.
3. `eldo_ask_human({ spaceId, reason })` waits while the user signs in, confirms or pays.
4. `eldo_done({ spaceId })` finishes.

**Without those tools, with the `cab` command.** <!-- cab-command -->

```bash
cab status                                    # is ELDO running?
cab start                                     # open it
CAB_AGENT=writer cab nodejs -f /abs/script.mjs
```

```js
// script.mjs
const task = await taskSpace("blog-research");
const page = task.page("p1");
await page.goto("https://ko.wikipedia.org/wiki/인공지능");
console.log(await page.snapshot({ scope: "viewport", interactive: true }));
await task.done();
```

## Rules

- **Official APIs first**: use an official CLI or API when there is one (GitHub `gh`, Gmail, Drive, Slack). Use ELDO for web apps without one.
- **The user keeps the keys**: never type passwords, OTP codes or card numbers. Use `eldo_ask_human` (or `task.askHuman("reason")`) for logins, 2FA, CAPTCHAs and the final payment step.
- **Your own window only**: do not change tabs the user opened, and finish with `eldo_done` (or `task.done()`).
- **This computer only**: ELDO listens on `127.0.0.1` with a token file only this user can read.

More: `npx eldobrowser list` shows the 13 open-source AI employees that can work with ELDO.

## Local Control Plane SDK

```js
import { discoverEldo, createEldoClient } from "eldobrowser/sdk";

const info = discoverEldo();
if (info.running) {
  const eldo = createEldoClient();
  const { spaces } = await eldo.spaces();
  console.log("Active AI agent spaces:", spaces.length);
}
```
