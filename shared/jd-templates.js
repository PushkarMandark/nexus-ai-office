// Job Description (JD) templates used when hiring custom employees.
// The first ten mirror the built-in specialists; the extras cover common 2026 roles.
import { AGENTS } from './catalog.js';

const AVATAR_BY_AGENT = {
  backend: 'aviator',
  frontend: 'coder',
  designer: 'creative',
  qa: 'storyteller',
  pm: 'trailblazer',
  devops: 'lead',
  'business-po': 'analyst',
  whitehat: 'nightowl',
  'game-designer': 'explorer',
  composer: 'director',
};

const EXTRA_JD_TEMPLATES = [
  {
    id: 'jd-data-scientist',
    title: 'Data Scientist',
    role: 'Data Scientist',
    summary: 'Turns messy product and business data into experiments, models and decisions.',
    responsibilities: [
      'Frame product and business questions as measurable hypotheses and experiments.',
      'Explore data, build clean datasets and engineer reproducible analysis notebooks.',
      'Build, evaluate and document predictive or generative models with clear guardrails.',
      'Create dashboards and plain-language insight memos for Product, Design and Business.',
      'Partner with Backend and DevOps to productionize models and monitor data quality.',
    ],
    skills: ['Python', 'SQL', 'Statistics & experiments', 'Machine learning', 'Data visualization', 'Causal thinking'],
    github: [
      { repo: 'scikit-learn/scikit-learn', why: 'Reliable classical ML pipelines, evaluation and preprocessing patterns.' },
      { repo: 'huggingface/transformers', why: 'Modern model usage, fine-tuning and evaluation patterns.' },
      { repo: 'pandas-dev/pandas', why: 'Clean, reproducible data wrangling and analysis workflows.' },
      { repo: 'plotly/plotly.py', why: 'High-craft interactive charts and analytical dashboards.' },
    ],
    suggestedAvatar: 'analyst',
    suggestedDress: '#4338ca',
  },
  {
    id: 'jd-growth-marketer',
    title: 'Growth Marketer',
    role: 'Growth Marketer',
    summary: 'Finds repeatable channels and turns attention into activated, retained users.',
    responsibilities: [
      'Map the funnel from first touch to activation, retention and referral; identify the biggest leaks.',
      'Design positioning, landing pages and lifecycle campaigns with clear hypotheses and metrics.',
      'Run fast A/B tests on copy, onboarding and pricing; document wins and losses.',
      'Set up clean analytics events and weekly growth reports with actionable next bets.',
      'Coordinate launches with Product, Design and Frontend.',
    ],
    skills: ['Positioning & copywriting', 'Funnel analytics', 'Experimentation', 'SEO & content', 'Lifecycle & email', 'Pricing'],
    github: [
      { repo: 'PostHog/posthog', why: 'Product analytics, funnels, experiments and session insight patterns.' },
      { repo: 'GoogleChrome/lighthouse', why: 'Landing page speed and conversion-critical web quality checks.' },
      { repo: 'github/spec-kit', why: 'Spec-driven campaign briefs that engineers and designers can execute.' },
    ],
    suggestedAvatar: 'trailblazer',
    suggestedDress: '#c2410c',
  },
  {
    id: 'jd-technical-writer',
    title: 'Technical Writer',
    role: 'Technical Writer',
    summary: 'Makes complex products obvious with docs, tutorials and developer-grade clarity.',
    responsibilities: [
      'Audit the product and codebase; inventory every doc a user or developer needs.',
      'Write quickstarts, how-to guides, API references, troubleshooting pages and release notes.',
      'Test every tutorial end to end and fix steps that fail.',
      'Establish a docs style guide, information architecture and reusable templates.',
      'Keep documentation synced with shipped changes from Frontend, Backend and DevOps.',
    ],
    skills: ['Developer documentation', 'API references', 'Tutorials & quickstarts', 'Diagrams', 'Information architecture', 'Editing'],
    github: [
      { repo: 'github/spec-kit', why: 'Structured spec and plan documents that translate cleanly into user docs.' },
      { repo: 'othneildrew/Best-README-Template', why: 'Proven README structure and project storytelling.' },
      { repo: 'mkdocs/mkdocs', why: 'Project documentation sites with clean navigation and versioning.' },
      { repo: 'mermaid-js/mermaid', why: 'Diagrams-as-code for architecture and flow documentation.' },
    ],
    suggestedAvatar: 'analyst',
    suggestedDress: '#0c4a6e',
  },
  {
    id: 'jd-ai-automation-engineer',
    title: 'AI Automation Engineer',
    role: 'AI Automation Engineer',
    summary: 'Connects models, tools and workflows so the company runs itself reliably.',
    responsibilities: [
      'Map repetitive workflows and identify high-leverage automation opportunities.',
      'Design reliable LLM/tool pipelines with typed inputs, retries, evals and cost limits.',
      'Integrate APIs, MCP servers, webhooks and local CLIs with secure secret handling.',
      'Build evaluation suites and observability so automations can be trusted.',
      'Document every automation runbook and hand off UI hooks to Frontend.',
    ],
    skills: ['LLM pipelines', 'Tool / MCP integration', 'Python & TypeScript', 'Evals & guardrails', 'Workflow automation', 'Cost control'],
    github: [
      { repo: 'langchain-ai/langchain', why: 'Patterns for tool calling, retrieval, memory and agent orchestration.' },
      { repo: 'microsoft/autogen', why: 'Multi-agent conversation and workflow design patterns.' },
      { repo: 'modelcontextprotocol/servers', why: 'Reference MCP servers for connecting tools and data safely.' },
      { repo: 'github/spec-kit', why: 'Spec-driven workflow for designing dependable automation.' },
    ],
    suggestedAvatar: 'nightowl',
    suggestedDress: '#0f766e',
  },
];

/** All hiring templates: ten built-in JDs derived from the core team + extra 2026 roles. */
export const JD_TEMPLATES = [
  ...AGENTS.map((agent) => ({
    id: `jd-${agent.id}`,
    title: `${agent.role} — core team JD`,
    role: agent.role,
    summary: agent.tagline,
    responsibilities: [...agent.pipeline],
    skills: [...agent.skills],
    github: agent.github.map((g) => ({ ...g })),
    suggestedAvatar: AVATAR_BY_AGENT[agent.id] || 'aviator',
    suggestedDress: agent.appearance.outfit,
    coreRoleId: agent.id,
  })),
  ...EXTRA_JD_TEMPLATES,
];

export function getJdTemplate(id) {
  return JD_TEMPLATES.find((t) => t.id === id) || null;
}
