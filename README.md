# Nexus — AI Office

> A real **Electron desktop app** where ten AI specialists — plus any custom employees you hire — work from a bright, isometric 3D office. Each cubicle is a real AI agent powered by your local **Claude Code**, **Codex CLI** or **OpenCode CLI**, working directly inside the project folder you choose.

<p align="center">
  <img src="docs/screenshots/01-office-overview.png" alt="Nexus AI Office — 3D office with ten AI specialists and custom employees" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/02-agent-panel.png" alt="Agent panel with CLI, model and reasoning effort selectors" width="49%" />
  <img src="docs/screenshots/03-frame-studio.png" alt="Frame Studio playing an agent-generated onboarding storyboard frame by frame" width="49%" />
</p>

---

## ✨ What is Nexus?

Nexus turns your computer into a tiny AI company headquarters:

- **A desktop-native 3D office** — not a website. Electron 45 shell, frameless custom titlebar, native folder picker, local-only Express + Vite/Three.js renderer.
- **10 built-in specialists** in dedicated cubicles: Backend, Frontend, Designer, QA Automation, Product Manager, DevOps, Business PO, White Hat Hacker, Game Designer and Music & Dialogue Director.
- **Every cubicle has a text box** with the employee's name, role, current status / latest update — click it (or the character / desk) to open their chat and fly the camera to their seat.
- **Polygon characters who actually work**: they type on their keyboards while a run is active, with monitors centered right in front of them. A **thought cloud** above their head updates after every step — *"Writing src/App.tsx…"*, *"Tests passed ✓ — moving on"*, *"Done ✓"* — mapped from real CLI output with **zero extra model tokens**.
- **Idle agents take real breaks**: when an agent is idle they get up from their desk and walk to the center-front **break corner** — sip cold water at the water cooler, grab tea from the vending machine, eat lunch at the table, or take a power nap on the beanbag — then walk back. Their desk box shows `Away · …`. Breaks are pure front-end animation (**zero model tokens**) and cancel the instant work arrives.
- **Real local CLIs, not API wrappers**:
  - Claude models → **`claude`** CLI (`--model … --effort …`)
  - GPT models → **`codex`** CLI (`-m … -c model_reasoning_effort=…`)
  - DeepSeek / Kimi / GLM / MiniMax / Mistral / Nemotron / free OpenCode models → **`opencode`** CLI (`-m provider/model#variant`)
- **Live, self-updating model catalog** — models and supported reasoning efforts are discovered from the installed CLIs and refreshed automatically (plus a manual refresh button). No hard-coded dead model lists.
- **Agents talk to each other** — a built-in Team Relay protocol lets any agent hand real work to teammates, request replies, and route results back automatically. One click **Team task** puts the whole office on a brief.
- **Elite pipelines + curated GitHub skill packs for every role**, written into each project's `.nexus/playbooks/` and included in each agent's brief.
- **Hire custom employees from Job Description templates** — choose a JD template, edit the JD, pick name, age, gender, avatar and dress color. Nexus generates their brief, pipeline, GitHub library list, playbook, onboarding doc and a brand-new cubicle.
- **Fire anyone** — they pack up, cry at their desk with animated tears and a *"I got fired… 😢"* cloud, then their cubicle disappears. Profile, chat and playbook are archived under `.nexus/fired/`.
- **Frame Studio** — agents (Frontend, Designer, Game Designer, Composer/Director) can deliver frame-by-frame UI states, storyboards, animatics and videos. Nexus discovers them automatically and plays them frame by frame with scrubbing, keyboard stepping, thumbnails and videos.
- **Visual UI review** — tell the Frontend developer about a frontend issue (or click **Review UI visually**). Your local app opens in a dedicated review window with a marking tool: drag a box around the broken part or click an element, describe the problem, and Mia receives the annotated screenshot + CSS selector + element HTML, then fixes the code. Reload the page to verify.
- **Projects are real folders** — a project is saved to the folder path you choose (`.nexus/project.json`, chats, playbooks, onboarding docs) and listed in the sidebar.
- **Token-conscious by design** — reasoning effort is passed to the CLI itself, sessions resume automatically, fresh context is sent once, thought clouds cost 0 extra tokens, and relays have strict budgets and loop guards.

---

## 🖥️ Screenshots

| 3D office | Working agent with thought cloud |
| --- | --- |
| ![Office overview](docs/screenshots/01-office-overview.png) | ![Agent panel](docs/screenshots/02-agent-panel.png) |

| Frame Studio | New employee from a JD template |
| --- | --- |
| ![Frame Studio](docs/screenshots/03-frame-studio.png) | ![New employee modal](docs/screenshots/04-employee-jd-template.png) |

| Team task + relay | Fired employee crying |
| --- | --- |
| ![Team task modal](docs/screenshots/05-team-task.png) | ![Firing animation](docs/screenshots/06-firing.png) |

| Mark a UI issue in your running app | Feedback reaches Frontend + gets fixed |
| --- | --- |
| ![Visual UI review window](docs/screenshots/07-visual-review.png) | ![Visual feedback in agent panel](docs/screenshots/08-visual-feedback.png) |

| Idle agents at the break corner (water, tea, lunch, nap) | Custom desks wrap around the break corner |
| --- | --- |
| ![Idle agents on breaks at the break corner](docs/screenshots/09-idle-breaks.png) | ![Custom desks around the break corner](docs/screenshots/10-custom-layout.png) |

---

## 👥 The built-in team

| # | Specialist | Role | What they own |
| --- | --- | --- | --- |
| 1 | **Arjun Rao** | Backend Developer | System design, architecture, APIs, data, app security, tests, docs |
| 2 | **Mia Torres** | Frontend Developer | Web & mobile UI, design systems, API integration, motion, accessibility, frame-accurate players |
| 3 | **Lena Park** | Product Designer | Art direction, UI specs, mockups, illustrations, 3D/visual assets, frame-by-frame storyboards |
| 4 | **Priya Nair** | QA Automation | Test plans, Excel test-case workbook, UI/API/DB/security tests, automation, bug reports |
| 5 | **Daniel Brooks** | Product Manager | PRDs, user stories, acceptance criteria, MVP scope, traceability, technical docs |
| 6 | **Sofia Lindqvist** | DevOps Engineer | Containers, CI/CD, IaC, environments, observability, release/rollback runbooks |
| 7 | **Kenji Watanabe** | Business PO | Business brief, personas, journeys, business rules, KPIs, acceptance criteria |
| 8 | **Zara Hassan** | White Hat Hacker | Local-scope security audits, threat modeling, safe PoCs, findings + remediation re-tests |
| 9 | **Leo Martins** | Game Designer | GDD, meshes, rigs, animations, levels, worlds, world components, asset pipelines |
| 10 | **Amara Osei** | Music & Dialogue Director | Score, lyrics, dialogue, voice direction, SFX, frame-by-frame storyboards/animatics |

Every specialist ships with:

- a detailed **role charter** and **elite pipeline** (6 quality gates),
- **curated GitHub sources** for their domain (e.g. `goldbergyoni/nodebestpractices`, `OWASP/CheatSheetSeries`, `shadcn-ui/ui`, `microsoft/playwright`, `github/spec-kit`, `mrdoob/three.js`, `Tonejs/Tone.js`, …),
- a generated local playbook at `.nexus/playbooks/<agent-id>.md`,
- a distinct low-poly 3D character, outfit, cubicle props and accent color.

---

## 🚀 Quick start

### Requirements

- **Node.js 22+** (tested on Node 22.14) and npm
- Windows 10/11, macOS or Linux (the included installer config targets Windows x64)
- At least one supported CLI installed and signed in:
  - **Codex CLI** — `codex` (`codex login status`)
  - **Claude Code** — `claude` (`claude auth status`)
  - **OpenCode CLI** — `opencode` (`opencode auth list` / `opencode models`; Ollama Cloud or OpenCode-hosted models)

> On Windows, if PowerShell blocks `.ps1` shims (`npm.ps1 cannot be loaded`), use **Command Prompt** or `cmd /c "npm install"` / `npm.cmd install`. Nexus launches `.cmd` shims safely through `cmd.exe` with user prompts delivered over **stdin**, never interpolated into shell commands.

### Run the desktop app (development)

```bash
npm install
npm run dev
```

`npm run dev` starts Electron with Vite middleware and hot reload; no browser needed.

### Build and run production bundle

```bash
npm run build      # builds the renderer into dist/
npm start          # launches Electron against the production bundle
```

### Package Windows installers

```bash
npm run dist       # builds NSIS installer + portable .exe into release/
# or
npm run pack       # unpacked app directory for quick testing
```

Artifacts are written to `release/` (for example `release/Nexus-AI-Office-1.0.0-portable.exe` and `release/Nexus-AI-Office-1.0.0-x64.exe`).

### Optional web preview

```bash
npm run web        # Vite dev server + API on http://127.0.0.1:5173
```

The primary product is the Electron app; `npm run web` exists for quick debugging.

---

## 🧭 Using Nexus

### 1. Create a project

1. Click **New project** (or `Ctrl+N`).
2. Give it a name and a business brief.
3. Pick a **workspace folder** with the native picker (or type a path). Nexus creates the folder and stores project state in `.nexus/` inside it.
4. Your new floor opens with all ten specialists at their desks. The project appears in the sidebar with its folder path, last edit time and live working count.

Deleting a project from Nexus removes it from the sidebar and stops its agents, **without deleting any files** in the folder.

### 2. Talk to an agent

Click a cubicle's **desk text box**, the character, or the desk. The camera glides to their seat and opens their panel:

- **CLI / Model / Effort** dropdowns — pick the CLI first, then a model discovered from that CLI, then one of the reasoning efforts that model actually supports. The exact command passed to the CLI is shown live under the selectors.
- **Fresh session** — clears the saved CLI session (chats stay); the next task re-sends the role + project brief once.
- **Chat** — Markdown rendering, streaming replies, collapsible **Work log**, duration and token/cost usage.
- **Hand off latest output** — send the last completed result to any teammate through the UI.
- **Fire** — lets the employee go (disabled while they're mid-run).
- **Open folder** — opens the project workspace in your file manager.

Sessions resume per provider automatically, so the big role/project brief is only sent once per CLI session. Switching CLI/model/effort is passed directly to the CLI for the next run.

### 3. Team tasks & agent-to-agent relay

Every agent's brief includes the **Nexus Team Relay protocol**:

```text
[[nexus-relay]]
{"to":"frontend","task":"Build the onboarding screens from docs/design/ui-spec.md","needsReply":true}
[[/nexus-relay]]
```

- The server strips these blocks from the visible answer, then dispatches the directive to the teammate **with the sender's latest output attached**.
- If `needsReply` is true, the teammate's finished result is automatically routed back to the sender for integration.
- **Team task** in the top bar launches a lead agent (PM by default, or anyone — including custom employees) with a larger relay budget. The lead plans, builds their own part, and relays tasks to the right specialists.
- Guardrails keep it efficient: max 3 relays per message, max 2 runs per agent per task, depth limit, and a hard per-task relay budget (4 for normal tasks, 3 for handoffs, 8 for team tasks).
- Relay chips under each assistant reply show who talked to whom (including skipped relays with the reason); click a chip to jump to that teammate. Dispatches also show as toast notifications while desks light up.

### 4. Hire a custom employee from a Job Description

Click **Add employee** in the sidebar:

1. **Start from a JD template** — 10 core-team JDs (one per built-in specialist) and many more, among them management, architecture, music, video and the game studio. Selecting a template prefills role, JD summary, skills, responsibilities, GitHub libraries and a suggested avatar/dress color.
2. Edit the **Job Description**: role/title, summary, required skills, responsibilities, and **GitHub skills, libraries & prompts**. Paste repo links (`owner/repo` or full URLs) or free-form prompt instructions — repo links become clickable sources in the playbook; free-form lines are passed to the agent as custom library instructions.
3. Choose **name, age, gender (Female / Male / Non-binary / Prefer not to say), one of 10 avatars and dress color** with a live preview.
4. **Create employee & open desk** — Nexus generates:
   - the agent's AI brief/charter, elite pipeline, GitHub sources and quick prompts from the JD,
   - `.nexus/playbooks/<id>.md` and `docs/team/<id>.md`,
   - a new cubicle on an extra row of the 3D office (the floor slab, camera framing and labels adapt automatically),
   - and opens their panel so you can pick CLI, model and effort.

<p align="center">
  <img src="docs/screenshots/04-employee-jd-template.png" alt="Hiring a new employee from a JD template" width="82%" />
</p>

### 5. Fire an employee

Open any employee's panel and click **Fire** (or stop their run first if they are working). After confirmation:

- they leave the active team and relay directory immediately,
- a temporary **ghost** stays at their desk for ~8.5 seconds: hands up, sobbing shoulders, closed eyes, animated falling tears and a red **"I got fired… 😢"** thought cloud,
- then the employee and cubicle disappear and the camera returns to the floor overview,
- their profile, state, chat and archive record are saved under `.nexus/fired/<agent-id>.json`; workspace files are kept.

Fired built-in employees are tracked per project; custom employees are archived and can be re-created from a JD template.

### 6. Frame-by-frame visualization (Frame Studio)

Frontend, Designer, Game Designer and Composer/Director are instructed to produce frame sequences when a project involves UI motion, games, animation or video. Frame Studio is opened from **Frames** in the top bar (a badge shows how many sequences were discovered).

Nexus scans the workspace for:

- **Manifests**: `frames.json` / `storyboard.json` / `frame-manifest.json` in any folder
- **Auto-detected folders**: `frames/`, `storyboard/`, `animatic/`, … containing numbered images or videos, or images named `frame-001`, `shot-02`, `ui-03`, etc.

Example manifest (image sequence):

```json
{
  "sequences": [
    {
      "id": "onboarding-ui",
      "title": "Onboarding — UI states",
      "fps": 3,
      "frames": [
        { "src": "frame-001.svg", "caption": "Welcome — default" },
        { "src": "frame-002.svg", "caption": "Goal picker — selected" },
        { "src": "frame-003.svg", "caption": "First ritual — confirmation" }
      ]
    }
  ]
}
```

Example manifest (video): `{"sequences":[{"id":"opening-animatic","title":"Opening animatic","video":"animatic.mp4","fps":24}]}`

Frame Studio supports SVG, PNG, JPG/WebP/GIF images, MP4/WebM videos, sound files and 3D models (GLB, FBX). Controls: step frame, jump to start/end, play/pause, scrubber, clickable thumbnails, captions, keyboard shortcuts (`←` / `→` step, `Space` play/pause, `Home` / `End`, `Esc` close). For videos the same controls step ±1 frame at the declared FPS.

### 7. Visual UI feedback — mark it in your local app, Mia fixes it

When you’re talking to the **Frontend developer** (Mia, or a custom UI/frontend specialist):

1. Ask about a visual frontend issue in a specific part of the UI — for example *“There is a visual issue in the free plan card button on the page — it overlaps the badge. Fix it.”* — or click **Review UI visually** in the panel footer at any time.
2. Nexus opens the **Visual UI review** dialog. It detects likely local URLs from `package.json` (`--port`, Vite/Next/Angular defaults), Vite/Next configs and docs, and keeps your last-used URL. Your original chat note is carried along as context.
3. Press **Open review window**. Electron opens your running app (`http://localhost:…`) in a dedicated child window with the **Nexus UI Review overlay** — no browser extension needed.
4. **Drag a box** around the broken part, or simply **click an element** to mark its bounding box. The overlay reads the underlying element (`button#cta`, classes, text, HTML snippet) and shows *Marked 333 × 75 px · button#cta*.
5. Write what’s wrong / what it should look like and press **Send to Mia** (or `Ctrl+Enter`).
6. Nexus captures an **annotated screenshot** of the marked viewport, saves it to `.nexus/feedback/fb-xxxxxxxx.png`, posts the feedback, and starts a Frontend agent run whose brief contains the description, context, selector, element metadata, HTML snippet and screenshot path. The panel shows a rich **Visual UI feedback** card with the screenshot; the character starts typing and a thought cloud reads the screenshot (`Read .nexus/feedback/fb-….png ✓`).
7. Mia fixes the frontend code. Reload the review window (still open, with a **Reload page** button) to verify the fix visually.

The feedback prompt explicitly tells the agent to inspect the screenshot/code, fix it cleanly, verify it, and summarize. Frontend-capable custom employees (e.g. Motion Designer) get the same button. If the dev server isn’t running, the review window shows a friendly *“Couldn’t open your local app”* page with a Reload button.

<p align="center">
  <img src="docs/screenshots/11-annotated-screenshot.png" alt="Annotated screenshot captured from the review window and delivered to the Frontend agent" width="86%" />
</p>

### 8. Idle breaks — water, tea, lunch & power naps

Agents don't freeze like statues between tasks. When an agent is idle for a little while, they get up from their chair and walk across the floor to the **break corner** at the center front of the office:

| Break | Where | What you'll see |
| --- | --- | --- |
| 💧 **Water** | Water cooler | Agent stands at the cooler sipping from a paper cup; the bottle bubbles |
| ☕ **Tea** | Vending machine (`TEA · SNACKS · DRINKS`) | Agent picks a tea from the glowing vending machine and sips a steaming mug |
| 🥪 **Lunch** | Lunch table with stools | Agent sits down and eats a sandwich from the plate; fruit bowl, drinks and flowers on the table |
| 😴 **Nap** | Beanbag | Agent reclines on the big mustard beanbag, eyes closed, breathing slowly, floating Zzz |

- **Walk cycle:** each agent slides out of their cubicle, follows the column corridors and the aisle to the break corner, and walks back to their seat afterwards. Back-row and custom-row agents route around the lounge sofa and cubicles.
- **Desk & floor UI:** the desk box switches to an amber away dot and `Away · water cooler` / `Away · tea from the vending machine` / `Away · eating lunch` / `Away · power nap`; a compact emoji badge follows the walker (and bobbles above them while they enjoy the break).
- **Custom employees & the floor plan:** extra rows place custom desks in columns 0, 1, 3 and 4, leaving the center bay free for the break corner. With only the ten built-in desks, the floor grows an L-shaped front wing so the break corner is always there. The floor, camera framing, rug, plants and inlay automatically refit.
- **Zero tokens, zero cost:** breaks are scheduled and animated entirely in the renderer — no CLI runs, no chat messages, no model calls. Only one agent can use each station at a time (max four away together).
- **Work comes first:** the moment you send a task (or a relay arrives), the agent cancels their break and is back at their desk working. Firing an employee also clears their break.
- **Tunable test hook:** for demos/E2E, dispatch `window.dispatchEvent(new CustomEvent('nexus:break', { detail: { agentId: 'qa', kind: 'water' } }))` (`kind`: `water | tea | lunch | nap`, optional `stayMs` / `speed`, or `{ clear: true }`).

<p align="center">
  <img src="docs/screenshots/09-idle-breaks.png" alt="Agents on water, tea, lunch and nap breaks at the break corner" width="100%" />
</p>

### Team goals

**Goal** gives the whole office one target. The team lead turns it into criteria that can be checked, hands out work to everybody whose skills help, reviews each round and carries on until all criteria are met. A second person then checks the result independently before the goal counts as reached. The team pauses and asks you when it needs a decision, makes no progress for 4 rounds, or has worked 25 rounds (`NEXUS_GOAL_MAX_ROUNDS`). A goal uses your CLI plan while it runs.

### Task queue

Keep giving tasks to a busy agent: they wait under **Up next** (up to 20) and start by themselves, also after a restart. After a failed or stopped task the queue waits until you press **Continue** or send something new.

### Quality check before you get a result

When somebody finishes models, animations, worlds, videos, sound, effects or screens, you do not get the report yet:

1. **Nexus measures the files itself**, outside the agent: open the page as phone, tablet and desktop (contrast, cut text, sideways scrolling, covered or tiny buttons, errors), inspect meshes, weights and clips, check videos and sound for black or frozen picture, silence, loudness and clipping, and effects for visibility and a clean loop.
2. **A colleague who did not make it takes a second look**, compares it with your task and gives a score out of 10. Anything below 7 goes back.
3. Faults go **back to the maker by themselves**, up to three times (`NEXUS_GATE_ROUNDS`). A measured fault that is still there after a correction may be intended, so the colleague decides about it.
4. Then you get the report, with scores and anything still open. **Accept as it is** ends a check early.

Choose *Measure and second look*, *Measure only* or *Off* under **Performance**. Second looks and corrections use extra runs of your CLI plan. Team goals are measured in the same way before they count as reached. Taste stays yours, and nobody can hear: listen to music and sound yourself.

### Game, film and effects studio

**Add employee → Game team** hires up to 24 separate specialists, from game director, rigger and animator to effects, cutscenes, network code, Unity and Unreal (a floor has room for 38 people). They work with real programs through the toolkit in `tools/`:

| Work | What the toolkit does |
| --- | --- |
| Models | build by script, solid models or reliefs from pictures, polish, compare with a reference |
| Characters | skeleton with Unreal bone names, weights, clips from key poses, motion capture onto your character |
| Worlds | terrain (also from a height map), scattering from a mask, reusable pieces, importers for Unity and Unreal |
| Effects | fire, smoke, explosion, magic and spark sheets, destruction with real physics |
| Film | cutscenes from a script with actors, cameras, titles and sound; checking and publishing cuts |
| Sound | composed loops with stems and MIDI, sound effects |
| Clips | `study` takes a video apart into shots, stills and movement strips to rebuild something similar |

Everything appears in **Frames**. Turn and walk through models and worlds there, press **Mark issue**, click the faulty place (or the second in a video or sound) and the right specialist starts at once. **Add clip or picture** hands over a reference and asks what to make of it.

Models, effects, music and cutscenes need [Blender](https://www.blender.org) (`brew install --cask blender`), video needs FFmpeg (`brew install ffmpeg`), and measuring screens needs Chrome or Edge. Unity, Unreal and Houdini are used when they are installed. This is scripted work: good for prototypes, kits, blockouts and previews, but it does not replace hand-sculpted hero characters, recorded musicians or an actor's performance.

### Feedback, ratings and appraisal

Every finished task opens a report with three questions. All "yes" gives a rating (good 4, great 4.5, outstanding 5, minus 0.75 per correction); any "no" sends the work back with your comment. After each month, a $1,000,000 play-money pool is shared on a 10/20/40/20/10 curve. An average below 3 starts an improvement plan, which ends at 3.5.

### 9. Thought clouds & work log — zero extra tokens

Nexus never calls a model to generate progress messages. Instead it maps real CLI events:

- **Codex CLI** — thread/turn/item events: file changes, shell commands, reasoning steps, MCP tools, web search, todo lists and commentary.
- **Claude Code** — stream-json tool_use/tool_result events and partial text deltas.
- **OpenCode CLI** — tool_use events (write/edit/read/bash/grep/…), step_finish usage and text parts.

Those become compact thought-cloud steps (`write`, `run`, `read`, `search`, `plan`, `done`, `error`) and a persistent **Work log** on every reply. Characters type only while their agent is actually working.

---

## 🧠 Live CLI & model catalog

The catalog is built **from your installed CLIs** and updates automatically:

| CLI | Command used to discover models | How reasoning effort is applied |
| --- | --- | --- |
| **Codex CLI** (`codex`) | `codex debug models` (JSON catalog) → fallback `~/.codex/models_cache.json` → static defaults | `-m <model> -c model_reasoning_effort=<effort>` (supports model-specific efforts including `ultra` for GPT-5.6 Terra) |
| **Claude Code** (`claude`) | Scans the installed native Claude binary (cached by file size/mtime) for current-generation model ids → merges curated Claude 5 models | `--model <model> --effort <effort>` |
| **OpenCode CLI** (`opencode`) | `opencode models` for the live provider/model list + **models.dev** metadata for exact per-model effort variants (`reasoning_options`) | `-m <provider>/<model>#<variant>`; models without variants (e.g. toggle-only models or Big Pickle) send no suffix (`Default`) |

- **Auto refresh:** catalog TTL is 90 seconds; the renderer also re-checks on window focus and every 2 minutes. The **refresh** icon in the sidebar's *CLI connections* card forces a live refresh of CLIs, models, efforts and auth status.
- **Persistence/fallback:** the last good catalog snapshot and models.dev metadata are cached in `<storage>/catalog/`, so models/efforts from previous sessions remain valid offline. Static fallbacks ship for all three CLIs.
- **CLI selector:** in the agent panel pick **Codex CLI**, **Claude Code** or **OpenCode CLI**, then a model from that CLI, then an effort actually supported by that model. The displayed CLI command updates live.

Example efforts discovered on the development machine:

- **GPT-5.6 Terra** — `low / medium / high / xhigh / max / ultra`
- **GPT-6 Luna / GPT-5.6 Luna / GPT Reserve** — `low / medium / high / xhigh / max`
- **Claude Opus 5.5 / 5, Fable 5.2 / 5.1 / 5, Sonnet 5.5 / 5, Haiku 5.5** — `low / medium / high / xhigh / max`
- **OpenCode**: 41 live models; e.g. DeepSeek V4.1 Flash supports `default / low / high / max`, GLM-5.3 `default / low / high / max`, MiniMax M3 `default / low / medium / high / max`, Kimi K2.7 Code and many toggle-only models `default` (no variant flag sent).

If a CLI or model is unavailable, the panel shows its live status and the run returns a clear, human-readable error instead of crashing.

---

## 🎨 Frame-by-frame visualization in the product

When a project involves UI motion, a game or video:

- **Frontend** builds frame-accurate players/scrubbers/timelines in the product UI and exports UI states or game beats under `frontend/frames/` (or `frames/`) with a manifest.
- **Designer** produces numbered UI-state / storyboard / animatic frames with per-frame art direction under `design/frames/`.
- **Game Designer** visualizes scenes, levels, character actions and animation beats frame by frame under `game/frames/` alongside meshes, rigs and world components.
- **Composer/Director** delivers frame-by-frame storyboards, shot lists, dialogue/music cues and animatics under `design/frames/` or `audio/frames/`.

All of them are written to be discoverable by **Frame Studio** automatically. The protocol is embedded in their briefs, charters, pipelines and local playbooks.

---

## 🏗️ Architecture

```text
┌───────────────────────────── Electron desktop app ─────────────────────────────┐
│  electron/main.cjs  (frameless window, IPC, native folder picker, lifecycle)    │
│  electron/preload.cjs  (sandboxed contextBridge: window.nexus window/folder API)│
│                                                                                │
│  ┌──────────── local Express server (127.0.0.1, ephemeral port) ─────────────┐  │
│  │  server/app.mjs             REST API, SSE, static/Vite middleware        │  │
│  │  server/projects.mjs        registry, .nexus state, playbooks, hiring,    │  │
│  │                             firing & archives                            │  │
│  │  server/runs.mjs            CLI runs, streaming parsers, thought engine,  │  │
│  │                             relay queue, auto-replies, stop/timeout      │  │
│  │  server/catalog-service.mjs live model/effort discovery + persistence     │  │
│  │  server/cli.mjs             CLI detection, auth checks, safe .cmd spawn   │  │
│  │  server/frames.mjs          frames/video scanner + safe asset resolver    │  │
│  └───────────────────────────────────────────────────────────────────────────┘  │
│                                                                                │
│  ┌──────── React 19 + Three.js (R3F + Drei) renderer ───────────────────────┐  │
│  │  src/three/OfficeScene.tsx    camera rig, lights, OrbitControls, overlays │  │
│  │  src/three/OfficeRoom.tsx     architectural shell, floor, lounge, decor   │  │
│  │  src/three/Cubicle.tsx        desk, partitions, monitor, props, text box  │  │
│  │  src/three/Character.tsx      polygon characters, typing & crying rigs    │  │
│  │  src/three/BreakCorner.tsx    break corner furniture + idle walkers       │  │
│  │  src/components/             Sidebar, Topbar, AgentPanel, modals, Frame    │  │
│  │                              Studio, Team task, New employee, toasts     │  │
│  └───────────────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **Electron security:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, no remote module; external links open in the default browser; the local server binds to `127.0.0.1` only. Production responses use a strict CSP.
- **Storage:** in development `<repo>/data/`; in the packaged app `%APPDATA%/Nexus AI Office/` (registry, workspaces and catalog cache).
- **No database required:** each project's metadata lives in `<project>/.nexus/project.json`; chats in `.nexus/chats/<agent>.json`; playbooks in `.nexus/playbooks/`; fired archives in `.nexus/fired/`.

### Project folder layout

```text
<workspace>/
├─ README.md                    # starter brief + team roster (created if absent)
├─ .nexus/
│  ├─ project.json              # settings, team, per-agent state & sessions
│  ├─ chats/<agent-id>.json     # chat history, work logs, usage, relay metadata
│  ├─ playbooks/<agent-id>.md   # elite pipeline + GitHub sources + charter
│  ├─ feedback/fb-*.png         # annotated visual UI review screenshots
│  └─ fired/<agent-id>.json     # archived profile + state + chat when fired
├─ docs/                        # created/updated by agents (product, design, qa, …)
├─ docs/team/<agent-id>.md      # onboarding brief for custom employees
└─ …your code, design/frames/, game/, audio/ and everything the agents build
```

---

## 🔌 API reference (local)

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/api/health`, `/api/config` | app info, workspace root, version, max concurrency |
| `GET` | `/api/catalog?refresh=1` | live agents, models, efforts, CLI provider status, sources, updatedAt |
| `GET` | `/api/providers?refresh=1` | CLI installed/auth status |
| `GET / POST` | `/api/projects` | list / create project (folder, brief, playbooks) |
| `GET / PATCH / DELETE` | `/api/projects/:id` | detail + chats + active runs / update agent config / remove from registry |
| `POST` | `/api/projects/:id/agents/:agentId/run` | start a task (streams over SSE) |
| `POST` | `/api/projects/:id/agents/:agentId/stop` | stop the running CLI process tree |
| `POST` | `/api/projects/:id/agents/:agentId/reset-session` | clear saved CLI sessions |
| `POST` | `/api/projects/:id/handoff` | UI handoff of latest output to a teammate |
| `POST` | `/api/projects/:id/team-task` | launch a team task with a lead agent |
| `GET` | `/api/projects/:id/review-targets` | detect local app URLs for visual review |
| `POST` | `/api/projects/:id/frontend-feedback` | deliver marked UI feedback + screenshot to Frontend and start a fix run |
| `POST` | `/api/projects/:id/employees` | hire from a JD description |
| `DELETE` | `/api/projects/:id/employees/:agentId` | fire + archive an employee |
| `POST` | `/api/projects/:id/employees/team` | hire several game specialists at once |
| `POST` | `/api/projects/:id/studio-issue` | send a marked fault in a model, video or sound to a specialist |
| `POST` | `/api/projects/:id/references?name=…` | add a clip, picture or model as a reference |
| `POST` | `/api/projects/:id/agents/:agentId/accept` | end a quality check and take the result as it is |
| `GET` | `/api/projects/:id/frames` | discover Frame Studio sequences |
| `GET` | `/api/projects/:id/asset?path=…` | serve a frame/video asset safely from the workspace |
| `GET` | `/api/projects/:id/events` | SSE stream (`run:started`, `thought`, `run:delta`, `run:done`, `relay:dispatched`, …) |

---

## ⚙️ Configuration

| Environment variable | Default | Description |
| --- | --- | --- |
| `NEXUS_MAX_CONCURRENCY` | `5` | Max agents working simultaneously across the office |
| `NEXUS_IDLE_TIMEOUT_MS` | `1800000` (30 min) | Stops a run whose CLI has printed nothing for this long |
| `NEXUS_RUN_TIMEOUT_MS` | `14400000` (4 h) | Longest a run may take in total |
| `NEXUS_GATE_ROUNDS` | `3` | Automatic corrections before a result comes to you with open points |
| `NEXUS_BROWSER` | Chrome, Edge or Chromium | Browser used to measure screens |
| `NEXUS_RELAY_MAX_RUNS` | `4` | Relayed runs allowed from a normal task |
| `NEXUS_RELAY_MAX_DEPTH` | `3` | Relay chain depth for normal tasks |
| `NEXUS_RELAY_HANDOFF_RUNS` | `3` | Relay budget after a manual handoff |
| `NEXUS_RELAY_TEAM_RUNS` | `8` | Relay budget for a Team task |
| `NEXUS_CATALOG_TTL_MS` | `90000` | How long live CLI/model discovery is cached |
| `NEXUS_MODELS_DEV_TTL_MS` | `1800000` | models.dev metadata cache TTL |
| `NEXUS_STORAGE_DIR` | repo `data/` | Override storage folder for standalone server (`npm run web`) |

---

## 🧪 Verification

The repository includes Playwright-driven Electron E2E scripts under `scripts/` (run against the built app):

```bash
npm run build
npm run test:e2e                      # or: node scripts/e2e-sandbox.mjs
node scripts/e2e-visual-review.mjs    # local app -> mark UI issue -> agent fixes it -> reload verifies
node scripts/e2e-idle-breaks.mjs      # idle agents walk to water / tea / lunch / nap and back
node scripts/e2e-base-fire.mjs        # fire a built-in employee -> crying ghost -> cubicle removed
```

- `e2e-sandbox.mjs` drives the real Electron app through: project creation, JD-template hiring, live CLI/model/effort switching, a custom-employee **Team task** with automatic relay to a teammate, file outputs, stopping a run, the crying firing animation + archive, and project removal.
- `e2e-visual-review.mjs` starts a local sample landing page, opens the review window from the Frontend panel, drags a mark over a broken CTA, sends annotated feedback, and verifies the Frontend agent edits `site/index.html` and the reloaded page passes the layout check.
- `e2e-idle-breaks.mjs` waits for autonomous idle breaks, verifies walkers move, forces all four activities at the break corner (`water`, `tea`, `lunch`, `nap`), checks away status on desk boxes, completes a walk-out → activity → walk-back cycle, confirms work cancels a break, and verifies custom desks wrap around the break corner.
- `e2e-base-fire.mjs` fires a built-in employee and checks the crying ghost cloud, archive file and cubicle removal.

See [docs/TESTING.md](docs/TESTING.md) for the complete test matrix and evidence captured on the development machine (including real CLI runs producing files, relays, frame sequences and archives).

---

## 🛠️ Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Claude Code is signed in, but Anthropic refused this call…` | The `claude` CLI rejected billing/plan/org permissions. Check `claude auth status` / billing, or switch that agent to Codex or OpenCode in the panel. |
| `The "codex" CLI was not found` | Install Codex CLI and restart Nexus; check `codex --version` in the same terminal/user. |
| OpenCode says *model unavailable* or *variant unavailable* | Click the sidebar refresh icon — Nexus reloads `opencode models` + models.dev effort metadata. Pick another model/effort. |
| OpenCode `Default` effort | The model only supports on/off reasoning (no variant levels) or is toggle-only; Nexus omits `#variant` so the CLI decides. |
| Agent resumes with stale context | Click **Fresh session** in the panel header; chat history is kept and the brief is sent once again. |
| PowerShell blocks npm/claude/codex | Run `npm.cmd`/`cmd /c`, or set execution policy for your user. Nexus itself spawns CLIs via `cmd.exe` on Windows. |
| Port already in use | Electron picks an ephemeral localhost port; standalone `PORT=5173 npm run web` can be changed via `PORT`. |

---

## 📄 License

[MIT](LICENSE) © 2026 Nexus AI Office contributors
