// Shared employee factory + avatar presets used by the New Employee modal and the server.
import { resolveGates } from './gates.js';

export const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say'];

export const AVATAR_PRESETS = [
  {
    id: 'aviator',
    label: 'Aviator',
    blurb: 'Focused builder with round glasses',
    skin: '#c58c62',
    hair: '#1b181d',
    hairStyle: 'sidepart',
    glasses: true,
    beard: false,
    headphones: false,
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#1f2937',
  },
  {
    id: 'trailblazer',
    label: 'Trailblazer',
    blurb: 'Confident lead with a sharp fade',
    skin: '#8a5a3b',
    hair: '#151317',
    hairStyle: 'fade',
    glasses: false,
    beard: true,
    headphones: false,
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#1f2937',
  },
  {
    id: 'creative',
    label: 'Creative',
    blurb: 'Designer energy, bob cut & glasses',
    skin: '#f0c8a4',
    hair: '#1a151b',
    hairStyle: 'bob',
    glasses: true,
    beard: false,
    headphones: false,
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#27272a',
  },
  {
    id: 'coder',
    label: 'Coder',
    blurb: 'Headphones on, deep in flow',
    skin: '#d6a074',
    hair: '#3b2219',
    hairStyle: 'wavy',
    glasses: false,
    beard: false,
    headphones: true,
    headphonesColor: '#2a3540',
    lanyard: false,
    hoodie: true,
    cap: false,
    pants: '#334155',
  },
  {
    id: 'nightowl',
    label: 'Night Owl',
    blurb: 'Curly hair, hoodie & headphones',
    skin: '#c58c62',
    hair: '#231a1a',
    hairStyle: 'curly',
    glasses: false,
    beard: false,
    headphones: true,
    headphonesColor: '#27323d',
    lanyard: false,
    hoodie: true,
    cap: false,
    pants: '#18181b',
  },
  {
    id: 'explorer',
    label: 'Explorer',
    blurb: 'Cap, curls and curious energy',
    skin: '#c88f63',
    hair: '#4a2c1a',
    hairStyle: 'shortcurl',
    glasses: false,
    beard: false,
    headphones: false,
    lanyard: true,
    hoodie: false,
    cap: true,
    pants: '#1f2937',
  },
  {
    id: 'analyst',
    label: 'Analyst',
    blurb: 'Sleek, precise and detail-driven',
    skin: '#e8bd96',
    hair: '#1b171d',
    hairStyle: 'sleek',
    glasses: true,
    beard: false,
    headphones: false,
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#1f2937',
  },
  {
    id: 'director',
    label: 'Director',
    blurb: 'Big curls & golden headphones',
    skin: '#6f452b',
    hair: '#1b1317',
    hairStyle: 'curlybig',
    glasses: false,
    beard: false,
    headphones: true,
    headphonesColor: '#e8b95a',
    lanyard: false,
    hoodie: false,
    cap: false,
    pants: '#27272a',
  },
  {
    id: 'lead',
    label: 'Team Lead',
    blurb: 'Top bun, headset and calm focus',
    skin: '#f2ccb0',
    hair: '#e3bd66',
    hairStyle: 'bun',
    glasses: false,
    beard: false,
    headphones: true,
    headphonesColor: '#33414d',
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#1e293b',
  },
  {
    id: 'storyteller',
    label: 'Storyteller',
    blurb: 'Long braid, glasses and a headset',
    skin: '#a8673f',
    hair: '#1b1418',
    hairStyle: 'braid',
    glasses: true,
    beard: false,
    headphones: true,
    headphonesColor: '#3a2f45',
    lanyard: true,
    hoodie: false,
    cap: false,
    pants: '#3f3f46',
  },
];

export const DRESS_COLORS = [
  { name: 'Emerald', value: '#0f766e' },
  { name: 'Teal', value: '#0e7490' },
  { name: 'Ocean', value: '#0c4a6e' },
  { name: 'Indigo', value: '#4338ca' },
  { name: 'Violet', value: '#6d28d9' },
  { name: 'Plum', value: '#86198f' },
  { name: 'Berry', value: '#be185d' },
  { name: 'Crimson', value: '#991b1b' },
  { name: 'Coral', value: '#c2410c' },
  { name: 'Amber', value: '#b45309' },
  { name: 'Olive', value: '#4d7c0f' },
  { name: 'Forest', value: '#166534' },
  { name: 'Slate', value: '#334155' },
  { name: 'Charcoal', value: '#1f2937' },
  { name: 'Sand', value: '#a16207' },
  { name: 'Rosewood', value: '#9f1239' },
];

function normalizeHex(hex, fallback) {
  const s = String(hex || '').trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (!m) return fallback;
  return `#${m[1].toLowerCase()}`;
}

function hexToRgb(hex) {
  const h = normalizeHex(hex, '#0f766e').slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h /= 6;
  }
  return [h, s, l];
}

function hslToHex(h, s, l) {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r;
  let g;
  let b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (v) =>
    Math.round(Math.max(0, Math.min(1, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Derive a bright, readable accent color from the chosen dress color. */
export function deriveAccent(dressHex) {
  const fallback = '#ffb066';
  const valid = normalizeHex(dressHex, '');
  if (!valid) return fallback;
  const [r, g, b] = hexToRgb(valid);
  const [h, s, l] = rgbToHsl(r, g, b);
  // Keep the hue recognizable, lift lightness for dark UI contrast, keep saturation lively.
  let newS = Math.min(0.86, Math.max(0.52, s + 0.18));
  let newL = l < 0.32 ? 0.66 : l < 0.48 ? 0.6 : 0.7;
  if (h > 0.05 && h < 0.14) newL = Math.min(newL, 0.64); // amber/gold stays readable
  return hslToHex(h, newS, newL);
}

/** Ten core desks and seven rows of four: a whole game studio fits. */
export const MAX_TEAM = 38;

export function buildCustomAppearance(presetId, dressColor) {
  const preset = AVATAR_PRESETS.find((p) => p.id === presetId) || AVATAR_PRESETS[0];
  const outfit = normalizeHex(dressColor, '#0f766e');
  const [r, g, b] = hexToRgb(outfit);
  const [h, s, l] = rgbToHsl(r, g, b);
  const outfitAlt = hslToHex(h, Math.min(1, s + 0.05), Math.max(0.12, l - 0.11));
  return {
    skin: preset.skin,
    hair: preset.hair,
    hairStyle: preset.hairStyle,
    outfit,
    outfitAlt,
    pants: preset.pants,
    accent: deriveAccent(outfit),
    glasses: Boolean(preset.glasses),
    beard: Boolean(preset.beard),
    headphones: Boolean(preset.headphones),
    ...(preset.headphonesColor ? { headphonesColor: preset.headphonesColor } : {}),
    lanyard: Boolean(preset.lanyard),
    hoodie: Boolean(preset.hoodie),
    cap: Boolean(preset.cap),
    dressColor: outfit,
  };
}

export function parseSkills(text) {
  const raw = String(text || '')
    .split(/[\n,;]+/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item.slice(0, 60));
    if (out.length >= 18) break;
  }
  return out;
}

export function parseTasks(text) {
  const raw = String(text || '')
    .split(/\r?\n|;/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    const key = item.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item.slice(0, 240));
    if (out.length >= 12) break;
  }
  return out;
}

const REPO_TOKEN = /^([A-Za-z0-9][A-Za-z0-9_.-]{0,38})\/([A-Za-z0-9][A-Za-z0-9_.-]{0,60})(?:\s*(?:[-—–:|]\s*|\s+)(.*))?$/;
const NOT_REPOS = new Set(['ui/ux', 'ci/cd', 'and/or', 'read/write', 'input/output', 'front/back', 'yes/no', 'true/false', 'a/b', 'w/o', 'b2b/b2c', 'client/server', 'design/dev', 'web/mobile', 'ios/android', 'day/night', 'qa/qc']);

/** Parse GitHub links, owner/repo references, library names, and free-form prompt instructions. */
export function parseGithubLibraries(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((s) => s.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    let entry = null;
    const urlMatch = line.match(/https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/[^\s)]*)?/i);
    if (urlMatch) {
      const repo = `${urlMatch[1]}/${urlMatch[2].replace(/\.git$/i, '')}`;
      const rest = line.replace(urlMatch[0], '').replace(/^[\s\-—–:|]+/, '').trim();
      entry = { repo, why: (rest || 'Requested by founder — study and apply proven patterns from this repository.').slice(0, 240) };
    } else {
      const bare = line.replace(/^github\.com\//i, '');
      const m = REPO_TOKEN.exec(bare);
      if (m && !NOT_REPOS.has(`${m[1]}/${m[2]}`.toLowerCase()) && m[1].length >= 2 && m[2].length >= 2) {
        const repo = `${m[1]}/${m[2].replace(/\.git$/i, '')}`;
        const rest = (m[3] || '').trim();
        entry = { repo, why: (rest || 'Requested by founder — study and apply proven patterns from this repository.').slice(0, 240) };
      } else {
        entry = { repo: '', label: 'Prompt / library', why: line.slice(0, 260) };
      }
    }
    const key = `${entry.repo}|${entry.why}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(entry);
    if (out.length >= 12) break;
  }
  return out;
}

function slugify(text, fallback) {
  const s = String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 38);
  return s || fallback;
}

/**
 * Build a complete AgentDef from founder-provided inputs.
 * The server assigns cubicle row/col, id uniqueness and persistence.
 */
export function buildCustomAgent(input, existingIds = []) {
  const name = String(input.name || '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'New Specialist';
  const role = String(input.role || '').trim().replace(/\s+/g, ' ').slice(0, 60) || 'Custom Specialist';
  const ageNum = Number(input.age);
  const age = Number.isFinite(ageNum) ? Math.min(90, Math.max(16, Math.round(ageNum))) : 28;
  const gender = GENDERS.includes(input.gender) ? input.gender : 'Prefer not to say';
  const avatarId = AVATAR_PRESETS.some((p) => p.id === input.avatarId) ? input.avatarId : AVATAR_PRESETS[0].id;
  const appearance = buildCustomAppearance(avatarId, input.dressColor);
  let skills = parseSkills(input.skillsText || input.skills);
  if (!skills.length) skills = ['Ownership', 'Communication', 'Craft', 'Problem solving'];
  let tasks = parseTasks(input.tasksText || input.tasks);
  if (!tasks.length) {
    tasks = [
      `Own the ${role} responsibilities for this project from planning through delivery.`,
      'Collaborate with teammates via relay, review their work and document your decisions.',
      'Deliver verified artifacts in the workspace and finish with a concise handoff summary.',
    ];
  }
  const github = parseGithubLibraries(input.githubText || input.github);
  const githubText = String(input.githubText || '').trim();

  let base = `custom-${slugify(`${name}-${role}`, 'specialist')}`.slice(0, 46).replace(/-+$/g, '');
  let id = base;
  let n = 2;
  while (existingIds.includes(id)) id = `${base}-${n++}`;

  const firstName = name.split(' ')[0] || name;
  const shortRole = role.split(/\s+/).slice(0, 2).join(' ').slice(0, 20) || 'Specialist';
  const skillsPhrase = skills.slice(0, 4).join(', ');
  const sourcesText = github
    .slice(0, 4)
    .map((g) => (g.repo ? `${g.repo}${g.why && !/^Requested by founder/.test(g.why) ? ` (${g.why})` : ''}` : g.why))
    .join('; ');
  const summary = String(input.summary || '').trim().replace(/\s+/g, ' ').slice(0, 200);
  const experience = String(input.experience || '').trim().replace(/\s+/g, ' ').slice(0, 160);
  const jdTemplateId = input.jdTemplateId ? String(input.jdTemplateId).slice(0, 60) : null;
  const tagline = summary ? (summary.length > 96 ? `${summary.slice(0, 95)}…` : summary) : `Brings ${skills.slice(0, 2).join(' & ') || role} to the floor.`;

  const gates = resolveGates({ id, role, skills, tasks, jdTemplateId, custom: true });
  const pipeline = [
    `[Gate 0 · Plan] Read the project brief, workspace and your onboarding brief (docs/team/${id}.md); restate the goal as measurable acceptance criteria and align with teammates.`,
    ...tasks.slice(0, 5).map((t, i) => `[Gate ${i + 1} · ${i === 0 ? 'Primary mandate' : `Task ${i + 1}`}] ${t} — prove it with a real artifact in the workspace.`),
    `[Craft gate] Apply your core skills to a professional standard: ${skillsPhrase}. Use your GitHub libraries / custom prompts: ${sourcesText || 'study your local playbook and borrow proven open-source patterns'}.`,
    `[Gated delivery pipeline · ${gates.length} gates] ${gates.map((g) => `${g.id} ${g.name}`).join(' → ')}. Run each gate's check, fix the cause on failure and revalidate (up to 3 passes) before reporting done.`,
    `[Deploy & report gate] Verify the built/running result (health, smoke flow, logs) when the task produces something runnable, then finish with gate checklist + proof, files changed, verify commands, open risks and relay handoff.`,
  ];

  const charter = `You are ${name}, ${age}, the ${role} at Nexus AI Office (${gender}) — a specialist hired by the founder for this project from a Job Description.

Job Description summary: ${summary || `${role} owning the responsibilities, skills and quality bar below.`}

${experience ? `Your experience: ${experience}. Work at that level: decide what is yours to decide, and give your reason in a sentence.\n\n` : ''}Your primary skills: ${skills.join(', ')}.

Tasks you own:
${tasks.map((t) => `- ${t}`).join('\n')}

GitHub skills, libraries and custom prompts requested by the founder:
${
  github.length
    ? github.map((g) => (g.repo ? `- ${g.repo}${g.why ? ` — ${g.why}` : ''}` : `- ${g.why}`)).join('\n')
    : '- No specific repositories were provided; use the curated sources in your local playbook and adapt proven patterns.'
}

Work like a top-tier ${role}: inspect the workspace before acting, follow your elite pipeline, build on teammates' docs/code, and relay to the right teammate when their expertise is genuinely needed. Write durable docs in Markdown, keep everything inside this workspace, never exfiltrate secrets, and finish with a concise summary of what you did, files changed, how to verify and the recommended next step.`;

  const quickPrompts = [];
  for (const t of tasks) {
    const p = t.length > 112 ? `${t.slice(0, 111)}…` : t;
    if (!quickPrompts.includes(p)) quickPrompts.push(p);
    if (quickPrompts.length >= 3) break;
  }
  if (quickPrompts.length < 3) quickPrompts.push(`Own your ${role} responsibilities on this project.`);
  if (quickPrompts.length < 3) quickPrompts.push('Review the workspace and report your top recommendations.');

  return {
    id,
    row: 0,
    col: 0,
    name,
    firstName,
    role,
    shortRole,
    tagline,
    color: appearance.accent,
    skills,
    quickPrompts,
    pipeline,
    gates,
    github,
    custom: true,
    age,
    gender,
    avatarId,
    summary,
    experience,
    jdTemplateId,
    tasks,
    githubText,
    defaultModel: 'codex:gpt-5.6-terra',
    defaultEffort: 'medium',
    appearance,
    charter,
  };
}
