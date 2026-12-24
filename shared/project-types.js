// Kinds of project: who sits on the floor and which stages the team goes through.
// A project without a type keeps the ten built-in specialists and no fixed stages.
import { getJdTemplate } from './jd-templates.js';

/**
 * @typedef {{ id: string, name: string, share: number, owners: string[], work: string, proof: string, ask?: boolean }} Stage
 * `owners` are built-in agent ids or hiring template ids. `share` is the part of the schedule in percent.
 * `ask` stages end with the founder's approval, because what follows is expensive to redo.
 * @typedef {{ id: string, person?: string, experience?: string }} Hire
 * @typedef {{ id: string, label: string, hint: string, lead: string, checker: string, core: string[], hires: Hire[], stages: Stage[] }} ProjectType
 */

/** @type {ProjectType[]} */
export const PROJECT_TYPES = [
  {
    id: 'immersive-web',
    label: '3D / immersive website',
    hint: 'An agency team for a scroll-driven site with a 3D scene, built to win attention.',
    lead: 'jd-digital-producer',
    checker: 'jd-creative-director',
    core: ['frontend'],
    hires: [
      { id: 'jd-digital-producer' },
      { id: 'jd-creative-director' },
      { id: 'jd-art-director' },
      { id: 'jd-motion-designer', person: 'Elif Demir', experience: '8 years in motion design for brands, film titles and interfaces' },
      { id: 'jd-web-3d-artist' },
      { id: 'jd-creative-developer' },
    ],
    stages: [
      { id: 'concept', name: 'Concept', share: 5, owners: ['jd-creative-director'],
        work: 'One strong idea for the whole site, such as "you travel through the product as you scroll", with the story arc and references.',
        proof: 'docs/concept.md states the idea in one sentence, the story arc, the audience and what the site is not.' },
      { id: 'storyboard', name: 'Storyboard', share: 10, owners: ['jd-creative-director', 'jd-art-director', 'jd-motion-designer'],
        work: 'What happens at 0%, 25%, 50%, 75% and 100% of the scroll: picture, text, camera and transition.',
        proof: 'docs/storyboard.md plus one frame for each of the five scroll positions, published to Nexus Frames.' },
      { id: 'style-frames', name: 'Style frames & motion test', share: 10, owners: ['jd-art-director', 'jd-motion-designer', 'jd-web-3d-artist'], ask: true,
        work: 'Finished-looking frames and a short moving test that sell the look before anyone writes production code.',
        proof: 'At least three style frames and one motion test (video or animated page) in Nexus Frames, with type, colour and timing written down.' },
      { id: 'prototype', name: 'Technical prototype', share: 10, owners: ['jd-creative-developer', 'frontend'],
        work: 'A rough 3D scene with real scroll, to test feel and frame rate early.',
        proof: 'The prototype runs locally, and docs/prototype.md records the measured frame rate on a laptop and at phone size, with what has to change.' },
      { id: 'production', name: 'Production', share: 30, owners: ['jd-web-3d-artist', 'jd-art-director', 'jd-motion-designer', 'jd-creative-developer', 'frontend'],
        work: '3D, design and code run in parallel: final models, final pages and sections, the scene and the scroll animation.',
        proof: 'Every section of the storyboard exists in the site with final assets and real content, and the build passes.' },
      { id: 'polish', name: 'Polish', share: 25, owners: ['jd-creative-developer', 'jd-motion-designer', 'frontend', 'jd-creative-director'],
        work: 'Easing, the loading sequence, sound and micro-interactions. This is much of what separates award winners, so it gets a quarter of the schedule.',
        proof: 'docs/polish.md lists every refinement with its state, and the Creative Director’s review notes are all closed.' },
      { id: 'optimisation', name: 'Optimisation', share: 10, owners: ['jd-creative-developer', 'jd-web-3d-artist', 'frontend'],
        work: 'Compressed models and textures, fallbacks for phones and weak devices, and support for reduced motion.',
        proof: 'docs/performance.md shows file sizes before and after, measured loading and frame rate, a working phone fallback and reduced-motion behaviour.' },
    ],
  },
  {
    id: 'web-studio',
    label: 'Website or web app (lean studio)',
    hint: 'Five people who cover design, creative code, pages, backend and production.',
    lead: 'jd-digital-producer',
    checker: 'jd-product-designer-motion',
    core: ['backend'],
    hires: [
      { id: 'jd-digital-producer' },
      { id: 'jd-product-designer-motion' },
      { id: 'jd-creative-developer' },
      { id: 'jd-fullstack-developer', person: 'Arnav Kulkarni', experience: '9 years full-stack, strongest on the front end' },
    ],
    stages: [
      { id: 'scope', name: 'Scope & flows', share: 10, owners: ['jd-product-designer-motion'],
        work: 'The concept, the pages, the user flows and what is not included.',
        proof: 'docs/scope.md lists pages, flows, features and exclusions, each with what done means.' },
      { id: 'design', name: 'Design & motion prototype', share: 15, owners: ['jd-product-designer-motion'], ask: true,
        work: 'Visual design for the key pages and an animated prototype of the main interaction.',
        proof: 'Key pages for desktop and phone and one animated prototype in Nexus Frames, with tokens and timings written down.' },
      { id: 'prototype', name: 'Technical prototype', share: 10, owners: ['jd-creative-developer', 'jd-fullstack-developer'],
        work: 'The riskiest interaction and the page skeleton, running with real scroll and real routing.',
        proof: 'The prototype runs locally and docs/prototype.md records frame rate, loading time and open risks.' },
      { id: 'build', name: 'Build', share: 40, owners: ['jd-fullstack-developer', 'backend', 'jd-creative-developer', 'jd-product-designer-motion'],
        work: 'Pages, components, forms and dashboards; database, APIs, login, payments, email and admin; 3D, shaders and scroll animation, all in parallel.',
        proof: 'Every page and flow in the scope works end to end against the real API, and build and tests pass.' },
      { id: 'polish', name: 'Polish & checks', share: 15, owners: ['jd-product-designer-motion', 'jd-creative-developer', 'jd-fullstack-developer'],
        work: 'Easing, loading, empty and error states, and a walk through every flow as a visitor.',
        proof: 'docs/polish.md lists every finding with its state, and none that blocks a flow is open.' },
      { id: 'launch', name: 'Optimisation & launch', share: 10, owners: ['backend', 'jd-fullstack-developer', 'jd-creative-developer'],
        work: 'Speed, security, deployment and a way back if the release goes wrong.',
        proof: 'docs/launch.md shows measured loading speed, the security checks, the deployment steps and the rollback steps, tried once.' },
    ],
  },
  {
    id: 'software',
    label: 'Software product (full IT team)',
    hint: 'The core team plus a CTO, an architect, a tech lead and a UI/UX designer.',
    lead: 'pm',
    checker: 'qa',
    core: ['backend', 'frontend', 'designer', 'qa', 'pm', 'devops', 'business-po', 'whitehat'],
    hires: [
      { id: 'jd-cto' },
      { id: 'jd-software-architect', person: 'Farid Haddad', experience: '14 years designing systems that had to scale and stay simple' },
      { id: 'jd-tech-lead' },
      { id: 'jd-ui-ux-designer' },
    ],
    stages: [
      { id: 'discovery', name: 'Discovery', share: 10, owners: ['business-po', 'jd-ui-ux-designer'],
        work: 'Who the product is for, what they need to do, and what success is measured by.',
        proof: 'docs/requirements.md has users, stories with acceptance criteria, the first release scope and the measures of success.' },
      { id: 'architecture', name: 'Architecture', share: 15, owners: ['jd-cto', 'jd-software-architect', 'whitehat'],
        work: 'The technical strategy, the system design and the threats it has to withstand.',
        proof: 'docs/architecture/ holds the diagrams, the API and data contracts, the decision records and a threat model, approved by the CTO.' },
      { id: 'design', name: 'UX & UI design', share: 15, owners: ['jd-ui-ux-designer', 'designer'], ask: true,
        work: 'Flows, wireframes, the visual system and a prototype of the main flow.',
        proof: 'Every screen and state of the first release is in Nexus Frames, with the design tokens written down.' },
      { id: 'build', name: 'Build', share: 35, owners: ['jd-tech-lead', 'backend', 'frontend'],
        work: 'Backend and frontend in parallel on the agreed contracts, reviewed by the tech lead.',
        proof: 'Every story of the first release works end to end, and build, type check and tests pass.' },
      { id: 'verify', name: 'Test & security', share: 15, owners: ['qa', 'whitehat', 'jd-tech-lead'],
        work: 'Automated and manual tests against the acceptance criteria, and a security review of the result.',
        proof: 'docs/qa/ shows every acceptance criterion tested, and no fault or security finding of high severity is open.' },
      { id: 'release', name: 'Release', share: 10, owners: ['devops', 'jd-cto'],
        work: 'A repeatable deployment with monitoring, and the CTO’s decision to ship.',
        proof: 'docs/release.md has the deployment and rollback steps, tried once, the health checks, and the CTO’s sign-off.' },
    ],
  },
];

const BY_ID = new Map(PROJECT_TYPES.map((t) => [t.id, t]));

/** @returns {ProjectType | null} */
export const projectType = (id) => BY_ID.get(id) || null;

/** The hiring template of one team place, with the person and experience this team gives it. */
export function hireTemplate(hire) {
  const t = getJdTemplate(hire.id);
  return t ? { ...t, person: hire.person || t.person, experience: hire.experience || t.experience || '' } : null;
}

/**
 * Team members who fill one of the given places (a built-in id or a hiring template id).
 * @template {{ id: string, jdTemplateId?: string | null }} T
 * @param {string[]} places
 * @param {T[]} team
 * @returns {T[]}
 */
export const membersFor = (places, team) => team.filter((a) => places.includes(a.id) || (a.jdTemplateId && places.includes(a.jdTemplateId)));

/** Where a goal may stand next: the same stage, an earlier one to repair it, or the following one. Never a jump ahead. */
export function nextStage(type, currentId, wantedId) {
  const now = Math.max(0, type.stages.findIndex((s) => s.id === currentId));
  const wanted = type.stages.findIndex((s) => s.id === wantedId);
  if (wanted < 0) return { stage: type.stages[now], skipped: false };
  return { stage: type.stages[Math.min(wanted, now + 1)], skipped: wanted > now + 1 };
}

/** What the lead of a goal is told about the stages. `team` gives the ids to use. */
export function workflowText(type, team, stageId) {
  const now = Math.max(0, type.stages.findIndex((s) => s.id === stageId));
  const lines = type.stages.map((s, i) => {
    const owners = membersFor(s.owners, team).map((a) => a.id).join(', ') || 'nobody on the team — choose the closest person';
    return `${i + 1}. ${s.id} — ${s.name} (${s.share}% of the schedule) · owners: ${owners} · work: ${s.work} · proof: ${s.proof}${s.ask ? ' · ends with the founder’s approval' : ''}`;
  });
  return `# Workflow for this kind of project: ${type.label}
The team goes through these stages in order. Stage now: ${type.stages[now].id} (${now + 1} of ${type.stages.length}).
${lines.join('\n')}

These rules come before the general ones above:
- Give tasks to the owners of the stage now, and to nobody else unless an owner cannot go on without them. Owners of one stage work at the same time.
- Go to the next stage only when you have seen the proof of this one in the workspace. You may go back to repair a stage; you may not skip one.
- Use one criterion per stage, worded from its proof and kept in this order.
- Where a stage ends with the founder’s approval, answer "blocked" once its proof exists and ask the founder to look at it, unless they have approved it already.
- Add "stage": "<id>" to your block: the stage the tasks of this round belong to.`;
}

/** The same stages for people: written to .nexus/workflow.md in the project folder. */
export function workflowMarkdown(type, team) {
  const rows = type.stages.map((s, i) => {
    const owners = membersFor(s.owners, team).map((a) => `${a.name} (${a.role})`).join(', ') || '—';
    return `## ${i + 1}. ${s.name} · ${s.share}% of the schedule\n\n- **Owners:** ${owners}\n- **Work:** ${s.work}\n- **Proof before moving on:** ${s.proof}${s.ask ? '\n- **Ends with your approval**, because what follows is expensive to redo.' : ''}`;
  });
  return `# Workflow: ${type.label}\n\n${type.hint}\n\nGive the team a goal, and the lead takes it through these stages in order. Only the owners of the current stage get work, and a stage is left only when its proof exists in this folder.\n\n${rows.join('\n\n')}\n`;
}
