<div align="center">

<a href="https://eldobrowser.com">
  <img src="docs/hero-banner.png" alt="ELDO — One Human. A Full Company. On Autopilot." width="100%" />
</a>

<br />
<br />

<p>
  <a href="https://eldobrowser.com"><img src="https://img.shields.io/badge/DOWNLOAD-ELDO-D6892A?style=for-the-badge&labelColor=0B0A09" alt="Download ELDO" /></a>
  <a href="https://eldobrowser.com/downloads/ELDO-macOS-arm64.dmg"><img src="https://img.shields.io/badge/macOS-Apple_Notarized-141210?style=for-the-badge&logo=apple&logoColor=F4CE86" alt="macOS Apple Notarized" /></a>
  <a href="https://eldobrowser.com/downloads/ELDO-Windows-x64-Setup.exe"><img src="https://img.shields.io/badge/Windows-64--bit-141210?style=for-the-badge&logo=windows&logoColor=F4CE86" alt="Windows 64-bit" /></a>
</p>

<p>
  <strong>English</strong> &nbsp;·&nbsp;
  <a href="README.ko.md">한국어</a> &nbsp;·&nbsp;
  <a href="https://eldobrowser.com">eldobrowser.com</a> &nbsp;·&nbsp;
  <a href="https://www.youtube.com/@CONNECT-AI-LAB">CONNECT AI LAB</a>
</p>

<br />

<h3>Connect Once. Let It Run.</h3>

<p>
  13 open-source AI agents. One browser. <b>You hold the keys.</b><br />
  <sub>Claude Code · Codex · Antigravity · Cursor · Zero npm dependencies · MIT</sub>
</p>

</div>

<br />

```bash
npx eldobrowser
```

<p align="center">
  <sub>Connects the ELDO on this computer to Claude Code, Codex, Antigravity and Cursor, and tells you which ones are connected. Install ELDO from <a href="https://eldobrowser.com">eldobrowser.com</a> first.</sub>
</p>

<p align="center">
  <img src="docs/cli-preview.png" alt="ELDO CLI — 13 Open-Source AI Agents" width="100%" />
</p>

<br />

## 01 · Connect. &nbsp;&nbsp; 02 · Autopilot. &nbsp;&nbsp; 03 · Hold the Keys.

| | |
| :--- | :--- |
| **Isolated Gold Spaces** | Agents work inside separate gold-framed windows. Your tabs stay untouched. |
| **No Secrets Touched** | Passwords, 2FA, and checkouts pause automatically and hand control back to you. |
| **On-Device Sessions** | Cookies and logins stay strictly on your computer (`127.0.0.1`, `0600` token). |

<br />

## 13 Open-Source Agents · One Browser

### Browser-Powered Operations (6) — `Works with ELDO`

| ID | Agent | Role |
| :--- | :--- | :--- |
| `developer` | [**AI Developer**](https://github.com/wonseokjung/connect-ai-developer) | Payments (Toss, Stripe, Paddle), DB, GitHub & live deploy |
| `accountant` | [**Tax & Hometax**](https://github.com/wonseokjung/connect-ai-accountant) | Receipts, cards & Hometax in your logged-in browser |
| `marketer` | [**24/7 Marketer**](https://github.com/wonseokjung/connect-ai-marketer) | 8 agents across YouTube Studio, X, Threads & Instagram |
| `writer` | [**Autonomous Writer**](https://github.com/wonseokjung/connect-ai-writer) | Research, fact-checked posts in your voice & browser drafts |
| `analyst` | [**Biz Analyst**](https://github.com/wonseokjung/reversebusiness) | Dissect any business URL and architect your own version |
| `image` | [**AI Image**](https://github.com/wonseokjung/connect-ai-image) | Local ComfyUI + FLUX or browser Gemini/ChatGPT studio |

> **Looking for Autonomous HQ (`hq`)?**  
> Autonomous HQ graduated from an open-source repo into the standalone desktop app **[OPCT (https://opct.ai)](https://opct.ai)** (free for macOS & Windows). All 13 agents above remain public MIT open-source.

### Creative & Media Studio (7)

| ID | Agent | Role |
| :--- | :--- | :--- |
| `slides` | [**Slide Deck**](https://github.com/wonseokjung/connect-ai-slides-web) | Motion-first 3D web decks & PowerPoint (`.pptx`) |
| `three` | [**3D Web**](https://github.com/wonseokjung/connect-ai-three) | Interactive Three.js scenes & frame-exact film |
| `motion` | [**Motion Graphics**](https://github.com/wonseokjung/connect-ai-motion) | 16:9 & 9:16 motion films from 83 visual scenes |
| `video-motion` | [**Video Motion**](https://github.com/wonseokjung/connect-ai-video-motion) | 80 body-aware graphics around talking-head footage |
| `xr` | [**WebXR**](https://github.com/wonseokjung/connect-ai-xr) | Passthrough AR & VR apps for Meta Quest & desktop |
| `product-photo` | [**Product Photo**](https://github.com/wonseokjung/connect-ai-product-photo) | Phone shots to studio commerce photography |
| `localizer` | [**Localizer**](https://github.com/wonseokjung/connect-ai-localizer) | Native-grade rewriting in English, Japanese & Spanish |

<br />

<details>
<summary><b>Hire Commands &amp; Curated Teams</b></summary>

<br />

```bash
# Preview team install (dry-run by default)
npx eldobrowser hire --team solo-founder --dry-run

# Hire into Claude Code, Antigravity, Codex, or Cursor (needs Git: https://git-scm.com/downloads)
npx eldobrowser hire --team solo-founder --yes   # Dev + Accountant + Marketer + Writer + Analyst
npx eldobrowser hire --team browser-crew --yes   # All 6 Browser-Powered Agents
npx eldobrowser hire --team studio --yes         # All 7 Studio Agents
npx eldobrowser hire --all --yes                 # All 13 Open-Source Agents

# Ready-to-paste trigger prompts & environment check
npx eldobrowser prompts --ready
npx eldobrowser info marketer
npx eldobrowser doctor
```

</details>

<details>
<summary><b>Control Plane SDK &amp; Architecture</b></summary>

<br />

<p align="center">
  <img src="docs/ecosystem-diagram.svg" alt="ELDO Architecture" width="100%" />
</p>

```js
import { discoverEldo, createEldoClient } from "./sdk/eldo-client.mjs";

const status = discoverEldo();
if (!status.running) process.exit(0);

const eldo = createEldoClient();
const { spaces } = await eldo.spaces();
const { readyCount, total } = await eldo.crew();
console.log({ readyCount, total, spaces });
```

</details>

<details>
<summary><b>Companion Open-Source Tools</b></summary>

<br />

- [**connect-ai**](https://github.com/wonseokjung/connect-ai) — Local offline coding agent powered by Ollama.
- [**blender-mcp-vibecoding**](https://github.com/wonseokjung/blender-mcp-vibecoding) — Blender MCP 3D vibe-coding scenes & autopilot scripts.

</details>

<br />

<div align="center">
  <sub><b>ELDO</b> · Crafted by <a href="https://www.youtube.com/@CONNECT-AI-LAB">CONNECT AI LAB</a> &amp; <a href="https://www.aicitybuilders.com">AI City Builders</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="LICENSE">MIT</a></sub>
</div>
