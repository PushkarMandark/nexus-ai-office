/**
 * Nexus gated delivery system (shared by server, playbooks and the UI).
 *
 * Every specialist works through explicit quality gates: each gate has a concrete check and
 * required proof. A failed gate sends the maker back to fix the cause and re-run the gate
 * (revalidation loop, max 3 passes) before anything is reported as done.
 *
 * Sources synthesised here: Anthropic "Building Effective Agents" (evaluator-optimizer loop),
 * GitHub spec-kit (spec → plan → tasks → verify), Google SRE / DORA (golden signals and
 * post-deploy verification), OWASP ASVS & API Security Top 10, WCAG 2.2 AA, W3C WAI,
 * Khronos glTF Validator / glTF Asset Auditor, Playwright testing guidance, Design Council
 * Double Diamond & Nielsen's 10 usability heuristics, EBU R128 loudness practice.
 */

export const GATE_VERSION = 4;

/* -------------------------------------------------------------------------- */
/* Role gates — each { id, name, check, proof } is one mandatory gate.         */
/* -------------------------------------------------------------------------- */

export const AGENT_GATES = {
  backend: [
    { id: 'B1', name: 'Domain & contracts', check: 'Extract entities, roles, journeys, success metrics and constraints from business/PM/design docs and existing code.', proof: 'docs/architecture or feature notes with scope, assumptions and open questions.' },
    { id: 'B2', name: 'Architecture & API design', check: 'Write system design, data model, API contract (OpenAPI/typed interface), decision records and a threat model before coding.', proof: 'docs/architecture.md + API contract file.' },
    { id: 'B3', name: 'Modular implementation', check: 'Build services with input validation, authn/authz, least privilege, rate limits, structured logs, migrations, idempotency where needed and clean error contracts.', proof: 'Code + migrations + runnable app.' },
    { id: 'B4', name: 'Automated tests', check: 'Write and execute business-rule, API/integration, unit and negative-path tests; zero failing tests allowed.', proof: 'Test command output with pass counts; tests committed.' },
    { id: 'B5', name: 'Security hardening', check: 'Audit against OWASP API Security Top 10: BOLA/IDOR, broken auth, excessive data exposure, injection, SSRF, CSRF, secrets, sensitive data, rate limiting; add regression tests.', proof: 'docs/SECURITY.md findings + negative tests.' },
    { id: 'B6', name: 'Reliability & performance', check: 'Check indexes/query plans, pagination, timeouts/retries, caching or queues, graceful shutdown and load sanity for the hot paths.', proof: 'Measured timings, explain plan or load-test note.' },
    { id: 'B7', name: 'Revalidation loop', check: 'After every change re-run the full test suite, API contract check and a clean-start smoke test; fix root causes and re-verify (max 3 passes).', proof: 'Final green command output + smoke result.' },
    { id: 'B8', name: 'Deploy verification', check: 'Start the built service the way it will run after deploy, hit the health endpoint and one critical flow, check logs for errors, confirm version/commit, and document rollback.', proof: 'curl/HTTP status, logs excerpt, version + rollback note.' },
  ],
  frontend: [
    { id: 'F1', name: 'Visual plan & tokens', check: 'Map screens, states (default/hover/focus/active/disabled/loading/empty/error/success) and responsive breakpoints from the brief and designer specs; define design tokens.', proof: 'Screen map + token table or docs/design notes.' },
    { id: 'F2', name: 'Accessible components', check: 'Build semantic, reusable components with proper names/roles/labels, visible focus, keyboard operation and 44px+ touch targets.', proof: 'Component code + keyboard walkthrough.' },
    { id: 'F3', name: 'Every state & breakpoint', check: 'Implement and verify every state on phone (360px), tablet and desktop; no clipped text, overlap, horizontal scroll or hidden actions.', proof: 'Screenshots or browser measurements at each size.' },
    { id: 'F4', name: 'WCAG 2.2 AA', check: 'Verify contrast (4.5:1 text, 3:1 large/UI), focus order, reduced motion, alt text and no keyboard traps.', proof: 'axe/lighthouse or manual checklist results.' },
    { id: 'F5', name: 'Performance (Core Web Vitals)', check: 'Respect budgets: LCP < 2.5s, CLS < 0.1, INP < 200ms; optimise images/fonts, lazy-load heavy 3D, avoid layout jank.', proof: 'Measured metrics or bundle/LCP evidence.' },
    { id: 'F6', name: 'Visual & 360° review', check: 'Render the real app, review frame by frame and in 360°/responsive views, mark any defect, fix it and re-check the marked spot.', proof: 'Screenshots/frames in frames/ + fixed verification.' },
    { id: 'F7', name: 'Revalidation loop', check: 'Re-run build, lint/types, accessibility and responsive checks after every fix until all pass (max 3 passes).', proof: 'Final build + check outputs.' },
    { id: 'F8', name: 'Post-deploy verification', check: 'Load the built/deployed app in a real browser, confirm no console errors, critical flows work and the served version matches the new build.', proof: 'URL + console/flow check result.' },
  ],
  designer: [
    { id: 'D1', name: 'Discovery & references', check: 'Extract audience, brand personality, constraints and competitor/reference patterns; agree on the problem framing (Double Diamond: discover → define).', proof: 'Brief + reference board/notes.' },
    { id: 'D2', name: 'Art direction & design system', check: 'Define colour, typography, spacing (4/8px grid), radius, elevation, iconography, motion and accessibility tokens with do/don\'t rules.', proof: 'Design tokens file + art-direction doc.' },
    { id: 'D3', name: 'Flows & low-fi structure', check: 'Sketch information architecture, user flows and wireframes for every key path and edge state (empty/loading/error/success).', proof: 'Flow + wireframe frames.' },
    { id: 'D4', name: 'High-fidelity UI spec', check: 'Deliver hi-fi mockups/specs with exact sizes, spacing, states, content and responsive rules.', proof: 'Spec + mockups/frames in design/.' },
    { id: 'D5', name: 'Heuristic & accessibility review', check: 'Audit against Nielsen\'s 10 heuristics and WCAG 2.2 AA contrast/focus/target rules; fix issues.', proof: 'Checklist with pass/fix notes.' },
    { id: 'D6', name: 'Prototype & frame review', check: 'Produce frame-by-frame motion/storyboards into frames/ + frames.json and review 360°/responsive behaviour; iterate timing and hierarchy.', proof: 'Frames manifest + review notes.' },
    { id: 'D7', name: 'Handoff & revalidation', check: 'Publish implementation-ready handoff (tokens, specs, assets, copy) and re-check visuals against the live build; fix drift.', proof: 'Handoff doc + comparison screenshots.' },
  ],
  qa: [
    { id: 'Q1', name: 'Risk-based test strategy', check: 'List critical user journeys, risk areas and acceptance criteria; choose the right test pyramid per risk.', proof: 'docs/qa/test-strategy.md.' },
    { id: 'Q2', name: 'Test plan & traceability', check: 'Write test cases mapped to each requirement with preconditions, steps and expected results.', proof: 'Test plan / workbook + traceability matrix.' },
    { id: 'Q3', name: 'Automated checks', check: 'Automate unit/integration/E2E tests with user-facing locators and web-first assertions; tests must be deterministic.', proof: 'Passing test run + spec files.' },
    { id: 'Q4', name: 'Exploratory, negative & security', check: 'Test edge cases, invalid input, permissions/IDOR, empty/large data, offline/errors and rate limits.', proof: 'Findings log with evidence.' },
    { id: 'Q5', name: 'Visual & accessibility regression', check: 'Check phone/tablet/desktop for overflow, clipping, overlap, contrast, focus and keyboard traps.', proof: 'Screenshots/diff or measured DOM boxes.' },
    { id: 'Q6', name: 'Defect report & retest', check: 'Report each bug with severity, reproduction and evidence; retest after fixes until closed or accepted.', proof: 'Bug list with status and retest results.' },
    { id: 'Q7', name: 'Release & post-deploy gate', check: 'Only sign off when P0/P1 bugs are closed, smoke tests pass and the deployed/running build is re-verified.', proof: 'Release sign-off + smoke run output.' },
  ],
  pm: [
    { id: 'P1', name: 'Problem & outcomes', check: 'Define the user problem, business goal, success metrics and non-goals; validate assumptions from the brief.', proof: 'PRD problem/outcome section.' },
    { id: 'P2', name: 'Users & journeys', check: 'Document personas, jobs-to-be-done, user journeys and pain points.', proof: 'docs/product/personas-journeys.md.' },
    { id: 'P3', name: 'PRD & scoped MVP', check: 'Write the PRD with scope, RICE/MoSCoW prioritisation, constraints and explicitly deferred items.', proof: 'docs/product/prd.md.' },
    { id: 'P4', name: 'Stories & acceptance criteria', check: 'Break work into stories with testable Given/When/Then acceptance criteria and UX states.', proof: 'Backlog / stories in docs/product/.' },
    { id: 'P5', name: 'Risks & dependencies', check: 'Maintain a risk register (impact × likelihood), dependencies and mitigation owners.', proof: 'Risk table.' },
    { id: 'P6', name: 'Traceability', check: 'Every requirement links to implementation and a QA test/verification; no orphan requirement.', proof: 'Traceability table.' },
    { id: 'P7', name: 'Launch & impact review', check: 'Confirm acceptance criteria against the real result, run release readiness check and record follow-ups.', proof: 'Readiness checklist + outcome readout.' },
  ],
  devops: [
    { id: 'V1', name: 'Runtime & constraints', check: 'Map environments, runtime versions, ports, secrets and deployment topology.', proof: 'docs/devops/architecture.md.' },
    { id: 'V2', name: 'Reproducible build & IaC', check: 'Provide Dockerfile/compose, environment templates (no secrets committed), and infrastructure/config as code.', proof: 'Container + env template + IaC files.' },
    { id: 'V3', name: 'CI quality gates', check: 'Pipeline runs install, lint/typecheck, tests, build, dependency/secret scan and produces versioned artifact.', proof: 'CI config + local run log.' },
    { id: 'V4', name: 'Progressive delivery & rollback', check: 'Define health checks, canary/blue-green or staged rollout, and a tested rollback path.', proof: 'Deploy script + rollback command tested.' },
    { id: 'V5', name: 'Observability & SLOs', check: 'Structured logs, metrics, traces and alerts for golden signals (latency, traffic, errors, saturation) with SLO thresholds.', proof: 'Dashboard/alert config or health/metrics endpoint.' },
    { id: 'V6', name: 'Security & resilience', check: 'Least-privilege secrets, TLS/headers, backups and graceful restart/DR notes.', proof: 'Hardening checklist.' },
    { id: 'V7', name: 'Post-deploy verification', check: 'After deploy verify version, health endpoint, smoke journey, logs for new errors, latency/error-rate sanity and rollback readiness.', proof: 'Verification checklist with real outputs.' },
    { id: 'V8', name: 'Runbook & revalidation', check: 'Document runbook, re-run pipeline/deploy checks after fixes and record DORA-style lead time/change-failure result.', proof: 'docs/devops/runbook.md + final green run.' },
  ],
  'business-po': [
    { id: 'N1', name: 'Market & customer discovery', check: 'Define target customer, alternatives, market context and the value proposition.', proof: 'docs/business/brief.md.' },
    { id: 'N2', name: 'Personas & journeys', check: 'Model primary/secondary personas, goals and end-to-end journeys.', proof: 'Persona/journey notes.' },
    { id: 'N3', name: 'Business model & feasibility', check: 'Canvas: revenue/free model, costs, channels, key partners, risks and constraints; align with founder rules.', proof: 'Lean canvas.' },
    { id: 'N4', name: 'Business rules', check: 'List every business rule, decision table and edge case in plain language for engineers and QA.', proof: 'docs/business/rules.md.' },
    { id: 'N5', name: 'KPI tree & metrics', check: 'Define North Star metric, input metrics, guardrails and measurement events.', proof: 'KPI tree + event list.' },
    { id: 'N6', name: 'Prioritisation & acceptance', check: 'Rank opportunities and write verifiable acceptance criteria with owners.', proof: 'Priority table + acceptance list.' },
    { id: 'N7', name: 'Outcome validation', check: 'Check the delivered result against business rules and KPIs; log gaps and decide next iteration.', proof: 'Validation table.' },
  ],
  whitehat: [
    { id: 'H1', name: 'Scope & rules of engagement', check: 'Confirm authorized local scope (workspace and local test systems only), constraints and reporting channel.', proof: 'Scope note.' },
    { id: 'H2', name: 'Threat model', check: 'Map trust boundaries, assets and threats using STRIDE + OWASP Top 10 / API Top 10.', proof: 'docs/security/threat-model.md.' },
    { id: 'H3', name: 'Static & dependency review', check: 'Inspect code/config for secrets, injection, unsafe deserialization, authz gaps, vulnerable dependencies and misconfiguration.', proof: 'Findings list with file:line.' },
    { id: 'H4', name: 'Dynamic / API testing', check: 'Test authentication, session/token handling, BOLA/IDOR, rate limits, input validation, XSS/CSRF/SSRF and error leakage.', proof: 'Request/response evidence for each check.' },
    { id: 'H5', name: 'Safe proof-of-concept', check: 'Demonstrate confirmed issues with minimal, non-destructive PoCs inside the local workspace; never exfiltrate data.', proof: 'Reproduction steps + observed result.' },
    { id: 'H6', name: 'Remediation & retest', check: 'Report severity + fix guidance, re-test fixes and verify the root cause is gone.', proof: 'Before/after retest results.' },
    { id: 'H7', name: 'Security sign-off', check: 'Summarise risk (Critical/High/Medium/Low), open items and residual risk for the founder.', proof: 'docs/security/report.md.' },
  ],
  'game-designer': [
    { id: 'G1', name: 'Concept & GDD', check: 'Write pillars, core loop, mechanics, controls, progression, balance, camera, UI and fun hypothesis.', proof: 'docs/game/gdd.md.' },
    { id: 'G2', name: 'Blockout & scale', check: 'Block out layout/levels in greybox with real scale units, spawn points, collisions and performance budget.', proof: 'Blockout scene/frames + scale table.' },
    { id: 'G3', name: 'Mesh gate (validate every mesh)', check: 'For each model verify: valid glTF/GLB (Khronos glTF Validator rules), real-world scale and applied transforms, clean topology (no loose verts, degenerate/zero-area faces, non-manifold edges on solid assets), consistent normals, UVs for every textured surface, PBR textures within budget, triangle count vs LODs (LOD1 ≤ 60%, LOD2 ≤ 30%) and a simple collision proxy for gameplay assets.', proof: 'Mesh validation report (triangles, bounds, UV/normal/weight checks, LOD/collision files) + 360° turntable frames.' },
    { id: 'G4', name: 'Rig & skinning', check: 'Consistent bone names, bind pose, ≤ 4 normalized weights per vertex, zero unweighted verts, tested joint bends without collapse.', proof: 'Rig report + deformation test frames.' },
    { id: 'G5', name: 'Animation loops', check: 'Clips loop cleanly (first/last pose match), correct timing/fps, no foot sliding or root drift, clear anticipation/follow-through.', proof: 'Clip list + loop-seam check + animatic frames.' },
    { id: 'G6', name: 'Engine import & perf', check: 'Import into Unity/Unreal or toolkit, verify materials/shaders, draw calls, texture memory, LOD switching and collision behaviour.', proof: 'Import log/screenshot + budget table.' },
    { id: 'G7', name: 'Playtest & visual QA', check: 'Playtest readability, camera, difficulty and feedback; review 360° views + frame-accurate animatics; fix top issues.', proof: 'Playtest notes + updated frames.' },
    { id: 'G8', name: 'Revalidate & handoff', check: 'Re-run mesh/animation/performance gates after fixes (max 3 passes), then deliver manifest + docs so a teammate can rebuild.', proof: 'Final gate checklist + build instructions.' },
  ],
  composer: [
    { id: 'A1', name: 'Brief & references', check: 'Define tone, themes, motifs, instrumentation, tempo, emotional arc and references.', proof: 'docs/audio/brief.md.' },
    { id: 'A2', name: 'Structure & cue map', check: 'Map themes, cues, adaptive layers/stems to scenes or gameplay states.', proof: 'Cue sheet.' },
    { id: 'A3', name: 'Composition & synthesis', check: 'Compose original score/loops/lyrics; render playable WAV/MIDI when tools allow, otherwise exact lead sheets.', proof: 'Audio/MIDI files + scores.' },
    { id: 'A4', name: 'Dialogue & SFX direction', check: 'Write dialogue with subtext, pronunciation and performance notes; design the SFX palette and timing.', proof: 'Script pack + SFX list.' },
    { id: 'A5', name: 'Mix & loudness', check: 'Check EBU R128 loudness (≈ -14 to -16 LUFS streaming, true peak ≤ -1 dBTP), no clipping, clean fades and loop seam at zero crossing.', proof: 'Loudness measurements + waveform check.' },
    { id: 'A6', name: 'Storyboard, animatic & sync', check: 'Produce frame-by-frame storyboards/animatics in frames/ + frames.json and verify audio/visual sync.', proof: 'Frames manifest + sync notes.' },
    { id: 'A7', name: 'Revalidation & delivery', check: 'Re-render/re-check after every revision; verify no silence, frozen frames, clipping or loop jumps; ship stems + manifest.', proof: 'Final audio check output + asset manifest.' },
  ],
};

/** Extra role families for custom employees and the 31 non-core JD templates / 24 game-studio roles. */
export const FAMILY_GATES = {
  engineering: [
    { id: 'E1', name: 'Spec & contracts', check: 'Clarify inputs, outputs, interfaces, edge cases and non-functional constraints before coding.', proof: 'Short design/contract note.' },
    { id: 'E2', name: 'Clean implementation', check: 'Build modular, typed, readable code with validation, error handling and no dead code.', proof: 'Code + diff summary.' },
    { id: 'E3', name: 'Automated tests', check: 'Add/run unit + integration tests for happy paths and failures; zero failing tests.', proof: 'Test command output.' },
    { id: 'E4', name: 'Review & security', check: 'Review for security, performance and maintainability risks; fix findings.', proof: 'Review checklist.' },
    { id: 'E5', name: 'Revalidation loop', check: 'After every fix re-run tests/build/smoke checks until green (max 3 passes).', proof: 'Final green run.' },
    { id: 'E6', name: 'Deploy verification', check: 'Verify the built result runs after deploy: start/health check, smoke flow, logs and version.', proof: 'Smoke output + rollback note.' },
  ],
  frontend: [
    { id: 'FE1', name: 'States & tokens', check: 'Plan all UI states and breakpoints; reuse design tokens.', proof: 'State map + tokens.' },
    { id: 'FE2', name: 'Accessible build', check: 'Semantic, keyboard-friendly components meeting WCAG 2.2 AA.', proof: 'a11y checklist.' },
    { id: 'FE3', name: 'Responsive verification', check: 'Check phone/tablet/desktop for overflow, clipping and overlap.', proof: 'Screenshots/measurements.' },
    { id: 'FE4', name: 'Performance budget', check: 'Meet Core Web Vitals budgets and avoid jank.', proof: 'Measured metrics.' },
    { id: 'FE5', name: 'Revalidation & 360° review', check: 'Re-run build/a11y/responsive checks after fixes; review frame by frame.', proof: 'Final frames + green build.' },
    { id: 'FE6', name: 'Post-deploy check', check: 'Load the deployed build, verify no console errors and key flows work.', proof: 'Flow/console result.' },
  ],
  design: [
    { id: 'DS1', name: 'Discovery & references', check: 'Frame the problem with audience, constraints and references.', proof: 'Brief + references.' },
    { id: 'DS2', name: 'System & tokens', check: 'Define art direction, type, colour, spacing and components.', proof: 'Tokens + guide.' },
    { id: 'DS3', name: 'States & responsive specs', check: 'Specify every state, breakpoint and edge case.', proof: 'Spec frames.' },
    { id: 'DS4', name: 'Heuristic & a11y audit', check: 'Check Nielsen heuristics, contrast and focus rules.', proof: 'Audit notes.' },
    { id: 'DS5', name: 'Visual QA & handoff', check: 'Compare live build to the spec and fix drift before handoff.', proof: 'Comparison frames.' },
  ],
  qa: [
    { id: 'QA1', name: 'Risk-based plan', check: 'Map critical journeys, risks and acceptance criteria.', proof: 'Test strategy.' },
    { id: 'QA2', name: 'Cases & automation', check: 'Write test cases and automate deterministic checks with user-facing locators.', proof: 'Tests + output.' },
    { id: 'QA3', name: 'Negative & edge tests', check: 'Test invalid input, permissions and failure states.', proof: 'Findings log.' },
    { id: 'QA4', name: 'Visual/a11y regression', check: 'Check responsive layouts, contrast, focus and clipping.', proof: 'Screenshots/measurements.' },
    { id: 'QA5', name: 'Retest & sign-off', check: 'Retest every bug after fixes and smoke-test the deployed build.', proof: 'Release sign-off.' },
  ],
  devops: [
    { id: 'DO1', name: 'Environment & IaC', check: 'Reproducible environment, secrets hygiene and config as code.', proof: 'Config/container files.' },
    { id: 'DO2', name: 'CI gates', check: 'Lint, test, build, scan and versioned artifacts.', proof: 'Pipeline run log.' },
    { id: 'DO3', name: 'Rollout & rollback', check: 'Health checks and tested rollback path.', proof: 'Rollback test.' },
    { id: 'DO4', name: 'Observability', check: 'Logs, metrics and alerts for golden signals.', proof: 'Health/metrics output.' },
    { id: 'DO5', name: 'Post-deploy verification', check: 'Verify version, health, smoke flow, logs and error rate after deploy.', proof: 'Verification checklist.' },
  ],
  security: [
    { id: 'SE1', name: 'Scope & threat model', check: 'Authorized local scope, assets, trust boundaries and STRIDE/OWASP threats.', proof: 'Threat model.' },
    { id: 'SE2', name: 'Code & dependency review', check: 'Check secrets, injection, authz gaps and vulnerable dependencies.', proof: 'Findings with locations.' },
    { id: 'SE3', name: 'Safe dynamic tests', check: 'Validate auth, BOLA/IDOR, rate limits, input handling and error leakage.', proof: 'Request/response evidence.' },
    { id: 'SE4', name: 'Remediation & retest', check: 'Fix issues and verify root cause eliminated.', proof: 'Before/after retest.' },
    { id: 'SE5', name: 'Risk sign-off', check: 'Summarise severity, open items and residual risk.', proof: 'Security report.' },
  ],
  data: [
    { id: 'DA1', name: 'Question & data audit', check: 'Define the decision, data sources, schema and quality checks.', proof: 'Data brief + checks.' },
    { id: 'DA2', name: 'Reproducible pipeline', check: 'Versioned transformation with validated inputs/outputs and no data leakage.', proof: 'Pipeline scripts + run log.' },
    { id: 'DA3', name: 'Analysis & validation', check: 'Run statistical/ML validation, sanity-check assumptions and compare baselines.', proof: 'Metrics + validation table.' },
    { id: 'DA4', name: 'Visualisation & insight', check: 'Create clear charts/summaries that answer the question honestly.', proof: 'Charts + summary.' },
    { id: 'DA5', name: 'Revalidation & monitoring', check: 'Re-run checks after fixes and define drift/quality monitoring.', proof: 'Final run + monitoring note.' },
  ],
  ai: [
    { id: 'AI1', name: 'Use-case & evals', check: 'Define the task, failure modes and measurable evals before building.', proof: 'Eval plan + test cases.' },
    { id: 'AI2', name: 'Safe pipeline', check: 'Prompts/tools with guardrails, schema validation, retries, timeouts and cost limits.', proof: 'Pipeline code + guardrail tests.' },
    { id: 'AI3', name: 'Evaluation run', check: 'Run evals on normal, edge and adversarial cases; record scores and regressions.', proof: 'Eval report.' },
    { id: 'AI4', name: 'Observability & privacy', check: 'Trace runs, do not log secrets/PII, and document model limitations.', proof: 'Logging config + privacy note.' },
    { id: 'AI5', name: 'Revalidate & deploy check', check: 'Re-run evals after fixes and verify the deployed endpoint behaves correctly.', proof: 'Final eval + endpoint check.' },
  ],
  creative3d: [
    { id: 'C1', name: 'Art brief & blockout', check: 'Style, silhouette, proportions, reference board and greybox blockout at real scale.', proof: 'Brief + blockout frames.' },
    { id: 'M2', name: 'Mesh gate (validate geometry)', check: 'Valid glTF/GLB, scale + applied transforms, clean topology (no degenerate faces, loose verts or non-manifold edges on solid parts), consistent normals, UVs with sensible texel density, PBR materials in budget.', proof: 'Mesh check output: triangles, bounds, normals/UVs, material list.' },
    { id: 'C3', name: 'Detail, LODs & textures', check: 'LOD chain (LOD1 ≤ 60%, LOD2 ≤ 30% of LOD0), collision proxy, texture sizes power-of-two within budget.', proof: 'LOD/collision files + texture list.' },
    { id: 'C4', name: '360° turntable review', check: 'Render 360° turntable frames from every side; check silhouette, shading artefacts, floating/sunken parts; fix and re-render.', proof: 'Turntable frames/GLB in Frame Studio.' },
    { id: 'C5', name: 'Export & revalidate', check: 'Re-export, re-run mesh gate and engine/toolkit import check after fixes (max 3 passes).', proof: 'Final mesh gate + import result.' },
  ],
  audio: [
    { id: 'AU1', name: 'Brief & structure', check: 'Tone, tempo, structure, cue points and references.', proof: 'Cue sheet.' },
    { id: 'AU2', name: 'Composition & sound design', check: 'Original score/SFX/dialogue rendered to playable files when tools allow.', proof: 'Audio/MIDI files.' },
    { id: 'AU3', name: 'Mix & loudness', check: 'EBU R128 loudness target, true peak ≤ -1 dBTP, no clipping/silence and clean loop seam.', proof: 'Loudness measurement.' },
    { id: 'AU4', name: 'Sync & revalidation', check: 'Check duration/sync with visuals, re-render after edits and verify files.', proof: 'Final check + manifest.' },
  ],
  game: [
    { id: 'GM1', name: 'GDD & core loop', check: 'Pillars, mechanics, controls, progression, balance and fun hypothesis.', proof: 'GDD.' },
    { id: 'GM2', name: 'Blockout & playtest', check: 'Greybox at real scale, playable loop with clear feedback and tuned difficulty.', proof: 'Blockout build/frames + playtest notes.' },
    { id: 'GM3', name: 'Mesh gate', check: 'Valid glTF/GLB, scale/transforms applied, clean topology/normals/UVs, LOD chain + collision proxy, triangle & texture budgets.', proof: 'Mesh validation report + 360° turntable.' },
    { id: 'GM4', name: 'Rig & animation', check: 'Bone naming, normalized ≤4 weights, loop seams, timing and no foot sliding.', proof: 'Rig/loop report + animatic.' },
    { id: 'GM5', name: 'Performance & engine check', check: 'Import in engine/toolkit, check draw calls, LOD switching, collision and frame budget.', proof: 'Import log + budget table.' },
    { id: 'GM6', name: 'Revalidate & ship', check: 'Re-run mesh/animation/performance gates after fixes and hand off build + docs.', proof: 'Final gate checklist.' },
  ],
  business: [
    { id: 'BN1', name: 'Market & customer', check: 'Target customer, alternatives, value proposition and constraints.', proof: 'Brief.' },
    { id: 'BN2', name: 'Model & KPIs', check: 'Business model/canvas, north-star and guardrail metrics.', proof: 'Canvas + KPI tree.' },
    { id: 'BN3', name: 'Rules & plan', check: 'Business rules, priorities, owners and acceptance criteria.', proof: 'Rules + plan.' },
    { id: 'BN4', name: 'Outcome validation', check: 'Check result against rules/KPIs and record gaps.', proof: 'Validation table.' },
  ],
  ops: [
    { id: 'OP1', name: 'Process map & SOP', check: 'Map the workflow, owners, inputs/outputs and failure points.', proof: 'SOP/flow.' },
    { id: 'OP2', name: 'Execute & instrument', check: 'Run the process with checklists, SLAs and tracking.', proof: 'Checklist + log.' },
    { id: 'OP3', name: 'QA & compliance', check: 'Verify outputs, privacy and compliance requirements.', proof: 'Audit checklist.' },
    { id: 'OP4', name: 'Revalidate & improve', check: 'Review metrics after execution and fix weak steps.', proof: 'Review notes.' },
  ],
  writing: [
    { id: 'WR1', name: 'Audience & outline', check: 'Define reader, goal, tone and structure with references.', proof: 'Outline.' },
    { id: 'WR2', name: 'Draft & facts', check: 'Write original copy with verified facts, examples and correct terminology.', proof: 'Draft + source list.' },
    { id: 'WR3', name: 'Edit & readability', check: 'Edit for clarity, accuracy, SEO/structure and consistent style.', proof: 'Checklist + final text.' },
    { id: 'WR4', name: 'Review & revalidate', check: 'Proofread against the brief and re-check links/claims after edits.', proof: 'Final QA note.' },
  ],
  management: [
    { id: 'MG1', name: 'Goals & scope', check: 'Clarify outcomes, constraints, stakeholders and success measures.', proof: 'Charter.' },
    { id: 'MG2', name: 'Plan & risks', check: 'Milestones, owners, dependencies and risk mitigations.', proof: 'Plan + RAID log.' },
    { id: 'MG3', name: 'Execution & quality gates', check: 'Track progress, unblock the team and verify deliverables against acceptance criteria.', proof: 'Status + acceptance check.' },
    { id: 'MG4', name: 'Review & follow-through', check: 'Confirm outcomes, capture lessons and revalidate any fixes.', proof: 'Retro/readout.' },
  ],
};

/** Checks Nexus applies itself (outside the model) for mesh deliverables, and the prompt tells agents to run. */
export const MESH_CHECKS = [
  'File is valid glTF 2.0 / GLB (or FBX/OBJ/STL) and parses without errors.',
  'Units are metres, transform scale/rotation are sensible and the pivot sits where gameplay expects it.',
  'Triangle count fits the budget (default ≤ 80k for hero assets, ≤ 15k for props; warn above 150k).',
  'Geometry has finite positions, non-zero bounds and no degenerate (zero-area) faces.',
  'Normals exist; every textured surface has UVs; no missing texture references.',
  'LOD chain present for hero/game assets (LOD1 ≤ 60%, LOD2 ≤ 30% of LOD0) plus a simple collision proxy.',
  'Rig (if character): ≤ 4 weights per vertex, weights normalised, no unweighted vertices, bones consistently named.',
  'Animation clips: first/last pose match for loops, no root drift on in-place clips, duration > 0.',
  '360° turntable frames rendered and reviewed in Frame Studio (every side, no floating/sunken parts).',
];

export const DEPLOY_GATES = [
  'Build the exact artifact that will be deployed; record its version/hash.',
  'Start it the same way production will (process/container) and wait for readiness.',
  'Probe health endpoint + at least one real user journey; capture HTTP status and key DOM/JSON values.',
  'Inspect logs/metrics: no new errors, acceptable latency and error rate, correct version reported.',
  'If anything fails: roll back to the previous working version, fix the root cause and re-run this gate.',
];

/* -------------------------------------------------------------------------- */
/* Protocol text embedded in every brief / playbook.                          */
/* -------------------------------------------------------------------------- */

export const GATE_LOOP = `GATED DELIVERY LOOP (run on every task — gates are mandatory and revalidated, never skipped silently):
0. PLAN — restate the goal as measurable acceptance criteria; inspect existing files and teammate docs before changing anything.
1. BUILD — do the work in small coherent steps, following your role gates below and the curated sources.
2. VERIFY (self-check) — run the real checks yourself: tests, builds, renders, measurements, frame/360° reviews, mesh validation, smoke calls. Evidence beats opinion.
3. CRITIQUE — try to break your own result: test negative/edge cases, compare against the brief, look for regressions, security gaps, clipped layout or visual drift.
4. FIX & REVALIDATE — if any gate fails, fix the root cause (not the symptom) and re-run the failing gate plus adjacent ones. Repeat up to 3 passes; if still blocked, report exactly what fails and why instead of claiming success.
5. DEPLOY / POST-DEPLOY VERIFY — when the task builds or deploys anything, verify the built/running result after the change (health, smoke flow, logs, version) and keep a rollback note.
6. REPORT — finish with: gate checklist (pass/fail + proof), files changed, exact verify commands/results, remaining open risks, and next handoff.
Rules: never mark a gate passed without running its check; never invent test/render results; never reveal secrets; Nexus also measures deliverables and a colleague gives a second look, sending defects back to you.`;

export const APPROVAL_GUIDE = `USER APPROVAL & SECRETS PROTOCOL (Nexus secure terminal):
When a task genuinely needs the founder's decision, permission, password, API key, OTP or other secret, DO NOT guess, fake or ask for the secret in plain prose. Stop and include exactly one block in your reply:
[[nexus-approval]]
{"kind":"approval|password|secret|input","title":"Short request title","prompt":"What exactly you need (e.g. allow running the deploy command, or the password for the staging database)","why":"Why it is needed and what you will do with it"}
[[/nexus-approval]]
Rules:
- Nexus hides this block from chat and shows a message bubble over you with an "Open terminal" button. The founder types the secret in a masked secure terminal; it is used once for your continuation run (environment variable NEXUS_APPROVAL_SECRET) and is never stored in chat or project files.
- Ask only when truly blocked: never request secrets you do not need, never echo or write a secret into any file, log or message.
- After approval, continue the task using the approved action only; after denial, stop that action and use a safe alternative or explain the blocker.`;

export const GATE_SOURCE_NOTES = [
  'Anthropic — Building Effective Agents (evaluator–optimizer loops, verification)',
  'GitHub spec-kit (spec → plan → tasks → verify) & tqworkflow (plan, implement, review, QA, ship)',
  'Google SRE Book / DORA — golden signals, SLOs, post-deploy verification & rollback',
  'OWASP ASVS + API Security Top 10 (BOLA/IDOR, auth, input validation, rate limits)',
  'W3C WCAG 2.2 AA & WAI-ARIA authoring practices',
  'Khronos glTF Validator & glTF Asset Auditor; game-ready mesh/LOD/collision checklists',
  'Playwright testing guidance (user-facing locators, web-first assertions, visual regression)',
  'Design Council Double Diamond; Nielsen’s 10 usability heuristics; design-token handoff checklists',
  'EBU R128 loudness / true-peak practice; game animation loop & rig handoff checklists',
];

/* -------------------------------------------------------------------------- */
/* Resolution helpers                                                         */
/* -------------------------------------------------------------------------- */

function normalizeGates(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((g) => g && (typeof g === 'string' || typeof g === 'object'))
    .map((g, i) =>
      typeof g === 'string'
        ? { id: `X${i + 1}`, name: `Gate ${i + 1}`, check: g, proof: 'Evidence in workspace or final summary.' }
        : {
            id: String(g.id || `X${i + 1}`),
            name: String(g.name || g.title || `Gate ${i + 1}`),
            check: String(g.check || g.must || g.description || '').trim(),
            proof: String(g.proof || g.evidence || 'Evidence in workspace or final summary.').trim(),
          }
    )
    .filter((g) => g.check)
    .slice(0, 10);
}

const FAMILY_MATCHERS = [
  ['frontend', /(frontend|front-end|ui engineer|web developer|mobile|react|flutter|full-?stack|ux engineer)/i],
  ['design', /(design|ux|ui\/ux|graphic|motion|illustrat|brand|art director|creative director)/i],
  ['qa', /(qa|quality|test|automation|sdet)/i],
  ['devops', /(devops|sre|site reliability|cloud|platform|infrastructure|release|kubernetes)/i],
  ['security', /(security|white ?hat|hacker|penetration|appsec|compliance|legal)/i],
  ['creative3d', /(3d|mesh|model|character artist|environment artist|texture|rigger|technical artist|vfx|fx|lighting|world)/i],
  ['game', /(game|level design|gameplay|unity|unreal|cinematic|animator|game ui|game director|producer)/i],
  ['audio', /(music|composer|sound|audio|voice|dialogue|lyric|video editor|film|cinemat|storyboard|script)/i],
  ['data', /(data|analyst|analytics|machine learning|ml|ai engineer|scientist|database|bi )/i],
  ['ai', /(llm|ai automation|prompt|agent|eval|mcp)/i],
  ['management', /(manager|scrum|project manager|program manager|engineering manager|director of)/i],
  ['business', /(business|sales|marketing|growth|finance|account|customer|support|hr|people|recruit|po\b|product owner|localization|operations|ops)/i],
  ['writing', /(writer|copy|content|technical writer|editor|documentation|social media)/i],
];

const GAME_ID_FAMILY = [
  [/^jd-(game-qa|design-qa|web-performance-tester|panchang-specialist|technical-seo|content-editor)$/, 'qa'],
  [/^jd-(seo-analyst|product-researcher|keyword-researcher|competitor-analyst)$/, 'business'],
  [/^jd-(devops-blogger)$/, 'writing'],
  [/^jd-(jyotish-acharya|vastu-remedies)$/, 'writing'],
  [/^jd-(game-producer)$/, 'management'],
  [/^jd-(narrative-designer)$/, 'writing'],
  [/^jd-(game-ui-artist|ux-researcher|graphic-designer|motion-designer)$/, 'design'],
  [/^jd-(cinematics-artist|clip-to-game|video-editor|music-composer|sound-designer)$/, 'audio'],
  [/^jd-(3d-artist|character-artist|environment-artist|rigger|game-animator|texture-artist|lighting-artist|vfx-artist|fx-td|technical-artist)$/, 'creative3d'],
  [/^jd-(game-director|level-designer|gameplay-programmer|game-ai-programmer|graphics-programmer|network-programmer|unity-developer|unreal-developer)$/, 'game'],
  [/^jd-(data-scientist|data-engineer|ml-engineer|database-engineer)$/, 'data'],
  [/^jd-(ai-automation-engineer)$/, 'ai'],
  [/^jd-(growth-marketer|sales-manager|customer-support|hr-manager|finance-analyst|localization-specialist|operations-manager)$/, 'business'],
  [/^jd-(legal-compliance)$/, 'security'],
  [/^jd-(engineering-manager|project-manager|scrum-master)$/, 'management'],
  [/^jd-(software-architect|cto|tech-lead)$/, 'engineering'],
  [/^jd-(creative-director|art-director|ui-ux-designer|product-designer-motion)$/, 'design'],
  [/^jd-(creative-developer)$/, 'frontend'],
  [/^jd-(digital-producer)$/, 'management'],
  [/^jd-(cloud-architect|site-reliability-engineer|platform-engineer|cicd-engineer|observability-engineer)$/, 'devops'],
  [/^jd-(fullstack-developer|mobile-developer|frontend)$/, 'frontend'],
  [/^jd-(technical-writer|scriptwriter|content-writer|social-media-manager)$/, 'writing'],
];

export function inferGateFamily(agent) {
  if (!agent) return 'engineering';
  const id = String(agent.jdTemplateId || '');
  if (AGENT_GATES[agent.id] && !agent.custom) return agent.id;
  if (id.startsWith('jd-') && AGENT_GATES[id.slice(3)]) return id.slice(3);
  if (id) {
    for (const [re, family] of GAME_ID_FAMILY) if (re.test(id)) return family;
    if (/game|unity|unreal|level|leveldesign/i.test(id)) return 'game';
    if (/3d|mesh|model|rig|animat|vfx|fx|cinematic|character|environment|texture|lighting|technical-artist/i.test(id)) return 'creative3d';
    if (/audio|music|sound|voice/i.test(id)) return 'audio';
  }
  const role = String(agent.role || '');
  const roleFamily = [
    ['devops', /(devops|sre|site reliability|cloud|platform|infrastructure|release|kubernetes)/i],
    ['security', /(security|white ?hat|hacker|penetration|appsec|compliance|legal)/i],
    ['qa', /(qa|quality|test|automation|sdet)/i],
    ['data', /(data|analyst|analytics|machine learning|ml engineer|scientist|database)/i],
    ['ai', /(llm|ai automation|prompt|agent engineer|eval|mcp)/i],
    ['frontend', /(frontend|front-end|ui engineer|web developer|mobile|react|flutter|full-?stack|ux engineer)/i],
    ['design', /(designer|ux|ui\/ux|graphic|motion|illustrat|brand|creative director|art director)/i],
    ['creative3d', /(3d|mesh|modeler|character artist|environment artist|texture|rigger|technical artist|vfx|fx|lighting|world builder)/i],
    ['game', /(game|level design|gameplay|unity|unreal|cinematic)/i],
    ['audio', /(music|composer|sound|audio|voice|dialogue|lyric|film|video editor|cinemat|storyboard|scriptwriter)/i],
    ['management', /(manager|scrum master|project manager|program manager|director of)/i],
    ['business', /(business|sales|marketing|growth|finance|accountant|customer|support|hr|people|recruiter|product owner|localization|operations)/i],
    ['writing', /(writer|copywriter|content|technical writer|editor|documentation|social media)/i],
  ];
  for (const [family, re] of roleFamily) if (re.test(role)) return family;
  const hay = `${role} ${(agent.skills || []).join(' ')}`;
  for (const [family, re] of FAMILY_MATCHERS) if (re.test(hay)) return family;
  return 'engineering';
}

/** Returns the ordered gates for an agent (built-in role gates or inferred family gates + mesh gate). */
export function resolveGates(agent) {
  if (!agent) return normalizeGates(FAMILY_GATES.engineering);
  if (Array.isArray(agent.gates) && agent.gates.length >= 3) {
    const normalized = normalizeGates(agent.gates);
    if (normalized.length >= 3) return normalized;
  }
  if (!agent.custom && AGENT_GATES[agent.id]) return AGENT_GATES[agent.id].map((g) => ({ ...g }));
  const family = inferGateFamily(agent);
  if (AGENT_GATES[family]) return AGENT_GATES[family].map((g) => ({ ...g }));
  const gates = (FAMILY_GATES[family] || FAMILY_GATES.engineering).map((g) => ({ ...g }));
  // Roles touching meshes always get the mesh gate even if the family did not include it.
  const needsMesh = family === 'creative3d' || family === 'game' || /(mesh|3d|model|rig|animat|character artist|environment artist|technical artist|vfx)/i.test(`${agent.role || ''} ${(agent.skills || []).join(' ')} ${agent.jdTemplateId || ''}`);
  if (needsMesh && !gates.some((g) => /mesh gate/i.test(g.name))) {
    gates.splice(2, 0, {
      id: 'M2',
      name: 'Mesh gate (validate geometry)',
      check: 'Verify valid glTF/GLB, applied transforms + real scale, clean topology (no degenerate faces/loose verts/non-manifold on solids), consistent normals, UVs and PBR texture budgets, triangle budget with LODs and a collision proxy.',
      proof: 'Mesh validation report (triangles, bounds, UV/normal checks, LOD/collision) + 360° turntable frames.',
    });
  }
  return gates;
}

/** Formats the full gated protocol for an agent brief, playbook and session refresh. */
export function gateProtocolText(agent) {
  const gates = resolveGates(agent);
  const lines = gates.map((g, i) => `${i + 1}. [Gate ${g.id} · ${g.name}] ${g.check}\n   Proof required: ${g.proof}`);
  const mesh = gates.some((g) => /mesh|3d|rig/i.test(g.name + g.check));
  const deploy = gates.some((g) => /deploy|release|ship/i.test(g.name + g.check));
  return [
    `GATED DELIVERY PIPELINE v${GATE_VERSION} (${gates.length} mandatory gates for ${agent.role || agent.name})`,
    ...lines,
    mesh ? `MESH VALIDATION RULES (also measured by Nexus outside you):\n${MESH_CHECKS.map((m, i) => `- M${i + 1}. ${m}`).join('\n')}` : '',
    deploy ? `POST-DEPLOY VERIFICATION GATE:\n${DEPLOY_GATES.map((d, i) => `${i + 1}. ${d}`).join('\n')}` : '',
    'REVALIDATION: after every fix, re-run the failed gate and its neighbours; up to 3 passes. A colleague independently reviews your deliverables and faults come back to you until the gates pass.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function gatesSummary(agent) {
  const gates = resolveGates(agent);
  return { count: gates.length, ids: gates.map((g) => g.id), names: gates.map((g) => g.name) };
}

/* -------------------------------------------------------------------------- */
/* Approval request block parsing (shared by server and tests)                */
/* -------------------------------------------------------------------------- */

export const APPROVAL_KINDS = ['approval', 'password', 'secret', 'input'];
export const YES_NO_SUFFIX = String.raw`(?:\s*(?:\[|\()\s*(?:y\/n|yes\/no)\s*(?:\]|\)))?`;
export const CONFIRM_PROMPT_RE = new RegExp(
  String.raw`(?:^|\n)\s*(?:\[[^\]\n]{1,40}\]\s*)?(?:(?:do you want to (?:proceed|continue|allow|approve)|are you sure|allow|approve|confirm|permission(?: required)?|proceed)\b[^\n?]{0,90}\?${YES_NO_SUFFIX}|(?:\[|\()\s*(?:y\/n|yes\/no)\s*(?:\]|\)))\s*$`,
  'i'
);
export const APPROVAL_RE = /\[\[\s*nexus-approval\s*\]\]([\s\S]*?)\[\[\s*\/\s*nexus-approval\s*\]\]/gi;

const cleanLine = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** Pulls the last [[nexus-approval]] block out of a reply; returns { clean, approval } or null. */
export function parseApprovalBlock(text) {
  const raw = String(text || '');
  const blocks = [...raw.matchAll(APPROVAL_RE)];
  if (!blocks.length) return null;
  let parsed = null;
  for (const m of blocks.reverse()) {
    const body = m[1] || '';
    try {
      const j = JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1));
      const kind = APPROVAL_KINDS.includes(String(j.kind || '').toLowerCase()) ? String(j.kind).toLowerCase() : 'approval';
      const title = cleanLine(j.title || j.name, 120) || (kind === 'approval' ? 'Approval needed' : 'Secret needed');
      const prompt = cleanLine(j.prompt || j.message || j.reason, 600) || title;
      const why = cleanLine(j.why || j.context || j.for, 400);
      parsed = { kind, title, prompt, why };
      break;
    } catch {
      /* try the next block */
    }
  }
  if (!parsed) return null;
  const clean = raw.replace(APPROVAL_RE, '').trim();
  return { clean, approval: parsed };
}
