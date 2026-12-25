// Kinds of project: who sits on the floor and which stages the team goes through.
// A project without a type keeps the ten built-in specialists and no fixed stages.
import { getJdTemplate } from './jd-templates.js';

/**
 * @typedef {{ id: string, name: string, share: number, owners: string[], checkers?: string[], work: string, proof: string, ask?: boolean }} Stage
 * `checkers` test the result of a stage they did not make, right after the team has left it.
 * `owners` are built-in agent ids or hiring template ids. `share` is the part of the schedule in percent.
 * `ask` stages end with the founder's approval, because what follows is expensive to redo.
 * @typedef {{ id: string, person?: string, experience?: string }} Hire
 * @typedef {{ id: string, label: string, hint: string, lead: string, checker: string, core: string[], hires: Hire[], optional?: Hire[], stages: Stage[] }} ProjectType
 * `optional` people are not seated at the start. Hired later, they own the stages that name them.
 */

/** @type {ProjectType[]} */
export const PROJECT_TYPES = [
  {
    id: 'immersive-web',
    label: '3D / immersive website',
    hint: 'An agency team for a scroll-driven site with a 3D scene, built to win attention.',
    lead: 'jd-digital-producer',
    checker: 'jd-creative-director',
    core: ['frontend', 'qa'],
    hires: [
      { id: 'jd-digital-producer' },
      { id: 'jd-creative-director' },
      { id: 'jd-art-director' },
      { id: 'jd-motion-designer', person: 'Elif Demir', experience: '8 years in motion design for brands, film titles and interfaces' },
      { id: 'jd-web-3d-artist' },
      { id: 'jd-creative-developer' },
      { id: 'jd-design-qa' },
      { id: 'jd-web-performance-tester' },
    ],
    // For a site that already has a backend, tests and URLs to keep, and for sound in the polish stage.
    optional: [
      { id: 'jd-backend', person: 'Arjun Rao', experience: '13 years building APIs, login and data models for content-heavy sites' },
      { id: 'jd-sound-designer', person: 'Mateus Oliveira', experience: '9 years of sound design for games, film and interactive sites' },
      // For an astrology site: they answer questions and check that content and calculations follow the tradition.
      { id: 'jd-jyotish-acharya' },
      { id: 'jd-panchang-specialist' },
      { id: 'jd-vastu-remedies' },
    ],
    stages: [
      { id: 'concept', name: 'Concept', share: 5, owners: ['jd-creative-director'], checkers: ['jd-design-qa', 'jd-jyotish-acharya'],
        work: 'One strong idea for the whole site, such as "you travel through the product as you scroll", with the story arc and references.',
        proof: 'docs/concept.md states the idea in one sentence, the story arc, the audience and what the site is not.' },
      { id: 'storyboard', name: 'Storyboard', share: 10, owners: ['jd-creative-director', 'jd-art-director', 'jd-motion-designer'], checkers: ['jd-design-qa'],
        work: 'What happens at 0%, 25%, 50%, 75% and 100% of the scroll: picture, text, camera and transition.',
        proof: 'docs/storyboard.md plus one frame for each of the five scroll positions, published to Nexus Frames.' },
      { id: 'style-frames', name: 'Style frames & motion test', share: 10, owners: ['jd-art-director', 'jd-motion-designer', 'jd-web-3d-artist'], checkers: ['jd-design-qa', 'jd-jyotish-acharya'], ask: true,
        work: 'Finished-looking frames and a short moving test that sell the look before anyone writes production code.',
        proof: 'At least three style frames and one motion test (video or animated page) in Nexus Frames, with type, colour and timing written down.' },
      { id: 'prototype', name: 'Technical prototype', share: 10, owners: ['jd-creative-developer', 'frontend'], checkers: ['jd-web-performance-tester', 'qa'],
        work: 'A rough 3D scene with real scroll, to test feel and frame rate early.',
        proof: 'The prototype runs locally, and docs/prototype.md records the measured frame rate on a laptop and at phone size, with what has to change.' },
      { id: 'production', name: 'Production', share: 30, owners: ['jd-web-3d-artist', 'jd-art-director', 'jd-motion-designer', 'jd-creative-developer', 'frontend', 'backend'], checkers: ['qa', 'jd-design-qa', 'jd-jyotish-acharya', 'jd-panchang-specialist', 'jd-vastu-remedies'],
        work: '3D, design and code run in parallel: final models, final pages and sections, the scene and the scroll animation.',
        proof: 'Every section of the storyboard exists in the site with final assets and real content, and the build passes.' },
      { id: 'polish', name: 'Polish', share: 25, owners: ['jd-creative-developer', 'jd-motion-designer', 'frontend', 'jd-creative-director', 'jd-sound-designer'], checkers: ['jd-design-qa', 'jd-web-performance-tester'],
        work: 'Easing, the loading sequence, sound and micro-interactions. This is much of what separates award winners, so it gets a quarter of the schedule.',
        proof: 'docs/polish.md lists every refinement with its state, and the Creative Director’s review notes are all closed.' },
      { id: 'optimisation', name: 'Optimisation', share: 10, owners: ['jd-creative-developer', 'jd-web-3d-artist', 'frontend'], checkers: ['jd-web-performance-tester', 'qa'],
        work: 'Compressed models and textures, fallbacks for phones and weak devices, and support for reduced motion.',
        proof: 'docs/performance.md shows file sizes before and after, measured loading and frame rate, a working phone fallback and reduced-motion behaviour.' },
    ],
  },
  {
    id: 'web-studio',
    label: 'Website or web app (lean studio)',
    hint: 'Five makers who cover design, creative code, pages, backend and production, and a tester.',
    lead: 'jd-digital-producer',
    checker: 'jd-product-designer-motion',
    core: ['backend', 'qa'],
    hires: [
      { id: 'jd-digital-producer' },
      { id: 'jd-product-designer-motion' },
      { id: 'jd-creative-developer' },
      { id: 'jd-fullstack-developer', person: 'Arnav Kulkarni', experience: '9 years full-stack, strongest on the front end' },
    ],
    stages: [
      { id: 'scope', name: 'Scope & flows', share: 10, owners: ['jd-product-designer-motion'], checkers: ['qa'],
        work: 'The concept, the pages, the user flows and what is not included.',
        proof: 'docs/scope.md lists pages, flows, features and exclusions, each with what done means.' },
      { id: 'design', name: 'Design & motion prototype', share: 15, owners: ['jd-product-designer-motion'], checkers: ['qa'], ask: true,
        work: 'Visual design for the key pages and an animated prototype of the main interaction.',
        proof: 'Key pages for desktop and phone and one animated prototype in Nexus Frames, with tokens and timings written down.' },
      { id: 'prototype', name: 'Technical prototype', share: 10, owners: ['jd-creative-developer', 'jd-fullstack-developer'], checkers: ['qa'],
        work: 'The riskiest interaction and the page skeleton, running with real scroll and real routing.',
        proof: 'The prototype runs locally and docs/prototype.md records frame rate, loading time and open risks.' },
      { id: 'build', name: 'Build', share: 40, owners: ['jd-fullstack-developer', 'backend', 'jd-creative-developer', 'jd-product-designer-motion'], checkers: ['qa'],
        work: 'Pages, components, forms and dashboards; database, APIs, login, payments, email and admin; 3D, shaders and scroll animation, all in parallel.',
        proof: 'Every page and flow in the scope works end to end against the real API, and build and tests pass.' },
      { id: 'polish', name: 'Polish & checks', share: 15, owners: ['jd-product-designer-motion', 'jd-creative-developer', 'jd-fullstack-developer'], checkers: ['qa'],
        work: 'Easing, loading, empty and error states, and a walk through every flow as a visitor.',
        proof: 'docs/polish.md lists every finding with its state, and none that blocks a flow is open.' },
      { id: 'launch', name: 'Optimisation & launch', share: 10, owners: ['backend', 'jd-fullstack-developer', 'jd-creative-developer'], checkers: ['qa'],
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
      { id: 'discovery', name: 'Discovery', share: 10, owners: ['business-po', 'jd-ui-ux-designer'], checkers: ['qa'],
        work: 'Who the product is for, what they need to do, and what success is measured by.',
        proof: 'docs/requirements.md has users, stories with acceptance criteria, the first release scope and the measures of success.' },
      { id: 'architecture', name: 'Architecture', share: 15, owners: ['jd-cto', 'jd-software-architect', 'whitehat'], checkers: ['jd-tech-lead'],
        work: 'The technical strategy, the system design and the threats it has to withstand.',
        proof: 'docs/architecture/ holds the diagrams, the API and data contracts, the decision records and a threat model, approved by the CTO.' },
      { id: 'design', name: 'UX & UI design', share: 15, owners: ['jd-ui-ux-designer', 'designer'], checkers: ['qa'], ask: true,
        work: 'Flows, wireframes, the visual system and a prototype of the main flow.',
        proof: 'Every screen and state of the first release is in Nexus Frames, with the design tokens written down.' },
      { id: 'build', name: 'Build', share: 35, owners: ['jd-tech-lead', 'backend', 'frontend'], checkers: ['qa', 'whitehat'],
        work: 'Backend and frontend in parallel on the agreed contracts, reviewed by the tech lead.',
        proof: 'Every story of the first release works end to end, and build, type check and tests pass.' },
      { id: 'verify', name: 'Test & security', share: 15, owners: ['qa', 'whitehat', 'jd-tech-lead'], checkers: ['jd-cto'],
        work: 'Automated and manual tests against the acceptance criteria, and a security review of the result.',
        proof: 'docs/qa/ shows every acceptance criterion tested, and no fault or security finding of high severity is open.' },
      { id: 'release', name: 'Release', share: 10, owners: ['devops', 'jd-cto'], checkers: ['qa'],
        work: 'A repeatable deployment with monitoring, and the CTO’s decision to ship.',
        proof: 'docs/release.md has the deployment and rollback steps, tried once, the health checks, and the CTO’s sign-off.' },
    ],
  },
  {
    id: 'tools-site',
    label: 'Developer tools & learning site',
    hint: 'A product team for a live site of browser tools, guides and translations that must keep its search ranking while it grows.',
    lead: 'pm',
    checker: 'jd-tech-lead',
    core: ['frontend', 'designer', 'qa', 'pm', 'devops', 'whitehat'],
    hires: [
      { id: 'jd-tech-lead' },
      { id: 'jd-site-reliability-engineer', person: 'Tunde Bakare', experience: '14 years on call for Linux, networks and production services' },
      { id: 'jd-platform-engineer' },
      { id: 'jd-cicd-engineer' },
      { id: 'jd-observability-engineer' },
      { id: 'jd-cloud-architect', person: 'Soo-ah Han', experience: '13 years designing AWS accounts, networks and IAM for regulated companies' },
      { id: 'jd-technical-seo' },
      { id: 'jd-seo-analyst' },
      { id: 'jd-product-researcher' },
      { id: 'jd-keyword-researcher' },
      { id: 'jd-competitor-analyst' },
      { id: 'jd-growth-marketer', person: 'Camila Duarte', experience: '9 years of search and growth work for developer tools' },
      { id: 'jd-technical-writer', person: 'Hannah Weiss', experience: '10 years writing documentation, tutorials and courses for engineers' },
      { id: 'jd-content-writer', person: 'Aoife Brennan', experience: '7 years writing search-led articles for engineers' },
      { id: 'jd-devops-blogger' },
      { id: 'jd-content-editor' },
      { id: 'jd-localization-specialist', person: 'Julien Moreau', experience: '11 years localising technical products into German, Spanish, French and Portuguese' },
      { id: 'jd-web-performance-tester' },
    ],
    // A second pair of hands for tools, or a larger redesign.
    optional: [
      { id: 'jd-fullstack-developer', person: 'Minh Tran', experience: '8 years building browser tools in TypeScript and WebAssembly' },
      { id: 'jd-ui-ux-designer' },
    ],
    stages: [
      { id: 'research', name: 'Research', share: 10, owners: ['jd-product-researcher', 'jd-keyword-researcher', 'jd-competitor-analyst', 'jd-seo-analyst'], checkers: ['jd-growth-marketer', 'jd-tech-lead'],
        work: 'What the site lacks and what would bring more engineers: an audit of the site as a visitor, the keywords with their demand and the site’s position, how competing sites compare, where the traffic comes from, and which features people ask for.',
        proof: 'docs/research/ holds the site audit, the keyword table, the competitor comparison, the traffic reading and a ranked list of features and articles, each with its evidence and source; estimates are marked as estimates.' },
      { id: 'pick', name: 'Pick & baseline', share: 5, owners: ['jd-growth-marketer', 'jd-seo-analyst'], checkers: ['jd-tech-lead'],
        work: 'Choose the change from the research, the audits and open issues in the repository. Name the pages that earn the traffic today, and record the site as search engines see it before anything changes.',
        proof: 'A brief in docs/plans/ names the change, the data behind it, the pages it touches, the pages that must not get worse and what is out of scope; a record of every address with its title, description, canonical and language links is saved.' },
      { id: 'spec', name: 'Spec & reference cases', share: 15, owners: ['jd-site-reliability-engineer', 'jd-platform-engineer', 'jd-tech-lead'], checkers: ['qa', 'jd-technical-seo'],
        work: 'Exact behaviour, pinned to the real tool, RFC or vendor documentation, with input and expected output for every case, what must never leave the browser, and which addresses, titles and links stay as they are.',
        proof: 'The brief holds the behaviour, the edge cases, a table of reference cases with their sources, the files to add or change, and a redirect for every address that moves.' },
      { id: 'build', name: 'Build', share: 25, owners: ['frontend', 'designer', 'jd-tech-lead', 'jd-fullstack-developer'], checkers: ['qa', 'jd-cicd-engineer', 'jd-observability-engineer'],
        work: 'The engine with its tests first, then the page and its interactive part, in the repository’s own file pattern and design rules. Existing tools and pages keep working.',
        proof: 'The reference cases are unit tests that pass, the page works by keyboard, and type check, the existing tests and the build pass.' },
      { id: 'content', name: 'Content & translations', share: 15, owners: ['jd-technical-writer', 'jd-content-writer', 'jd-devops-blogger', 'jd-growth-marketer', 'jd-localization-specialist'], checkers: ['jd-content-editor', 'jd-cloud-architect', 'jd-site-reliability-engineer'],
        work: 'The explanation on the page, the guide or article that goes with it, titles and descriptions for search, internal links, and every language the site has.',
        proof: 'Every touched page has its text, metadata and links in each language, and commands and facts in it were run or checked against the source.' },
      { id: 'search-safety', name: 'Search safety', share: 10, owners: ['jd-technical-seo', 'jd-seo-analyst'], checkers: ['qa'],
        work: 'Compare the built site with the record from the first stage: addresses, titles, descriptions, canonicals, language links, structured data, the sitemap, robots rules and internal links.',
        proof: 'docs/qa/search-surface.md lists every difference, and each one is planned in the brief, redirected or repaired. No address is lost.' },
      { id: 'verify', name: 'Verify', share: 10, owners: ['qa', 'whitehat', 'jd-web-performance-tester'], checkers: ['jd-tech-lead'], ask: true,
        work: 'Unit and browser tests, accessibility, the promise that input is never sent anywhere, the content security policy, and page weight and speed.',
        proof: 'docs/qa/ records type check, tests, the build with its own checks and browser tests as passing, zero requests while typing, and measured page weight before and after.' },
      { id: 'release', name: 'Release & measure', share: 10, owners: ['devops', 'jd-cicd-engineer', 'jd-growth-marketer'], checkers: ['qa', 'jd-technical-seo'],
        work: 'The changelog, a branch ready for a pull request, the rollback, and what to measure afterwards. Pushing and deploying wait for the founder.',
        proof: 'docs/release.md lists what changed, how to roll it back, the commands the founder runs to ship, and the search figures to compare in four weeks with the level at which the change is rolled back.' },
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
export const membersFor = (places, team) =>
  team.filter((a) => {
    // Somebody hired from a core-team description (jd-backend) fills the built-in place (backend).
    const jd = a.jdTemplateId || '';
    return places.includes(a.id) || (jd && (places.includes(jd) || places.includes(jd.replace(/^jd-/, ''))));
  });

/** Where a goal may stand next: the same stage, an earlier one to repair it, or the following one. Never a jump ahead. */
export function nextStage(type, currentId, wantedId) {
  const now = Math.max(0, type.stages.findIndex((s) => s.id === currentId));
  const wanted = type.stages.findIndex((s) => s.id === wantedId);
  if (wanted < 0) return { stage: type.stages[now], skipped: false };
  return { stage: type.stages[Math.min(wanted, now + 1)], skipped: wanted > now + 1 };
}

/** What a tester is asked to do with a stage somebody else made. */
export const checkTask = (stage, agent) => `# Check of the stage "${stage.name}"
You did not make this work, and your job is to find out whether it is good enough to build on. Judge what belongs to your field as ${agent.role}, and leave the rest to the other testers.
What the stage had to deliver: ${stage.work}
Proof that was asked for: ${stage.proof}

Open the files and look at the frames. Run the app, the build and the tests where there are any, and measure what can be measured. Do not fix anything and do not trust a report: check it yourself.
Start your answer with PASS or FAIL. Then list each fault with the file, how to see it and how serious it is, and say what you could not check.`;

/** What the lead of a goal is told about the stages. `team` gives the ids to use. */
export function workflowText(type, team, stageId) {
  const now = Math.max(0, type.stages.findIndex((s) => s.id === stageId));
  const lines = type.stages.map((s, i) => {
    const owners = membersFor(s.owners, team).map((a) => a.id).join(', ') || 'nobody on the team — choose the closest person';
    const checkers = membersFor(s.checkers || [], team).map((a) => a.id).join(', ');
    return `${i + 1}. ${s.id} — ${s.name} (${s.share}% of the schedule) · owners: ${owners} · work: ${s.work} · proof: ${s.proof}${checkers ? ` · checked by: ${checkers}` : ''}${s.ask ? ' · ends with the founder’s approval' : ''}`;
  });
  return `# Workflow for this kind of project: ${type.label}
The team goes through these stages in order. Stage now: ${type.stages[now].id} (${now + 1} of ${type.stages.length}).
${lines.join('\n')}

These rules come before the general ones above:
- Give tasks to the owners of the stage now, and to nobody else unless an owner cannot go on without them. Owners of one stage work at the same time.
- Go to the next stage only when you have seen the proof of this one in the workspace. You may go back to repair a stage; you may not skip one.
- Use one criterion per stage, worded from its proof and kept in this order.
- Where a stage ends with the founder’s approval, answer "blocked" once its proof exists and ask the founder to look at it, unless they have approved it already.
- Testers check every stage right after the team has left it, while the next one is under way, and the last stage before the goal counts as reached. Nexus hands out those checks itself, so do not give them yourself. When a check says FAIL, give the repair to an owner of that stage in the next round, and go no further until it is repaired.
- Add "stage": "<id>" to your block: the stage the tasks of this round belong to.`;
}

/** The same stages for people: written to .nexus/workflow.md in the project folder. */
export function workflowMarkdown(type, team) {
  const rows = type.stages.map((s, i) => {
    const owners = membersFor(s.owners, team).map((a) => `${a.name} (${a.role})`).join(', ') || '—';
    const checkers = membersFor(s.checkers || [], team).map((a) => `${a.name} (${a.role})`).join(', ');
    return `## ${i + 1}. ${s.name} · ${s.share}% of the schedule\n\n- **Owners:** ${owners}\n- **Work:** ${s.work}\n- **Proof before moving on:** ${s.proof}${checkers ? `\n- **Checked afterwards by:** ${checkers}` : ''}${s.ask ? '\n- **Ends with your approval**, because what follows is expensive to redo.' : ''}`;
  });
  return `# Workflow: ${type.label}\n\n${type.hint}\n\nGive the team a goal, and the lead takes it through these stages in order. Only the owners of the current stage get work, and a stage is left only when its proof exists in this folder.\n\n${rows.join('\n\n')}\n`;
}
