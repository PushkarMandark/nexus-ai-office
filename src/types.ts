export type ThoughtKind =
  | 'think'
  | 'plan'
  | 'read'
  | 'write'
  | 'run'
  | 'search'
  | 'note'
  | 'done'
  | 'error';

export interface Thought {
  kind: ThoughtKind;
  text: string;
  ts: number;
}

export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  costUsd?: number | null;
}

export type MessageStatus = 'done' | 'error' | 'stopped';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  ts: string;
  kind?: 'task' | 'handoff' | 'relay' | 'team' | 'visual' | 'rework' | 'goal';
  from?: { agentId: string; name: string; role: string; relay?: boolean; reply?: boolean };
  attachments?: Array<{ type: 'image'; path: string }>;
  visual?: {
    feedbackId?: string | null;
    url: string;
    title?: string;
    description: string;
    context?: string;
    selector?: string;
    tagName?: string;
    screenshot?: string | null;
    rect?: { x: number; y: number; width: number; height: number } | null;
  };
  status?: MessageStatus;
  runId?: string;
  modelId?: string;
  modelLabel?: string;
  effort?: string;
  provider?: string;
  durationMs?: number;
  usage?: Usage | null;
  steps?: Thought[];
  relays?: RelayInfo[];
}

export interface RelayInfo {
  to: string;
  toName?: string;
  task: string;
  needsReply?: boolean;
  status: 'queued' | 'skipped';
  reason?: string;
  kind?: 'relay' | 'reply';
}

/** A task waiting for its turn (server/queue.mjs). */
export interface QueuedTask {
  id: string;
  ts: string;
  params: { message: string; kind?: string };
}

/** Work either starts now or joins the agent's queue. */
export type StartResult =
  | { run: ActiveRun; userMessage: ChatMessage; queued?: undefined }
  | { queued: QueuedTask; agentId: string };

export interface AgentRuntime {
  queue?: QueuedTask[];
  /** Why the queue is waiting for the founder, if it is. */
  queueHeld?: string | null;
  modelId: string;
  effort: string;
  status: 'idle' | 'working' | 'error';
  lastRunStatus?: 'working' | 'done' | 'error' | 'stopped' | null;
  lastMessage: string;
  lastThought: Thought | null;
  lastThoughtAt: number | null;
  lastRunAt: string | null;
  sessions: Record<string, { id: string; updatedAt: string }>;
}

export interface Project {
  version: number;
  id: string;
  name: string;
  description: string;
  folder: string;
  createdAt: string;
  updatedAt: string;
  /** The CLI the whole office runs on; null until chosen. */
  cli?: string | null;
  agents: Record<string, AgentRuntime>;
  customAgents?: AgentDef[];
  firedBaseAgents?: string[];
  firedCustomAgents?: Array<{ agent: AgentDef; firedAt: string; state?: AgentRuntime | null }>;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  folder: string;
  createdAt: string;
  updatedAt: string;
  workingCount?: number;
}

export interface ActiveRun {
  runId: string;
  agentId: string;
  text: string;
  thought: Thought;
  steps: Thought[];
  startedAt: number;
  modelId: string;
  effort: string;
  modelLabel: string;
  provider: string;
  userMessageId: string;
  kind?: 'task' | 'handoff' | 'relay' | 'team' | 'visual' | 'rework' | 'goal';
  relayDepth?: number;
  relayBudgetRemaining?: number;
}

/** A finished task waiting for, or carrying, the founder's verdict. */
export interface TaskReview {
  id: string;
  agentId: string;
  name: string;
  task: string;
  report: string;
  finishedAt: string;
  durationMs: number;
  status: 'pending' | 'rework';
  kind?: string;
  team?: string[];
  reworkFailed?: boolean;
  rounds: Array<{ ts: string; checks: Record<string, boolean>; comment: string }>;
}

/** The goal the whole office is working on (server/goals.mjs). */
export interface Goal {
  id: string;
  text: string;
  leadId: string;
  checkerId: string | null;
  status: 'active' | 'paused' | 'reached' | 'stopped';
  phase: 'lead' | 'work' | 'verify';
  pausedReason: string | null;
  round: number;
  criteria: Array<{ text: string; met: boolean }>;
  tasks: Array<{ id: string; to: string; task: string; round: number; status: 'queued' | 'running' | 'done' | 'failed' }>;
  log: Array<{ ts: string; text: string }>;
}

export interface AppraisalRow {
  agentId: string;
  name: string;
  tasks: number;
  score: number;
  band: string;
  bonus: number;
}

export interface Performance {
  month: string;
  pool: number;
  checks: Array<{ id: string; label: string }>;
  quality: Record<string, number>;
  reworkCost: number;
  bands: Array<{ id: string; label: string }>;
  pipBelow: number;
  pipExit: number;
  current: AppraisalRow[];
  waiting: TaskReview[];
  appraisals: Array<{ month: string; settledAt: string; pool: number; rows: Array<AppraisalRow & { pipEvent: 'started' | 'extended' | 'passed' | null }> }>;
  pips: Record<string, { since: string; months: number; score: number; goal: number }>;
}

export interface ProjectDetailResponse {
  project: Project;
  chats: Record<string, ChatMessage[]>;
  activeRuns: ActiveRun[];
}

export interface AgentDef {
  id: string;
  row: number;
  col: number;
  name: string;
  firstName: string;
  role: string;
  shortRole: string;
  tagline: string;
  color: string;
  skills: string[];
  quickPrompts: string[];
  defaultModel: string;
  defaultEffort: string;
  pipeline: string[];
  github: { repo: string; why: string; label?: string }[];
  custom?: boolean;
  age?: number;
  gender?: string;
  avatarId?: string;
  summary?: string;
  jdTemplateId?: string | null;
  tasks?: string[];
  githubText?: string;
  appearance: {
    skin: string;
    hair: string;
    hairStyle: string;
    outfit: string;
    outfitAlt: string;
    pants: string;
    accent: string;
    glasses?: boolean;
    beard?: boolean;
    headphones?: boolean;
    headphonesColor?: string;
    lanyard?: boolean;
    hoodie?: boolean;
    cap?: boolean;
  };
  charter: string;
}

export type ProviderId = 'codex' | 'claude' | 'opencode';

export interface ModelDef {
  id: string;
  provider: ProviderId;
  modelArg: string;
  label: string;
  family: string;
  tag: string;
  description: string;
  efforts: string[];
  defaultEffort: string;
  group?: string;
  recommended?: boolean;
}

export interface EffortDef {
  id: string;
  label: string;
  hint: string;
}

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  vendor: string;
  cli: string;
  accent: string;
  blurb: string;
}

export interface ProviderStatus extends ProviderMeta {
  installed: boolean;
  authenticated: boolean;
  ready: boolean;
  version: string | null;
  note: string;
}

export interface FrameItem {
  src: string;
  name: string;
  caption?: string;
}

export interface FrameSequence {
  id: string;
  title: string;
  fps: number;
  notes?: string;
  dir: string;
  source: 'manifest' | 'auto';
  frames: FrameItem[];
  video?: { src: string; name: string } | null;
}

export interface AppConfig {
  appName: string;
  version: string;
  mode: string;
  platform: string;
  sep: string;
  workspaceRoot: string;
  storageDir: string;
  maxConcurrency: number;
}

export interface NexusBridge {
  isElectron: true;
  platform: string;
  minimize: () => void;
  toggleMaximize: () => void;
  close: () => void;
  isMaximized: () => Promise<boolean>;
  onMaximizedChange: (cb: (maximized: boolean) => void) => () => void;
  pickFolder: (startPath?: string) => Promise<string | null>;
  openFolder: (folder: string) => Promise<{ ok: boolean; error?: string | null }>;
  openExternal: (url: string) => Promise<{ ok: boolean }>;
  getInfo: () => Promise<{ name: string; version: string; platform: string; packaged: boolean; dev: boolean; electron: string }>;
  openReview: (options: { projectId: string; agentId: string; agentName: string; url: string; context?: string }) => Promise<{ ok: boolean; error?: string }>;
}

declare global {
  interface Window {
    nexus?: NexusBridge;
  }
}
