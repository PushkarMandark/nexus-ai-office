# Nexus — End-to-End Test Report

Verified on **22 Dec 2026** against the built Electron desktop app on Windows (Node 22.14, Electron 45.8.2, React 19, Three.js 0.188, Vite 8). Every suite drives the real packaged-style Electron app (real local server, real SSE, real files on disk, real CLI processes where noted) — no UI mocks.

Test environment CLIs:

| CLI | Version | Auth detected |
| --- | --- | --- |
| Codex CLI | `codex-cli 0.155.1` | Logged in using ChatGPT |
| Claude Code | `2.1.347` | Signed in (Anthropic org rejected a live call with a billing 403 — surfaced as a friendly error in chat) |
| OpenCode CLI | `v2.0.19` | Ollama Cloud stored (DeepSeek V4.1 Flash 1214) |

## Results at a glance

| Suite | Command | Result | Raw log |
| --- | --- | --- | --- |
| Sandbox E2E (hiring, live catalog, team relay, stop, firing, cleanup) | `node scripts/e2e-sandbox.mjs` | **25 / 25 PASS** | [`testing/e2e-sandbox.log`](testing/e2e-sandbox.log) |
| Idle breaks E2E (walk → water / tea / lunch / nap → walk back) | `node scripts/e2e-idle-breaks.mjs` | **18 / 18 PASS** | [`testing/e2e-idle-breaks.log`](testing/e2e-idle-breaks.log) |
| Super office E2E (gated pipelines, night mode, kitchen/TT/games, 360° UI, secure approvals) | `node scripts/e2e-super-office.mjs` | **17 / 17 PASS** | [`testing/e2e-super-office.log`](testing/e2e-super-office.log) |
| Visual UI review E2E (local app → mark → fix → reload) | `node scripts/e2e-visual-review.mjs` | **15 / 15 PASS** | [`testing/e2e-visual-review.log`](testing/e2e-visual-review.log) |
| Built-in firing E2E | `node scripts/e2e-base-fire.mjs` | **6 / 6 PASS** | [`testing/e2e-base-fire.log`](testing/e2e-base-fire.log) |
| Unit tests — gates, mesh gate, approvals (real server + stub CLI) | `node --test test/gates.test.mjs test/approvals.test.mjs` | **7 / 7 PASS** | — |
| TypeScript | `npx tsc --noEmit` | **PASS** — 0 errors | — |
| Renderer build | `npm run build` | **PASS** — Vite 8 production bundle | — |
| Windows packaging | `npm run pack` / `npm run dist` | **PASS** — NSIS installer + portable `.exe` + unpacked app | — |
| Packaged-app smoke | launch `release/win-unpacked/Nexus AI Office.exe` | **PASS** — starter floor, 10 desks, 3D canvas, 0 page errors | — |

---

## 1. Sandbox E2E — `scripts/e2e-sandbox.mjs`

Command: `npm run build && node scripts/e2e-sandbox.mjs` · Raw log: [`testing/e2e-sandbox.log`](testing/e2e-sandbox.log)

| Area | Check | Result |
| --- | --- | --- |
| Projects | Create project from UI; sidebar lists both projects; folder + `.nexus/project.json` + `README.md` + 10 playbooks written | PASS |
| 3D office | New floor opens with 10 cubicles / desk text boxes | PASS |
| Live catalog | Discovers 53 models across 3 CLIs (4 Codex, 8 Claude, 41 OpenCode) | PASS |
| Efforts | Codex GPT-5.6 Terra exposes `ultra`; OpenCode efforts follow models.dev (DeepSeek `default/low/high/max`, Big Pickle `default` only) | PASS |
| JD templates | Picker lists all 65 role templates (10 core-team JDs + 31 specialist roles + 24 game/3D studio roles + placeholder = 66 options); every template maps to gated pipeline v4 (GATE_VERSION 4) | PASS |
| Employee hire | Selecting the Data Scientist JD prefills role, summary, skills, responsibilities & GitHub sources; creating generates role, panel, gated playbook (9 steps incl. revalidation loop + 4 sources), `docs/team/<id>.md`, stored JD fields, and an extra-row cubicle at **row 2, seat col 1** (beside the break corner) | PASS |
| CLI / model / effort | Switching to OpenCode prefills DeepSeek V4.1 Flash with valid default effort `high`, 41 model options, effort list `default/low/high/max`, live CLI preview `opencode run --auto -m …#high` → `#low` | PASS |
| Thought cloud | Cloud pops over the custom employee while working (`Workspace files scanned ✓ — moving on`) | PASS |
| Team task + relay | Team task modal led by custom employee **Rohan Das** (Data Scientist) → lead writes `docs/team/team-kickoff.md` and emits a relay directive → backend (Arjun, OpenCode low) is dispatched automatically, writes `docs/backend/kickoff-ack.md`, finishes (settled in 14 s) | PASS |
| Relay metadata | Lead user message kind `team`; assistant stores `relays[{to: backend, status: queued}]`; backend receives relay user message | PASS |
| Stop button | Clicking Stop on a running agent returns `POST …/stop → 200`, CLI process tree killed, assistant message status `stopped`, UI returns to Ready (custom employees now resolve through `agentOf`) | PASS |
| Firing (custom) | Confirm dialog explains archive; crying ghost (hands up, tears, `I got fired… 😢` cloud) with red fired label; active team updated; ghost + cubicle disappear after ~8.5 s | PASS |
| Fire archive | `.nexus/fired/custom-rohan-das-data-scientist.json` contains profile, state and full chat; workspace files are kept | PASS |
| Project delete | Remove via sidebar → removed from registry, active falls back to Lumen, folder & archive files remain | PASS |

---

## 2. Idle breaks E2E — `scripts/e2e-idle-breaks.mjs`

Command: `node scripts/e2e-idle-breaks.mjs` · Raw log: [`testing/e2e-idle-breaks.log`](testing/e2e-idle-breaks.log)

Runs on a fresh 10-agent floor (L-shaped front bay holding the break corner) and verifies the full idle-break simulation:

| # | Check | Result |
| --- | --- | --- |
| 1 | Disposable project created; fresh floor loads with 10 desk boxes and no extra row | PASS |
| 2 | Idle agents **autonomously** leave their desks for the break corner (first walker seen 4.7–5.3 s after load) | PASS |
| 3 | Walking badge actually moves across the floor (`30–34 px` in 0.9 s) | PASS |
| 4 | Desk box of an away agent shows `Away · …` (water cooler / tea from the vending machine / eating lunch / power nap) | PASS |
| 5 | Breaks produce **zero** chat messages and **zero** active runs (pure front-end, no model tokens) | PASS |
| 6 | All four activities run together at the break corner (`water`, `tea`, `lunch`, `nap`) | PASS |
| 7 | Each activity has its own bubble label (`Sipping cold water`, `Tea from the vending machine`, `Eating lunch`, `Taking a power nap`) | PASS |
| 8 | Away status on each desk box names the matching activity (Priya / Sofia / Zara / Leo) | PASS |
| 9 | All 10 desk boxes remain on the floor while agents are away (`labels=10 bubbles=4`) | PASS |
| 10 | Break badges cluster at the center-front break corner inside the stage viewport | PASS |
| 11 | Quick round trip: agent walks out, reaches the water cooler, desk box shows `Away · water cooler` | PASS |
| 12 | Agent walks back and sits down at the desk after the break (`away=false`, status restored) | PASS |
| 13 | Full break cycle produces no chat messages / CLI runs | PASS |
| 14 | Sending real work to an agent mid-break (`POST /agents/frontend/run → 202`, Mia on OpenCode low) cancels their break immediately: break bubble gone, desk label switches to working | PASS |
| 15 | Custom desks wrap around the break corner (first hire → row 2 col 1, second → row 2 col 3; center col 2 stays free) | PASS |
| 16 | Floor grows an extra row around the break corner for custom hires (`12` labels, `.has-extras`) | PASS |
| 17 | Custom employee beside the break corner walks over, eats lunch and shows `Away · eating lunch` | PASS |
| 18 | Test completes without page exceptions | PASS |

**What is being exercised**

- **Autonomous scheduler:** staggered idle timers (4.2–18 s for the first break, 14–40 s after returning), at most 4 agents away (one per station). The scheduler is entirely in `src/three/OfficeScene.tsx`.
- **Walkers:** `BreakCorner.tsx` animates a standing/walking rig for each away agent using sampled polyline paths from `layout.ts` (`buildBreakPath`): slide out of the cubicle → column corridor gap → aisle behind row 1 → break-corner walkway between the water cooler and vending machine → station. Back-row agents detour around the lounge sofa; custom-row agents (cols 0, 1, 3, 4) use the side gaps or the open center bay.
- **Activities:** water cooler (paper cup + bubbling bottle), vending machine (`TEA · SNACKS · DRINKS`, colored cans, lit keypad, steaming mug), lunch table (stool, sandwich, fruit bowl, drinks, flowers), nap beanbag (reclined character, eyes closed, slow breathing, 😴 badge).
- **Station art / UI:** compact emoji badges (`.break-bubble[data-kind][data-phase]`) follow each walker and bob while doing the activity; desk boxes get an amber away dot + `.is-away` styling; hover titles carry the full sentence. Screenshots: [`screenshots/09-idle-breaks.png`](screenshots/09-idle-breaks.png) and [`screenshots/10-custom-layout.png`](screenshots/10-custom-layout.png).
- **Extended activities (super office):** the same simulator also drives `snack` (cook at the kitchen hob, front-left strip), `tt` (up to two agents at the table-tennis table with a live rallying ball) and `game` (TV platformer + NEXUS ARCADE cabinet in the front-right game lounge). Away labels read `Away · cooking a snack in the kitchen` / `Away · playing table tennis` / `Away · playing video games` / `Away · playing arcade games`; the E2E away-status regex covers all eight activities. Screenshot: [`screenshots/13-kitchen-tt-games.png`](screenshots/13-kitchen-tt-games.png).
- **Deterministic test hook (no effect unless dispatched):**

  ```js
  // Force an activity (kind: water | tea | lunch | nap | snack | tt | game); optional stayMs / speed for quick cycles
  window.dispatchEvent(new CustomEvent('nexus:break', { detail: { agentId: 'qa', kind: 'water' } }));
  // Clear active breaks and pause automatic breaks for 2 minutes (used by docs/tests)
  window.dispatchEvent(new CustomEvent('nexus:break', { detail: { clear: true } }));
  ```

---

## 3. Super office E2E — `scripts/e2e-super-office.mjs`

Command: `npm run build && node scripts/e2e-super-office.mjs` · Raw log: [`testing/e2e-super-office.log`](testing/e2e-super-office.log)

Runs on a fresh disposable floor, switches to the Lumen demo for Frame Studio, then returns for the approval round-trips:

| # | Check | Result |
| --- | --- | --- |
| 1 | Disposable project created and loaded in the desktop app | PASS |
| 2 | All 10 built-in agents expose gated pipelines (7–8 gates each, pipeline steps match gates: backend 8, frontend 8, designer 7, qa 7, pm 7, devops 8, business-po 7, whitehat 7, game-designer 8, composer 7) | PASS |
| 3 | Game Designer carries the **mesh gate** + 360° turntable gate: 8 gates · 8 skills · 9 GitHub sources | PASS |
| 4 | **Lights off** toggle darkens scene & stage (`is-night`), `aria-pressed=true`; monitors-only glow screenshot `super-00-night.png` | PASS |
| 5 | Lights come back on when toggled off | PASS |
| 6 | Forced free-agent activities: 2 × `game`, 1 × `snack`, 2 × `tt` run together (`game,game,snack,tt,tt`) | PASS |
| 7 | New activities show named away statuses and bubbles (cooking a snack in the kitchen / playing table tennis / playing arcade games & video games) | PASS |
| 8 | Frame Studio **360° UI** wraps the Lumen frame onto 13 curved 3D slices with HUD `360° UI · yaw 13° · tilt -3°` | PASS |
| 9 | Dragging orbits the UI in real time (yaw 13° → 85°); screenshot `super-02-ui360.png` | PASS |
| 10 | Agent asks for a staging DB password via `[[nexus-approval]]`; block is stripped from visible chat and stored as pending approval (`password: Staging DB password`) | PASS |
| 11 | An **approval message bubble over the agent** shows the request + **Open terminal** button | PASS |
| 12 | Desk box shows `is-approval` and the top bar shows the `1 approval` chip | PASS |
| 13 | **Open terminal** opens the masked secure terminal (`type=password`) with title, prompt, why, Approve & Deny | PASS |
| 14 | Submitting the secret closes the modal and starts the continuation run (`Approved in secure terminal — secret provided privately. Continue.`); no secret in the message | PASS |
| 15 | Continuation run completes (`done`) and clears the pending approval | PASS |
| 16 | The secret (`St4ging-QA-Secret!`) is **not found** in any project/chat/log file on disk | PASS |
| 17 | Deny flow: `approval` kind has **no** password field; Deny records `Denied: Deploy to production` and the continuation completes with a safe-alternative reply | PASS |

Screenshots (run artifacts): `super-00-night.png`, `super-01-activities.png`, `super-02-ui360.png`, `super-03-approval-bubble.png`, `super-04-secure-terminal.png`, `super-05-after-approval.png`. Curated copies live in [`screenshots/12-night-mode.png`](screenshots/12-night-mode.png), [`screenshots/13-kitchen-tt-games.png`](screenshots/13-kitchen-tt-games.png), [`screenshots/14-ui-360.png`](screenshots/14-ui-360.png), [`screenshots/15-approval-bubble.png`](screenshots/15-approval-bubble.png), [`screenshots/16-secure-terminal.png`](screenshots/16-secure-terminal.png).

**What is being exercised**

- **Gated pipelines v4:** `shared/gates.js` defines `GATE_VERSION = 4`, 10 built-in agent gates (check + required proof each), 15 family gate sets, mesh checks, deploy gates, the universal revalidation loop and the approval guide. `shared/catalog.js` upgrades all built-in roles, extra roles and game/3D studio templates; the brief sent to every CLI includes `gateProtocolText(agent)` and existing sessions are refreshed once when `GATE_VERSION` changes.
- **Mesh gate:** `tools/nexus-mesh-check.mjs` (dependency-free GLB/glTF/OBJ/STL/FBX validator) is wired into `server/quality.mjs` for model deliverables; Blender inspection/motion checks augment it when Blender is installed.
- **Night mode:** persisted `lightsOff` state (`localStorage: nexus:lights-off`), night skyline windows, dimmed zone lights and per-cubicle monitor halos + accent `pointLight`s; game-lounge screens keep glowing.
- **360° UI:** `src/components/Ui360View.tsx` renders 13 CSS-3D slices on a 130° arc with live yaw/tilt HUD, pointer drag (yaw/tilt), wheel zoom, auto-sway and reset; toggled from Frame Studio's **360° UI** button (disabled for video frames).
- **Approvals:** `server/approvals.mjs` parses the protocol block + raw CLI prompts, keeps pending approvals on the project and an in-memory single-use secret vault (TTL 10 min). `POST /api/projects/:id/approvals/:approvalId/respond` approves/denies, queues a continuation prompt that never contains the secret, and injects the secret only via child env `NEXUS_APPROVAL_SECRET`. The report dialog is suppressed while a run waits for approval (fixed so it cannot cover the approval bubble/terminal in the desktop UI).

---

## 4. Visual UI review E2E — `scripts/e2e-visual-review.mjs`

Command: `node scripts/e2e-visual-review.mjs` · Raw log: [`testing/e2e-visual-review.log`](testing/e2e-visual-review.log)

Starts a local sample landing page for **Lumen — free for everyone** (no pricing, no login/sign-up/account screens, broken CTA overlapping the “No sign-up” pill) and drives the full loop in Electron:

| Step | Check | Result |
| --- | --- | --- |
| 1 | Frontend panel shows **Review UI visually** button | PASS |
| 2 | Sending *“There is a visual issue in the free plan card button on the page…”* automatically opens the **Visual UI review** modal instead of dispatching a blind message | PASS |
| 3 | Review targets auto-detected from `package.json` (`vite --port 3987` → `http://localhost:3987`) plus common Vite/Next/CRA defaults | PASS |
| 4 | Original chat note is carried into the modal as context | PASS |
| 5 | Dedicated Electron review window loads the local app with the Shadow-DOM marking overlay (`#nexus-review-host`) | PASS |
| 6 | Dragging a box around the broken button shows composer + selected element info: `Marked 333 × 75 px · button#cta` | PASS |
| 7 | Send enables after typing a description | PASS |
| 8 | Review window confirms **Feedback sent to Mia Torres ✓** with **Reload page** / **Close** | PASS |
| 9 | Main panel shows the **Visual UI feedback** card (annotated screenshot, description, `button#cta`, `333×75 px`, page title) | PASS |
| 10 | Frontend agent starts working; thought cloud shows `Read .nexus/feedback/fb-….png ✓ — moving on` | PASS |
| 11 | Annotated screenshot persisted to `.nexus/feedback/fb-<id>.png` (>10 KB PNG) and attached to the visual message | PASS |
| 12 | Agent (OpenCode DeepSeek V4.1 Flash, low) completes the fix run in **45 s** | PASS |
| 13 | Agent edits `site/index.html`; broken rule (`left:168px; top:-14px; white-space:nowrap`) removed | PASS |
| 14 | Reloaded review window: CTA no longer overflows the card (`leftGap: 31`, `rightOverflow: -31`, height 48) | PASS |
| 15 | Suite finishes 15/15 with no page exceptions | PASS |

Agent reply from the latest run:

> **Fixed the free plan card CTA on the Lumen landing page.** In `site/index.html`, `.cta-row` was a fixed-height box and `.broken-btn` was absolutely positioned at `left:168px; top:-14px; width:360px; white-space:nowrap`, pushing it over the “No sign-up” pill and past the card’s right edge. The CTA now sits in normal flow, wrapping cleanly inside the card.

Docs images: [`screenshots/07-visual-review.png`](screenshots/07-visual-review.png) (marking overlay), [`screenshots/11-annotated-screenshot.png`](screenshots/11-annotated-screenshot.png) (captured annotated screenshot), [`screenshots/08-visual-feedback.png`](screenshots/08-visual-feedback.png) (Mia’s completed fix in the panel).

---

## 5. Built-in firing E2E — `scripts/e2e-base-fire.mjs`

Command: `node scripts/e2e-base-fire.mjs` · Raw log: [`testing/e2e-base-fire.log`](testing/e2e-base-fire.log)

| Check | Result |
| --- | --- |
| Disposable project created | PASS |
| Fresh floor shows 10 built-in cubicles | PASS |
| Built-in employee panel (Kenji Watanabe) exposes **Fire** | PASS |
| Built-in removed from active team; crying ghost with `I got fired… 😢` cloud | PASS |
| Built-in firing archived under `.nexus/fired/business-po.json` | PASS |
| After the animation the cubicle disappears (9 remain, camera reframed) | PASS |

---

## 6. Relay + Frame Studio verification (OpenCode → Codex Designer → Frame Studio)

Earlier end-to-end run on the Lumen project (development log from the original relay verification):

```text
CLI PREVIEW: opencode run --auto -m ollama-cloud/deepseek-v4.1-flash:1214#low
RUN1 STARTED. working pill: 1 cloud: [ 'Visualizing the interface — checking specs…' ]
TOASTS: [ 'Mia ↪ Lena · Review docs/frontend/first-ui-notes.md and create a 3-frame onb…' ]
…
"relays": [{ "to": "designer", "toName": "Lena Park", "status": "queued", "kind": "relay" }]
frames: [{ "id": "onboarding-ui", "title": "Onboarding — calm first steps", "source": "manifest", "count": 3, "fps": 3 }]
FRAME STUDIO TEXT: … Onboarding — calm first steps · Frame 01 | Welcome — default with focused Begin action | 01 / 03 | 3 fps
RELAY SETTLE WAIT: 104 s
```

- OpenCode (Mia, Frontend) wrote `docs/frontend/first-ui-notes.md` and emitted a relay directive to the Designer.
- The relay auto-dispatched to Codex CLI (Lena, GPT-5.6 Luna low), which produced `design/frames/onboarding/frame-001.svg … frame-003.svg` + `frames.json`.
- Frame Studio discovered the manifest, played the 3-frame sequence, and displayed frame captions, thumbnails, scrubber, counter and keyboard controls. Screenshot: [`screenshots/03-frame-studio.png`](screenshots/03-frame-studio.png).
- The onboarding copy was updated to **“Free for everyone · no account needed”** and the project brief/README now state Lumen is completely free — no pricing, subscriptions, paywalls, accounts, sign-in or login screens.
- Frame Studio was also verified with automatic detection of numbered SVG frames/videos in `frames/` folders (no manifest required), safe project-local asset serving (`/api/projects/:id/asset?path=…` rejects traversal and non-media paths), and video stepping (`±1/fps`) with native playback controls.

---

## 7. Live CLI / model catalog verification

`GET /api/catalog?refresh=1` on the development machine:

```json
{
  "models": 53,
  "sources": { "codex": "cli", "claude": "cli-scan", "opencode": "cli" },
  "providers": [
    { "id": "codex", "version": "codex-cli 0.155.1", "ready": true },
    { "id": "claude", "version": "2.1.347", "ready": true },
    { "id": "opencode", "version": "opencode v2.0.19", "ready": true }
  ]
}
```

- **Codex (4):** GPT-5.6 Terra (`low/medium/high/xhigh/max/ultra`), GPT-6 Luna, GPT-5.6 Luna, GPT Reserve. Source: `codex debug models`.
- **Claude (8):** Opus 5.5, Opus 5, Fable 5.2, Fable 5.1, Fable 5, Sonnet 5.5, Sonnet 5, Haiku 5.5 — `low/medium/high/xhigh/max`. Source: mtime-cached scan of the installed Claude binary merged with curated presets.
- **OpenCode (41):** live `opencode models` grouped into Ollama Cloud (31) and OpenCode (10), with per-model effort variants from **models.dev** `reasoning_options`:
  - DeepSeek V4.1 Flash 1214 → `default/low/high/max` (default `high`)
  - Kimi K2.7 Code → `default` only (toggle-only)
  - GLM-5.3 / GLM-5.4 → `default/low/high/max`
  - MiniMax M3 → `default/low/medium/high/max`
  - Mistral Large 4 → `default/high/none`
  - Big Pickle → `default` only (no `#variant` suffix sent)
- Unknown/unlisted models fall back to `default` (no suffix) instead of guessing an invalid variant.
- Catalog persists to `<storage>/catalog/models.json` and `models-dev.json`; the renderer refreshes on focus and every 2 minutes, and the sidebar refresh button forces live re-discovery.

---

## 8. Build & packaging verification

| Step | Command | Result |
| --- | --- | --- |
| TypeScript | `npx tsc --noEmit` | PASS — 0 errors |
| Renderer build | `npm run build` | PASS — Vite 8 production bundle (`dist/`) |
| Unpacked app | `npm run pack` | PASS — `release/win-unpacked/Nexus AI Office.exe` |
| Windows installer | `npm run dist` | PASS — `release/Nexus-AI-Office-1.0.0-x64.exe` (**150.3 MB**, NSIS assisted installer) + `release/Nexus-AI-Office-1.0.0-portable.exe` (**119.8 MB**) |
| Packaged app smoke | Playwright `_electron.launch` on `release/win-unpacked/Nexus AI Office.exe` | PASS — `{"pill":"Lumen — AI Habit Coach","labels":10,"cards":1,"hasCanvas":true}`, **0 page errors**; first-run starter project created in packaged userData |

Notes:

- Builds are **unsigned** (no code-signing certificate configured); Windows SmartScreen may warn on first run of the installer/portable exe.
- `asar` is disabled so the Express server and renderer assets load directly from `resources/app/`; `files` ships `dist/`, `electron/`, `server/`, `shared/`, `build/icon.png` and `package.json`.
- Packaged storage lives under `%APPDATA%/Nexus AI Office/` (registry, workspaces, catalog cache); development storage lives under `<repo>/data/`.

---

## 9. Unit tests — gates, mesh gate & approvals

Command: `node --test test/gates.test.mjs test/approvals.test.mjs` · **7 / 7 PASS**

| Test file | What it proves |
| --- | --- |
| `test/gates.test.mjs` | Catalog has 10 built-in specialists + 65 hiring templates, every role has 7–8 gated steps; JD templates resolve to the right gate families including 3D/mesh; approval block parsing hides the block and sanitises fields; the secret vault is single-use and continuation prompts never contain the secret; raw CLI password / `[y/N]` prompt detection ignores normal logs; mesh validator accepts a valid GLB and rejects missing normals/UVs, degenerate faces and tiny bounds (also OBJ/STL). |
| `test/approvals.test.mjs` | Spins up a real Nexus server with a stand-in `opencode` CLI: `[[nexus-approval]]` request → pending approval & stripped chat → password approval without secret rejected (400) → approve with one-time secret → continuation receives it **only** via `NEXUS_APPROVAL_SECRET` (prompt has no secret) → chat, `.nexus/project.json` and `.nexus/chats/frontend.json` contain no secret → deny flow runs with no secret env and records `Denied: …` → a resolved approval cannot be answered twice (404). |

Note: the pre-existing goals/quality/queue test files rely on POSIX shebang stub CLIs / Blender / FFmpeg / Chrome and fail in this Windows environment for reasons unrelated to this batch; the new gate and approval tests above pass on Windows.

---

## 10. Manual / not fully automatable checks

- **Native folder picker** (`Browse…` in New project) uses Electron `dialog.showOpenDialog` via `window.nexus.pickFolder`; the typed-path flow and the open-folder IPC are covered automatically.
- **Claude Code live prompt** on this machine fails upstream with `oauth_org_not_allowed` (billing/org). Nexus displays a friendly message with the raw CLI error and suggests switching to Codex/OpenCode; switching models works. Stop-run behavior was verified independently for both Claude Code and OpenCode DeepSeek trees (`POST /stop → 200 {"stopped":true}`, active runs `0`, assistant status `stopped`).
- **macOS / Linux packaging** is supported by the code paths (Windows-specific `.cmd` shim handling is isolated in `server/cli.mjs`; POSIX spawns binaries directly) but was not built on this Windows machine.
- **Model catalog freshness** beyond the installed CLIs follows `codex debug models`, the Claude binary scan, `opencode models` and models.dev once those update; use the refresh icon in the sidebar.
