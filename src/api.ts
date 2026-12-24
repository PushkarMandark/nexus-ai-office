import type {
  ActiveRun,
  AgentDef,
  AgentRuntime,
  AppConfig,
  ChatMessage,
  EffortDef,
  FrameSequence,
  ModelDef,
  Goal,
  Performance,
  Project,
  QualityLevel,
  StartResult,
  ProjectDetailResponse,
  ProjectSummary,
  ProviderStatus,
} from './types';

export type ReviewFeedback = { checks: Record<string, boolean>; quality?: string; comment: string } | { skip: true };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, 'Nexus is not reachable. Restart the app and try again.');
  }
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : null) || `Request failed with status ${res.status}.`;
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export interface CatalogResponse {
  agents: AgentDef[];
  models: ModelDef[];
  efforts: EffortDef[];
  providers: ProviderStatus[];
  sources?: Record<string, string>;
  updatedAt: string;
}

export const api = {
  config: () => request<AppConfig>('/api/config'),
  catalog: (refresh = false) => request<CatalogResponse>(`/api/catalog${refresh ? '?refresh=1' : ''}`),
  providers: (refresh = false) => request<{ providers: ProviderStatus[] }>(`/api/providers${refresh ? '?refresh=1' : ''}`),
  addEmployee: (projectId: string, body: Record<string, unknown>) =>
    request<{ project: Project; agent: AgentDef; state: AgentRuntime; summary: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/employees`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  hireGameTeam: (projectId: string, templateIds: string[]) =>
    request<{ project: Project; agents: AgentDef[]; summary: ProjectSummary }>(`/api/projects/${encodeURIComponent(projectId)}/employees/team`, {
      method: 'POST',
      body: JSON.stringify({ templateIds }),
    }),
  /** Copies a clip or picture into the project. Returns its path there. */
  addReference: (projectId: string, file: File) =>
    request<{ file: string }>(`/api/projects/${encodeURIComponent(projectId)}/references?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    }).then((r) => r.file),
  studioIssue: (projectId: string, body: Record<string, unknown>) =>
    request<{ runId?: string; queued?: unknown; agentId?: string }>(`/api/projects/${encodeURIComponent(projectId)}/studio-issue`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  fireEmployee: (projectId: string, agentId: string) =>
    request<{ project: Project; firedAgent: AgentDef; wasBase: boolean; firedAt: string; summary: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/employees/${encodeURIComponent(agentId)}`,
      { method: 'DELETE' }
    ),
  listProjects: () => request<{ projects: ProjectSummary[] }>('/api/projects'),
  createProject: (body: { name: string; description: string; folder: string; type?: string }) =>
    request<{ project: ProjectSummary }>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  getProject: (id: string) => request<ProjectDetailResponse>(`/api/projects/${encodeURIComponent(id)}`),
  patchAgent: (projectId: string, agentId: string, body: { modelId?: string; effort?: string }) =>
    request<{ project: ProjectSummary; agent: AgentRuntime }>(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ agent: { id: agentId, ...body } }),
    }),
  setOfficeCli: (projectId: string, cli: string) =>
    request<{ project: ProjectSummary; cli: string; agents: Record<string, AgentRuntime> }>(
      `/api/projects/${encodeURIComponent(projectId)}`,
      { method: 'PATCH', body: JSON.stringify({ cli }) }
    ),
  deleteProject: (id: string) =>
    request<{ ok: boolean; removedId: string; folder: string }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  runAgent: (projectId: string, agentId: string, message: string) =>
    request<StartResult>(
      `/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/run`,
      { method: 'POST', body: JSON.stringify({ message }) }
    ),
  removeQueued: (projectId: string, agentId: string, itemId: string) =>
    request<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/queue/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  resumeQueue: (projectId: string, agentId: string) =>
    request<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/queue/resume`, { method: 'POST' }),
  acceptAsIs: (projectId: string, agentId: string) =>
    request<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/accept`, { method: 'POST', body: '{}' }),
  respondApproval: (projectId: string, approvalId: string, body: { decision: 'approve' | 'deny'; secret?: string }) =>
    request<{ ok: true; decision: 'approve' | 'deny'; approvalId: string; result: StartResult }>(
      `/api/projects/${encodeURIComponent(projectId)}/approvals/${encodeURIComponent(approvalId)}/respond`,
      { method: 'POST', body: JSON.stringify(body) }
    ),
  setQuality: (projectId: string, quality: QualityLevel) =>
    request<unknown>(`/api/projects/${encodeURIComponent(projectId)}`, { method: 'PATCH', body: JSON.stringify({ quality }) }),
  stopAgent: (projectId: string, agentId: string) =>
    request<{ stopped: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/stop`,
      { method: 'POST', body: '{}' }
    ),
  resetSession: (projectId: string, agentId: string) =>
    request<{ agent: AgentRuntime; reset: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/reset-session`,
      { method: 'POST', body: '{}' }
    ),
  goal: (projectId: string) => request<{ goal: Goal | null }>(`/api/projects/${encodeURIComponent(projectId)}/goal`),
  sendGoal: (projectId: string, body: { text: string; leadAgentId: string } | { action: string; note?: string }) =>
    request<{ goal: Goal }>(`/api/projects/${encodeURIComponent(projectId)}/goal`, { method: 'POST', body: JSON.stringify(body) }),
  performance: (projectId: string) =>
    request<{ performance: Performance }>(`/api/projects/${encodeURIComponent(projectId)}/performance`),
  submitReview: (projectId: string, reviewId: string, feedback: ReviewFeedback) =>
    request<{ performance: Performance }>(
      `/api/projects/${encodeURIComponent(projectId)}/reviews/${encodeURIComponent(reviewId)}`,
      { method: 'POST', body: JSON.stringify(feedback) }
    ),
  handoff: (projectId: string, fromAgentId: string, toAgentId: string) =>
    request<StartResult>(`/api/projects/${encodeURIComponent(projectId)}/handoff`, {
      method: 'POST',
      body: JSON.stringify({ fromAgentId, toAgentId }),
    }),
  teamTask: (projectId: string, message: string, leadAgentId: string) =>
    request<StartResult>(`/api/projects/${encodeURIComponent(projectId)}/team-task`, {
      method: 'POST',
      body: JSON.stringify({ message, leadAgentId }),
    }),
  frames: (projectId: string) =>
    request<{ sequences: FrameSequence[]; scannedAt: string }>(`/api/projects/${encodeURIComponent(projectId)}/frames`),
  reviewTargets: (projectId: string) =>
    request<{ targets: Array<{ url: string; running: boolean }> }>(`/api/projects/${encodeURIComponent(projectId)}/review-targets`),
  reviewCheck: (projectId: string, url: string) =>
    request<{ ok: true }>(`/api/projects/${encodeURIComponent(projectId)}/review-check`, { method: 'POST', body: JSON.stringify({ url }) }),
  assetUrl: (projectId: string, relPath: string) =>
    `/api/projects/${encodeURIComponent(projectId)}/asset?path=${encodeURIComponent(relPath)}`,
  openFolderApi: (projectId: string) =>
    request<{ ok: boolean; folder: string }>(`/api/projects/${encodeURIComponent(projectId)}/open-folder`, {
      method: 'POST',
      body: '{}',
    }),
  browseFolderApi: (start: string) =>
    request<{ path: string | null }>('/api/browse-folder', { method: 'POST', body: JSON.stringify({ start }) }),
};

export function assetUrl(projectId: string, relPath: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}/asset?path=${encodeURIComponent(relPath)}`;
}

export function formatClock(ts: string | number): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.floor(hr / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatDuration(ms?: number): string {
  if (!ms && ms !== 0) return '';
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(s < 10 ? 1 : 0)}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${Math.round(s % 60)}s`;
}

export function formatTokens(n?: number): string {
  if (!n) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k`;
  return String(n);
}

export function basename(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

export function parentDir(p: string): string {
  const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  return idx > 0 ? p.slice(0, idx) : p;
}
