import type {
  ActiveRun,
  AgentDef,
  AgentRuntime,
  AppConfig,
  ChatMessage,
  EffortDef,
  FrameSequence,
  ModelDef,
  Project,
  ProjectDetailResponse,
  ProjectSummary,
  ProviderStatus,
} from './types';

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
  fireEmployee: (projectId: string, agentId: string) =>
    request<{ project: Project; firedAgent: AgentDef; wasBase: boolean; firedAt: string; summary: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(projectId)}/employees/${encodeURIComponent(agentId)}`,
      { method: 'DELETE' }
    ),
  listProjects: () => request<{ projects: ProjectSummary[] }>('/api/projects'),
  createProject: (body: { name: string; description: string; folder: string }) =>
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
    request<{ run: ActiveRun; userMessage: ChatMessage }>(
      `/api/projects/${encodeURIComponent(projectId)}/agents/${encodeURIComponent(agentId)}/run`,
      { method: 'POST', body: JSON.stringify({ message }) }
    ),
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
  handoff: (projectId: string, fromAgentId: string, toAgentId: string) =>
    request<{ run: ActiveRun; userMessage: ChatMessage }>(`/api/projects/${encodeURIComponent(projectId)}/handoff`, {
      method: 'POST',
      body: JSON.stringify({ fromAgentId, toAgentId }),
    }),
  teamTask: (projectId: string, message: string, leadAgentId: string) =>
    request<{ run: ActiveRun; userMessage: ChatMessage }>(`/api/projects/${encodeURIComponent(projectId)}/team-task`, {
      method: 'POST',
      body: JSON.stringify({ message, leadAgentId }),
    }),
  frames: (projectId: string) =>
    request<{ sequences: FrameSequence[]; scannedAt: string }>(`/api/projects/${encodeURIComponent(projectId)}/frames`),
  reviewTargets: (projectId: string) =>
    request<{ targets: string[] }>(`/api/projects/${encodeURIComponent(projectId)}/review-targets`),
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
