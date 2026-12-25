import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, LoaderCircle, Plus, RefreshCw } from 'lucide-react';
import { AGENTS, MODELS } from './agents';
import { api, type ReviewFeedback } from './api';
import type {
  ActiveRun,
  AgentDef,
  AgentRuntime,
  AppConfig,
  ChatMessage,
  ModelDef,
  Goal,
  Performance,
  Project,
  ProjectSummary,
  ProviderStatus,
  TaskReview,
  FrameSequence,
} from './types';
import { OfficeScene, type FocusRequest } from './three/OfficeScene';
import { WindowBar } from './components/WindowBar';
import { Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { AgentPanel } from './components/AgentPanel';
import { NewProjectModal } from './components/NewProjectModal';
import { NewEmployeeModal } from './components/NewEmployeeModal';
import { TeamTaskModal } from './components/TeamTaskModal';
import { GoalModal } from './components/GoalModal';
import { PerformanceModal } from './components/PerformanceModal';
import { WorkBoardModal } from './components/WorkBoardModal';
import { TaskReportModal } from './components/TaskReportModal';
import { FrameStudio } from './components/FrameStudio';
import { GameTeamModal } from './components/GameTeamModal';
import { VisualReviewModal } from './components/VisualReviewModal';
import { SecureTerminalModal } from './components/SecureTerminalModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { WelcomeOverlay } from './components/WelcomeOverlay';
import { Toasts, type ToastItem, type ToastKind } from './components/Toast';

/** A reworked task is a new report of the same review. */
const reportKey = (r: TaskReview) => `${r.id}:${r.rounds.length}:${r.finishedAt}`;

function emptyChats(): Record<string, ChatMessage[]> {
  return Object.fromEntries(AGENTS.map((a) => [a.id, [] as ChatMessage[]]));
}

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [models, setModels] = useState<ModelDef[]>(MODELS);
  const [catalogUpdatedAt, setCatalogUpdatedAt] = useState('');

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [runs, setRuns] = useState<Record<string, ActiveRun>>({});

  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [focus, setFocus] = useState<FocusRequest>({ agentId: null, nonce: 1 });
  const [showNewProject, setShowNewProject] = useState(false);
  const [showAddEmployee, setShowAddEmployee] = useState(false);
  const [showTeamTask, setShowTeamTask] = useState(false);
  const [showFrames, setShowFrames] = useState(false);
  const [frameVersion, setFrameVersion] = useState(0);
  const [showGameTeam, setShowGameTeam] = useState(false);
  const [frameStartId, setFrameStartId] = useState<string | null>(null);
  const [frameCount, setFrameCount] = useState(0);
  const [performance, setPerformance] = useState<Performance | null>(null);
  const [showPerformance, setShowPerformance] = useState(false);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [showGoal, setShowGoal] = useState(false);
  const [showWork, setShowWork] = useState(false);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  /** Reports that must not open by themselves (again): put off, or already waiting at start. */
  const [quietReports, setQuietReports] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [ghosts, setGhosts] = useState<Array<{ agent: AgentDef; state: AgentRuntime }>>([]);
  const [fireTargetId, setFireTargetId] = useState<string | null>(null);
  const [firing, setFiring] = useState(false);
  const [visualReview, setVisualReview] = useState<{ agentId: string; context: string } | null>(null);
  const [approvalAgentId, setApprovalAgentId] = useState<string | null>(null);
  const [draftClearToken, setDraftClearToken] = useState(0);
  const ghostTimers = useRef<Map<string, number>>(new Map());

  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 1040);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showOverlays, setShowOverlays] = useState(true);
  const [lightsOff, setLightsOff] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('nexus:lights-off') === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('nexus:lights-off', lightsOff ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [lightsOff]);
  // Kept in a cookie: the desktop app gets a new port at every start, and localStorage is per port.
  const [still, setStill] = useState(() => /(^|; )nexus-animations-off=1/.test(document.cookie));
  useEffect(() => {
    document.documentElement.classList.toggle('is-still', still);
    document.cookie = `nexus-animations-off=${still ? 1 : 0}; max-age=31536000; path=/; samesite=strict`;
  }, [still]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);

  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailReload, setDetailReload] = useState(0);

  const activeIdRef = useRef<string | null>(null);
  const teamMapRef = useRef<Record<string, AgentDef>>(Object.fromEntries(AGENTS.map((a) => [a.id, a])));
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const activeProject = project && project.id === activeId ? project : null;
  const team = useMemo<AgentDef[]>(() => {
    const fired = new Set(activeProject?.firedBaseAgents || []);
    return [...AGENTS.filter((a) => !fired.has(a.id)), ...(activeProject?.customAgents || [])];
  }, [activeProject?.customAgents, activeProject?.firedBaseAgents]);
  const teamMap = useMemo<Record<string, AgentDef>>(
    () => Object.fromEntries(team.map((a) => [a.id, a])),
    [team]
  );
  teamMapRef.current = teamMap;

  const notify = useCallback((text: string, kind: ToastKind = 'info', action?: ToastItem['action']) => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-3), { id, kind, text, action }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, action ? 15000 : kind === 'error' ? 6500 : 4600);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearGhosts = useCallback(() => {
    for (const timer of ghostTimers.current.values()) window.clearTimeout(timer);
    ghostTimers.current.clear();
    setGhosts([]);
  }, []);

  const bumpProject = useCallback((pid: string, updatedAt?: string) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === pid ? { ...p, updatedAt: updatedAt || new Date().toISOString() } : p))
    );
  }, []);

  /* ----------------------------- boot ----------------------------- */
  const boot = useCallback(async () => {
    setBooting(true);
    setBootError('');
    try {
      const [cfg, list, catalog] = await Promise.all([api.config(), api.listProjects(), api.catalog(false)]);
      setConfig(cfg);
      setProviders(catalog.providers);
      setModels(catalog.models);
      setCatalogUpdatedAt(catalog.updatedAt);
      setProjects(list.projects);
      setActiveId((prev) => {
        if (prev && list.projects.some((p) => p.id === prev)) return prev;
        return list.projects[0]?.id ?? null;
      });
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Could not reach the local Nexus service.');
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    void boot();
  }, [boot]);

  const refreshProviders = useCallback(async () => {
    setProvidersLoading(true);
    try {
      const res = await api.catalog(true);
      setProviders(res.providers);
      setModels(res.models);
      setCatalogUpdatedAt(res.updatedAt);
      const clis = res.providers.filter((p) => p.ready).length;
      notify(`CLIs & model catalog refreshed — ${res.models.length} models across ${clis} connected CLI${clis === 1 ? '' : 's'}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not refresh CLIs and models.', 'error');
    } finally {
      setProvidersLoading(false);
    }
  }, [notify]);

  // After a sign-in in Terminal, coming back to Nexus shows the result at once.
  const signingIn = useRef(false);
  const signIn = useCallback(
    async (providerId: string) => {
      const res = await window.nexus?.signIn(providerId);
      if (res?.ok) {
        signingIn.current = true;
        notify('Sign in in the Terminal window, then come back to Nexus.', 'info');
      } else notify(res?.error || 'The sign-in could not be opened.', 'error');
    },
    [notify],
  );

  // Keep the live CLI/model catalog fresh automatically (poll + focus) without blocking the UI.
  useEffect(() => {
    let alive = true;
    const refresh = async (changed = false) => {
      if (!changed && document.visibilityState === 'hidden') return;
      try {
        const res = await api.catalog(changed || signingIn.current);
        if (!alive) return;
        setProviders(res.providers);
        setModels(res.models);
        setCatalogUpdatedAt(res.updatedAt);
        signingIn.current = false;
      } catch {
        /* keep the last known catalog */
      }
      // Projects can appear or go without this window: another window, or the local API.
      try {
        const list = await api.listProjects();
        if (!alive) return;
        setProjects(list.projects);
        setActiveId((prev) => (prev && list.projects.some((p) => p.id === prev) ? prev : list.projects[0]?.id ?? null));
      } catch {
        /* keep the last known list */
      }
    };
    const timer = window.setInterval(() => void refresh(), 120000);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const offTools = window.nexus?.onToolsChanged?.(() => void refresh(true));
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      offTools?.();
    };
  }, []);

  /* --------------------- active project + SSE --------------------- */
  const applyRunStarted = useCallback((pid: string, run: ActiveRun, userMessage: ChatMessage) => {
    setRuns((prev) => {
      if (prev[run.agentId]?.runId === run.runId) return prev;
      return { ...prev, [run.agentId]: run };
    });
    setChats((prev) => {
      const list = prev[run.agentId] || [];
      if (list.some((m) => m.id === userMessage.id)) return prev;
      return { ...prev, [run.agentId]: [...list, userMessage] };
    });
    setProject((prev) => {
      if (!prev || prev.id !== pid) return prev;
      const st = prev.agents[run.agentId];
      if (!st) return prev;
      return {
        ...prev,
        agents: {
          ...prev.agents,
          [run.agentId]: {
            ...st,
            status: 'working',
            lastRunStatus: 'working',
            lastThought: run.thought,
            lastThoughtAt: run.thought.ts,
          },
        },
      };
    });
  }, []);

  useEffect(() => {
    const pid = activeId;
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
    if (!pid) {
      setProject(null);
      setChats({});
      setRuns({});
      setFrameCount(0);
      setShowFrames(false);
      setShowTeamTask(false);
      setShowAddEmployee(false);
      setShowWork(false);
      setFireTargetId(null);
      setVisualReview(null);
      setApprovalAgentId(null);
      clearGhosts();
      setDetailLoading(false);
      setDetailError('');
      return;
    }

    let cancelled = false;
    let es: EventSource | null = null;
    let openCount = 0;
    let synced = false;
    let initialLoadDone = false;
    let flushPending = () => {};
    const pendingEvents: any[] = [];
    setDetailLoading(true);
    setDetailError('');
    setProject(null);
    setChats({});
    setRuns({});
    setFrameCount(0);
    setPerformance(null);
    setShowPerformance(false);
    setOpenReportId(null);
    setGoal(null);
    setShowGoal(false);
    setShowWork(false);

    // Newest video or model seen so far; null until the first scan, so old work is not announced.
    let newest: number | null = null;
    const refreshFrames = (by?: string) => {
      api
        .frames(pid)
        .then((res) => {
          if (cancelled) return;
          setFrameCount(res.sequences.length);
          const last = res.sequences.reduce<FrameSequence | null>((a, s) => ((s.updatedAt || 0) > (a?.updatedAt || 0) ? s : a), null);
          const isNew = newest !== null && (last?.updatedAt || 0) > newest;
          newest = Math.max(newest || 0, last?.updatedAt || 0);
          if (by) setFrameVersion((n) => n + 1);
          if (by && last && isNew) {
            notify(`${by} made ${last.model ? 'a 3D model' : last.video?.audio ? 'a sound' : last.video ? 'a video' : 'pictures'}: ${last.title}`, 'success', {
              label: last.video?.audio ? 'Listen' : last.video ? 'Watch' : 'Look',
              run: () => {
                setFrameStartId(last.id);
                setShowFrames(true);
              },
            });
          }
        })
        .catch(() => {});
    };

    const load = async (isReconnect = false) => {
      try {
        const res = await api.getProject(pid);
        if (cancelled) return;
        setProject(res.project);
        setChats({ ...emptyChats(), ...res.chats });
        setRuns(Object.fromEntries(res.activeRuns.map((r) => [r.agentId, r])));
        setDetailError('');
        refreshFrames();
        void api
          .goal(pid)
          .then((r) => {
            if (!cancelled) setGoal(r.goal);
          })
          .catch(() => {});
        void api
          .performance(pid)
          .then(({ performance: p }) => {
            if (cancelled) return;
            setPerformance(p);
            // After a reconnect, a report that arrived meanwhile should still open.
            if (!isReconnect) setQuietReports(new Set(p.waiting.map(reportKey)));
          })
          .catch(() => {});
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : 'Could not load the project.';
        if (isReconnect) notify(msg, 'error');
        else setDetailError(msg);
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    };

    const connect = () => {
      es = new EventSource(`/api/projects/${encodeURIComponent(pid)}/events`);
      esRef.current = es;
      es.onopen = () => {
        openCount += 1;
        // After an automatic reconnect (or if the stream opens after the first load), re-sync.
        if (openCount > 1) {
          synced = false;
          void load(true).finally(() => {
            if (!cancelled) flushPending();
          });
        } else if (initialLoadDone && !synced) {
          flushPending();
        }
      };
      const handleEvent = (ev: any) => {
        if (cancelled || !ev || !ev.type) return;

        if (ev.type === 'run:started') {
          applyRunStarted(pid, ev.run, ev.userMessage);
          if (ev.userMessage?.kind === 'visual' && !ev.userMessage.visual?.file) setDraftClearToken((n) => n + 1);
          bumpProject(pid, ev.projectUpdatedAt);
          return;
        }
        if (ev.type === 'thought') {
          const { agentId, runId, thought } = ev;
          setRuns((prev) => {
            const r = prev[agentId];
            if (!r || r.runId !== runId) return prev;
            if (r.thought && r.thought.ts === thought.ts && r.thought.text === thought.text) return prev;
            return { ...prev, [agentId]: { ...r, thought, steps: [...r.steps.slice(-159), thought] } }; // the server keeps 160 as well
          });
          setProject((prev) => {
            if (!prev || prev.id !== pid) return prev;
            const st = prev.agents[agentId];
            if (!st) return prev;
            return {
              ...prev,
              agents: { ...prev.agents, [agentId]: { ...st, lastThought: thought, lastThoughtAt: thought.ts } },
            };
          });
          return;
        }
        if (ev.type === 'run:delta') {
          const { agentId, runId, delta } = ev;
          setRuns((prev) => {
            const r = prev[agentId];
            if (!r || r.runId !== runId) return prev;
            return { ...prev, [agentId]: { ...r, text: r.text + delta } };
          });
          return;
        }
        if (ev.type === 'run:done') {
          const { agentId, runId, status, message, agent, projectUpdatedAt } = ev;
          setRuns((prev) => {
            const r = prev[agentId];
            if (!r) return prev;
            if (r.runId !== runId) return prev;
            const next = { ...prev };
            delete next[agentId];
            return next;
          });
          setChats((prev) => {
            const list = prev[agentId] || [];
            if (list.some((m) => m.id === message.id)) return prev;
            return { ...prev, [agentId]: [...list, message] };
          });
          setProject((prev) => {
            if (!prev || prev.id !== pid) return prev;
            if (!prev.agents[agentId]) return prev;
            return {
              ...prev,
              updatedAt: projectUpdatedAt || prev.updatedAt,
              agents: { ...prev.agents, [agentId]: agent },
            };
          });
          bumpProject(pid, projectUpdatedAt);
          refreshFrames(status === 'done' ? teamMapRef.current[agentId]?.firstName || 'An agent' : undefined);
          if (status === 'error') {
            notify(`${teamMapRef.current[agentId]?.firstName || 'An agent'}'s run hit a snag — open the chat for details.`, 'error');
          }
          return;
        }
        if (ev.type === 'approval:requested') {
          const { agentId, approval, agent } = ev;
          setProject((prev) => {
            if (!prev || prev.id !== pid) return prev;
            const st = agent || prev.agents[agentId];
            return st ? { ...prev, agents: { ...prev.agents, [agentId]: { ...prev.agents[agentId], ...st, approval } } } : prev;
          });
          const who = teamMapRef.current[agentId]?.firstName || 'An agent';
          notify(`${who} needs your approval — ${approval?.title || 'open the secure terminal'}.`, 'info');
          return;
        }
        if (ev.type === 'approval:resolved') {
          const { agentId, agent } = ev;
          setProject((prev) => {
            if (!prev || prev.id !== pid) return prev;
            const st = prev.agents[agentId];
            if (!st) return prev;
            return { ...prev, agents: { ...prev.agents, [agentId]: { ...st, ...(agent || {}), approval: null } } };
          });
          return;
        }
        if (ev.type === 'queue') {
          const { agentId, queue, queueHeld } = ev;
          setProject((prev) => {
            const st = prev?.id === pid ? prev.agents[agentId] : null;
            return prev && st ? { ...prev, agents: { ...prev.agents, [agentId]: { ...st, queue, queueHeld } } } : prev;
          });
          return;
        }
        if (ev.type === 'gate') {
          const { agentId, gate } = ev;
          setProject((prev) => {
            const st = prev?.id === pid ? prev.agents[agentId] : null;
            return prev && st ? { ...prev, agents: { ...prev.agents, [agentId]: { ...st, gate } } } : prev;
          });
          return;
        }
        if (ev.type === 'goal') {
          setGoal(ev.goal);
          return;
        }
        if (ev.type === 'performance') {
          setPerformance(ev.performance);
          return;
        }
        if (ev.type === 'relay:dispatched') {
          const from = teamMapRef.current[ev.fromAgentId];
          const to = teamMapRef.current[ev.toAgentId];
          if (from && to) {
            notify(`${from.firstName} ${ev.kind === 'reply' ? '↩' : '↪'} ${to.firstName} · ${ev.task}`, 'info');
          }
          bumpProject(pid, ev.projectUpdatedAt);
          return;
        }
        if (ev.type === 'leftovers:stopped') {
          const who = teamMapRef.current[ev.agentId]?.firstName || 'An agent';
          notify(`Freed memory: stopped ${ev.count} background program${ev.count === 1 ? '' : 's'} ${who} had left running.`, 'info');
          return;
        }
        if (ev.type === 'relay:failed') {
          const from = teamMapRef.current[ev.fromAgentId];
          const to = teamMapRef.current[ev.toAgentId];
          if (from && to) {
            notify(`Couldn't deliver ${from.firstName}'s relay to ${to.firstName}: ${ev.error}`, 'error');
          }
          return;
        }
      };
      flushPending = () => {
        if (cancelled) return;
        synced = true;
        const queued = pendingEvents.splice(0);
        for (const ev of queued) handleEvent(ev);
      };
      es.onmessage = (e) => {
        if (cancelled) return;
        let ev: any;
        try {
          ev = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!ev || !ev.type) return;
        if (!synced) {
          pendingEvents.push(ev);
          return;
        }
        handleEvent(ev);
      };
      es.onerror = () => {
        // EventSource retries automatically; onopen above re-syncs after reconnect.
      };
    };

    connect();
    void load(false).finally(() => {
      if (cancelled) return;
      initialLoadDone = true;
      if (openCount > 0 && !synced) flushPending();
    });

    return () => {
      cancelled = true;
      if (es) es.close();
      if (esRef.current === es) esRef.current = null;
    };
  }, [activeId, detailReload, applyRunStarted, bumpProject, notify, clearGhosts]);

  /* --------------------------- navigation ------------------------- */
  const closePanel = useCallback(() => {
    setSelectedAgentId(null);
    setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
  }, []);

  const goOverview = useCallback(() => {
    setSelectedAgentId(null);
    setAutoRotate(false);
    setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
  }, []);

  const selectProject = useCallback((id: string) => {
    if (activeIdRef.current === id) {
      setSelectedAgentId(null);
      setAutoRotate(false);
      setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
      return;
    }
    setSelectedAgentId(null);
    setAutoRotate(false);
    setShowAddEmployee(false);
    setShowFrames(false);
    setShowTeamTask(false);
    setShowWork(false);
    setFireTargetId(null);
    setVisualReview(null);
    setApprovalAgentId(null);
    clearGhosts();
    setProject(null);
    setChats({});
    setRuns({});
    setDetailError('');
    setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
    setActiveId(id);
  }, [clearGhosts]);

  const selectAgent = useCallback((agentId: string) => {
    if (!teamMapRef.current[agentId]) return;
    setSelectedAgentId(agentId);
    setAutoRotate(false);
    setFocus((prev) => ({ agentId, nonce: prev.nonce + 1 }));
  }, []);

  /* --------------------------- projects --------------------------- */
  const handleCreateProject = useCallback(
    async (body: { name: string; description: string; folder: string; type?: string }) => {
      const res = await api.createProject(body);
      const summary = res.project;
      setProjects((prev) => [summary, ...prev.filter((p) => p.id !== summary.id)]);
      setShowNewProject(false);
      setSelectedAgentId(null);
      setAutoRotate(false);
      setShowFrames(false);
      setShowTeamTask(false);
      setShowAddEmployee(false);
      setFireTargetId(null);
      setVisualReview(null);
      setApprovalAgentId(null);
      clearGhosts();
      setFrameCount(0);
      setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
      setActiveId(summary.id);
      notify(`“${summary.name}” is ready — folder created at ${summary.folder}`, 'success');
    },
    [notify, clearGhosts]
  );

  const browseFolder = useCallback(async (start: string) => {
    if (window.nexus?.pickFolder) return await window.nexus.pickFolder(start);
    const res = await api.browseFolderApi(start);
    return res.path || null;
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await api.deleteProject(deleteTarget.id);
      const remaining = projects.filter((p) => p.id !== deleteTarget.id);
      setProjects(remaining);
      const wasActive = activeIdRef.current === deleteTarget.id;
      const removedName = deleteTarget.name;
      const removedFolder = deleteTarget.folder;
      setDeleteTarget(null);
      if (wasActive) {
        const nextId = remaining[0]?.id ?? null;
        setActiveId(nextId);
        setProject(null);
        setChats({});
        setRuns({});
        setFrameCount(0);
        setShowFrames(false);
        setShowTeamTask(false);
        setShowAddEmployee(false);
        setFireTargetId(null);
        setVisualReview(null);
        setApprovalAgentId(null);
        clearGhosts();
        setSelectedAgentId(null);
        setAutoRotate(false);
        setFocus((prev) => ({ agentId: null, nonce: prev.nonce + 1 }));
      }
      notify(`Removed “${removedName}” from Nexus. Your files stay safe in ${removedFolder}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not remove the project.', 'error');
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, deleting, projects, notify, clearGhosts]);

  /* ------------------------- agent actions ------------------------- */
  const handleSend = useCallback(
    async (agentId: string, message: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.runAgent(pid, agentId, message);
      if (activeIdRef.current !== pid) return;
      if (res.queued) {
        // Show the queue item at once even if the event stream is reconnecting.
        const item = res.queued;
        setProject((prev) => {
          if (!prev || prev.id !== pid) return prev;
          const st = prev.agents[agentId];
          if (!st) return prev;
          const queue = st.queue || [];
          if (queue.some((q) => q.id === item.id)) return prev;
          return { ...prev, agents: { ...prev.agents, [agentId]: { ...st, queue: [...queue, item] } } };
        });
        const who = teamMapRef.current[agentId]?.firstName || 'Your agent';
        notify(`${who} is busy — the task is queued and starts automatically. See Work for progress.`, 'info');
        return;
      }
      applyRunStarted(pid, res.run, res.userMessage);
    },
    [applyRunStarted, notify]
  );

  const handleStop = useCallback(async (agentId: string) => {
    const pid = activeIdRef.current;
    if (!pid) return false;
    const res = await api.stopAgent(pid, agentId);
    return res.stopped;
  }, []);

  // The CLI belongs to the office, not to one desk: everybody moves together.
  const handleOfficeCli = useCallback(
    async (cli: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.setOfficeCli(pid, cli);
      if (activeIdRef.current !== pid) return;
      setProject((prev) => {
        if (!prev || prev.id !== pid) return prev;
        // Only model and effort change; live status may be newer here than in the response.
        const agents = { ...prev.agents };
        for (const [id, st] of Object.entries(res.agents)) {
          if (agents[id]) agents[id] = { ...agents[id], modelId: st.modelId, effort: st.effort };
        }
        return { ...prev, cli: res.cli, agents };
      });
      if (res.project?.updatedAt) bumpProject(pid, res.project.updatedAt);
    },
    [bumpProject]
  );

  const handleUpdateConfig = useCallback(
    async (agentId: string, patch: { modelId?: string; effort?: string }) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const previous: AgentRuntime | null = project?.id === pid ? project.agents[agentId] || null : null;
      // Optimistic update so selects respond instantly.
      setProject((prev) => {
        if (!prev || prev.id !== pid) return prev;
        const st = prev.agents[agentId];
        if (!st) return prev;
        const nextModel = models.find((m) => m.id === (patch.modelId || st.modelId));
        const nextEffort = patch.effort || st.effort;
        return {
          ...prev,
          agents: {
            ...prev.agents,
            [agentId]: { ...st, modelId: nextModel ? nextModel.id : st.modelId, effort: nextEffort },
          },
        };
      });
      try {
        const res = await api.patchAgent(pid, agentId, patch);
        if (activeIdRef.current !== pid) return;
        setProject((prev) => {
          if (!prev || prev.id !== pid) return prev;
          return { ...prev, agents: { ...prev.agents, [agentId]: res.agent } };
        });
        if (res.project?.updatedAt) bumpProject(pid, res.project.updatedAt);
      } catch (err) {
        if (previous && activeIdRef.current === pid) {
          const restore = previous;
          setProject((prev) => {
            if (!prev || prev.id !== pid) return prev;
            return { ...prev, agents: { ...prev.agents, [agentId]: restore } };
          });
        }
        throw err;
      }
    },
    [project, models, bumpProject]
  );

  const handleResetSession = useCallback(
    async (agentId: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.resetSession(pid, agentId);
      if (activeIdRef.current !== pid) return;
      setProject((prev) => {
        if (!prev || prev.id !== pid) return prev;
        return { ...prev, agents: { ...prev.agents, [agentId]: res.agent } };
      });
      const first = teamMapRef.current[agentId]?.firstName || 'Your agent';
      notify(
        res.reset
          ? `${first} will start a fresh CLI session on the next task — role and project brief are sent once.`
          : `${first} is already on a fresh CLI session.`,
        res.reset ? 'success' : 'info'
      );
    },
    [notify]
  );

  const handleHandoff = useCallback(
    async (fromAgentId: string, toAgentId: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.handoff(pid, fromAgentId, toAgentId);
      if (activeIdRef.current !== pid) return;
      if (!res.queued) applyRunStarted(pid, res.run, res.userMessage);
      setSelectedAgentId(toAgentId);
      setAutoRotate(false);
      setFocus((prev) => ({ agentId: toAgentId, nonce: prev.nonce + 1 }));
    },
    [applyRunStarted]
  );

  const handleTeamTask = useCallback(
    async (message: string, leadAgentId: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.teamTask(pid, message, leadAgentId);
      if (activeIdRef.current !== pid) return;
      if (!res.queued) applyRunStarted(pid, res.run, res.userMessage);
      const leadId = res.queued ? res.agentId : res.run.agentId;
      setShowTeamTask(false);
      setShowWork(true);
      setSelectedAgentId(leadId);
      setAutoRotate(false);
      setFocus((prev) => ({ agentId: leadId, nonce: prev.nonce + 1 }));
    },
    [applyRunStarted]
  );

  const handleAddEmployee = useCallback(
    async (payload: {
      name: string;
      age: number;
      gender: string;
      role: string;
      summary: string;
      jdTemplateId: string | null;
      avatarId: string;
      dressColor: string;
      skillsText: string;
      tasksText: string;
      githubText: string;
    }) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.addEmployee(pid, payload);
      if (activeIdRef.current !== pid) return;
      setProject(res.project);
      setChats((prev) => ({ ...prev, [res.agent.id]: prev[res.agent.id] || [] }));
      setProjects((prev) =>
        prev.map((p) => (p.id === pid ? { ...p, updatedAt: res.summary.updatedAt, name: res.summary.name, folder: res.summary.folder } : p))
      );
      setShowAddEmployee(false);
      setSelectedAgentId(res.agent.id);
      setAutoRotate(false);
      setFocus((prev) => ({ agentId: res.agent.id, nonce: prev.nonce + 1 }));
      notify(`${res.agent.name} joined the office — new cubicle, AI brief and playbook are ready.`, 'success');
    },
    [notify]
  );

  const handleHireGameTeam = useCallback(
    async (templateIds: string[]) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.hireGameTeam(pid, templateIds);
      if (activeIdRef.current !== pid) return;
      setProject(res.project);
      setChats((prev) => ({ ...Object.fromEntries(res.agents.map((a) => [a.id, []])), ...prev }));
      setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, updatedAt: res.summary.updatedAt } : p)));
      setShowGameTeam(false);
      setShowAddEmployee(false);
      notify(`${res.agents.length} game specialists joined the office. Give the first goal to the Game Director.`, 'success');
    },
    [notify]
  );

  const handleHireOne = useCallback(async (templateId: string) => {
    const pid = activeIdRef.current;
    if (!pid) throw new Error('No active project.');
    const res = await api.hireGameTeam(pid, [templateId]);
    setProject((prev) => (prev?.id === pid ? res.project : prev));
    return res.agents[0].id;
  }, []);

  const handleVisualReview = useCallback((agentId: string, contextText = '') => {
    setVisualReview({ agentId, context: contextText });
  }, []);

  const handleOpenApproval = useCallback((agentId: string) => {
    setApprovalAgentId(agentId);
  }, []);

  const handleRespondApproval = useCallback(
    async (approvalId: string, decision: 'approve' | 'deny', secret?: string) => {
      const pid = activeIdRef.current;
      if (!pid) throw new Error('No active project.');
      const res = await api.respondApproval(pid, approvalId, { decision, secret });
      if (activeIdRef.current !== pid) return;
      setApprovalAgentId(null);
      if (res.result && 'run' in res.result && res.result.run && res.result.userMessage) {
        applyRunStarted(pid, res.result.run, res.result.userMessage);
        const who = teamMapRef.current[res.result.run.agentId]?.firstName || 'The agent';
        notify(
          decision === 'deny'
            ? `${who} was denied and will use a safe alternative or report the blocker.`
            : `${who} is continuing with your approval${secret ? ' — the secret was delivered privately.' : '.'}`,
          'success'
        );
      } else {
        notify(
          decision === 'deny'
            ? 'Request denied — the continuation will start when a desk lane is free.'
            : 'Approval saved — the continuation is queued and starts when a desk lane is free.',
          'info'
        );
      }
    },
    [applyRunStarted, notify]
  );

  useEffect(() => {
    if (approvalAgentId && activeId && project?.id === activeId && !project.agents[approvalAgentId]?.approval) {
      setApprovalAgentId(null);
    }
  }, [project, activeId, approvalAgentId]);

  const handleFireConfirm = useCallback(async () => {
    const pid = activeIdRef.current;
    const targetId = fireTargetId;
    if (!pid || !targetId || firing) return;
    setFiring(true);
    try {
      const res = await api.fireEmployee(pid, targetId);
      if (activeIdRef.current !== pid) return;
      setProject(res.project);
      setChats((prev) => {
        if (!(res.firedAgent.id in prev)) return prev;
        const next = { ...prev };
        delete next[res.firedAgent.id];
        return next;
      });
      setProjects((prev) => prev.map((p) => (p.id === pid ? { ...p, updatedAt: res.summary.updatedAt } : p)));
      setFireTargetId(null);
      setVisualReview(null);
      setApprovalAgentId(null);
      setSelectedAgentId(null);
      setAutoRotate(false);
      // Keep a temporary "ghost" at their desk so the office can show them packing up and crying
      // before the cubicle disappears.
      const now = Date.now();
      const ghostState: AgentRuntime = {
        modelId: res.firedAgent.defaultModel || 'codex:gpt-5.6-terra',
        effort: res.firedAgent.defaultEffort || 'medium',
        status: 'idle',
        lastRunStatus: null,
        lastMessage: 'Let go — packing my desk…',
        lastThought: { kind: 'error', text: 'I got fired… 😢', ts: now },
        lastThoughtAt: now,
        lastRunAt: null,
        sessions: {},
      };
      const gid = res.firedAgent.id;
      setGhosts((prev) => [...prev.filter((g) => g.agent.id !== gid), { agent: res.firedAgent, state: ghostState }]);
      setFocus((prev) => ({ agentId: gid, nonce: prev.nonce + 1 }));
      const existingTimer = ghostTimers.current.get(gid);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timer = window.setTimeout(() => {
        ghostTimers.current.delete(gid);
        setGhosts((prev) => prev.filter((g) => g.agent.id !== gid));
        setFocus((prev) => (prev.agentId === gid ? { agentId: null, nonce: prev.nonce + 1 } : prev));
      }, 8500);
      ghostTimers.current.set(gid, timer);
      notify(
        `${res.firedAgent.name} was let go. Profile, chats and playbook archived in .nexus/fired/ — workspace files are kept.`,
        'info'
      );
    } catch (err) {
      setFireTargetId(null);
      notify(err instanceof Error ? err.message : 'Could not let this employee go.', 'error');
    } finally {
      setFiring(false);
    }
  }, [fireTargetId, firing, notify]);

  /* ----------------------- desktop helpers ----------------------- */
  const handleOpenFolder = useCallback(async () => {
    const current = project;
    if (!current) return;
    try {
      if (window.nexus?.openFolder) {
        const res = await window.nexus.openFolder(current.folder);
        if (!res.ok) throw new Error(res.error || 'Could not open the project folder.');
      } else {
        await api.openFolderApi(current.id);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open the project folder.', 'error');
    }
  }, [project, notify]);

  const handleCopyPath = useCallback(async () => {
    if (!project) return;
    try {
      await navigator.clipboard.writeText(project.folder);
      notify('Folder path copied to clipboard.', 'success');
    } catch {
      // Fallback for restricted clipboard environments.
      try {
        const ta = document.createElement('textarea');
        ta.value = project.folder;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        notify('Folder path copied to clipboard.', 'success');
      } catch {
        notify('Could not copy the path automatically.', 'error');
        throw new Error('copy failed');
      }
    }
  }, [project, notify]);

  /* --------------------------- shortcuts --------------------------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        if (!deleteTarget && !showTeamTask && !showFrames && !showAddEmployee) setShowNewProject(true);
        return;
      }
      if (e.key === 'Escape' && !showNewProject && !deleteTarget && !showTeamTask && !showFrames && !showAddEmployee && selectedAgentId) {
        closePanel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showNewProject, showAddEmployee, showTeamTask, showFrames, deleteTarget, selectedAgentId, closePanel]);

  /* ----------------------------- render ---------------------------- */
  const selectedAgent = selectedAgentId ? teamMap[selectedAgentId] || null : null;
  const approvalAgent = approvalAgentId ? teamMap[approvalAgentId] || null : null;
  const approval = approvalAgent && activeProject ? activeProject.agents[approvalAgent.id]?.approval || null : null;
  const pendingApprovalIds = team.filter((a) => activeProject?.agents[a.id]?.approval?.status === 'pending').map((a) => a.id);
  const workingCount = Object.keys(runs).length;
  const queuedCount = team.reduce((n, a) => n + (activeProject?.agents[a.id]?.queue?.length || 0), 0);
  const goalReserved = useMemo(() => {
    if (!goal || goal.status !== 'active') return [] as string[];
    const ids = new Set<string>();
    if (goal.leadId) ids.add(goal.leadId);
    if (goal.phase === 'verify' && goal.checkerId) ids.add(goal.checkerId);
    if (goal.phase === 'work') {
      for (const t of goal.tasks) if (t.round === goal.round && (t.status === 'queued' || t.status === 'running')) ids.add(t.to);
    }
    return [...ids];
  }, [goal]);
  const activeSummary = useMemo(() => projects.find((p) => p.id === activeId) || null, [projects, activeId]);
  const selectedAgentState = activeProject && selectedAgent ? activeProject.agents[selectedAgent.id] : null;
  const selectedMessages = selectedAgent ? chats[selectedAgent.id] || [] : [];
  const fireTarget = fireTargetId ? teamMap[fireTargetId] || null : null;
  const otherDialogOpen =
    showNewProject || showAddEmployee || showGameTeam || showTeamTask || showFrames || showPerformance || showGoal || showWork || Boolean(visualReview || fireTargetId || deleteTarget);
  const pendingReports = performance?.waiting.filter((r) => r.status === 'pending') || [];
  const report =
    pendingReports.find((r) => r.id === openReportId) ||
    (otherDialogOpen ? undefined : pendingReports.find((r) => !quietReports.has(reportKey(r))));
  const putOffReport = () => {
    if (report) setQuietReports((prev) => new Set(prev).add(reportKey(report)));
    setOpenReportId(null);
  };
  const handleFeedback = async (feedback: ReviewFeedback) => {
    if (!activeProject || !report) return;
    const res = await api.submitReview(activeProject.id, report.id, feedback);
    setOpenReportId(null);
    setPerformance(res.performance);
    if (!('skip' in feedback)) {
      const who = report.kind === 'goal' ? 'the team' : report.name.split(' ')[0];
      const sentBack = Object.values(feedback.checks).includes(false);
      notify(sentBack ? `Sent back to ${who} with your feedback.` : `Rating saved for ${who}.`, 'success');
    }
  };
  const showWelcome = !booting && projects.length === 0 && !activeId;
  const showDetailError = !booting && Boolean(detailError) && !activeProject && Boolean(activeId);

  return (
    <div className="app">
      <WindowBar
        projectName={activeSummary?.name || null}
        subtitle={selectedAgent ? `· ${selectedAgent.name}` : workingCount > 0 ? `· ${workingCount} working` : ''}
      />

      <div className={`app-body${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
        {sidebarOpen && (
          <Sidebar
            projects={projects}
            activeId={activeId}
            activeWorkingCount={workingCount}
            config={config}
            providers={providers}
            providersLoading={providersLoading}
            onSignIn={window.nexus?.platform === 'darwin' ? signIn : undefined}
            onSelect={selectProject}
            onNew={() => setShowNewProject(true)}
            onRequestDelete={(p) => setDeleteTarget(p)}
            onRefreshProviders={() => void refreshProviders()}
            onCollapse={() => setSidebarOpen(false)}
            canAddEmployee={Boolean(activeProject) && !detailLoading}
            activeTeamCount={team.length}
            onAddEmployee={() => setShowAddEmployee(true)}
            modelCount={models.length}
            catalogUpdatedAt={catalogUpdatedAt}
          />
        )}

        <main className={`stage${lightsOff ? ' is-night' : ''}`}>
          <div className="stage__backdrop" aria-hidden="true" />
          <div className="stage__canvas">
            <OfficeScene
              project={activeProject}
              ghosts={ghosts}
              runs={runs}
              selectedAgentId={selectedAgent ? selectedAgent.id : null}
              focus={focus}
              showOverlays={showOverlays}
              autoRotate={autoRotate}
              lightsOff={lightsOff}
              still={still}
              reservedIds={goalReserved}
              onSelectAgent={selectAgent}
              onOpenApproval={handleOpenApproval}
            />
          </div>

          <Topbar
            project={activeProject}
            loading={detailLoading || booting}
            workingCount={workingCount}
            queuedCount={queuedCount}
            maxConcurrency={config?.maxConcurrency || 5}
            frameCount={frameCount}
            sidebarOpen={sidebarOpen}
            autoRotate={autoRotate}
            showOverlays={showOverlays}
            lightsOff={lightsOff}
            still={still}
            onOpenSidebar={() => setSidebarOpen(true)}
            onOverview={goOverview}
            onToggleAutoRotate={() => setAutoRotate((v) => !v)}
            onToggleOverlays={() => setShowOverlays((v) => !v)}
            onToggleLights={() => setLightsOff((v) => !v)}
            onToggleStill={() => setStill((v) => !v)}
            approvalCount={pendingApprovalIds.length}
            onOpenApproval={() => {
              if (pendingApprovalIds[0]) setApprovalAgentId(pendingApprovalIds[0]);
            }}
            onOpenWork={() => setShowWork(true)}
            onOpenFolder={() => void handleOpenFolder()}
            onCopyPath={handleCopyPath}
            onTeamTask={() => setShowTeamTask(true)}
            onOpenFrames={() => {
              setFrameStartId(null);
              setShowFrames(true);
            }}
            goal={goal}
            onOpenGoal={() => setShowGoal(true)}
            waitingCount={pendingReports.length}
            onOpenPerformance={() => setShowPerformance(true)}
          />

          {showWelcome && <WelcomeOverlay onCreate={() => setShowNewProject(true)} />}

          {booting && (
            <div className="stage-status">
              <div className="stage-status__card">
                <LoaderCircle size={20} className="spin" />
                <span>Opening your studio…</span>
              </div>
            </div>
          )}

          {!booting && bootError && (
            <div className="stage-status">
              <div className="stage-status__card stage-status__card--error">
                <AlertCircle size={20} />
                <div>
                  <strong>Nexus couldn’t reach its local service</strong>
                  <p>{bootError}</p>
                </div>
                <button type="button" className="btn btn--primary" onClick={() => void boot()}>
                  <RefreshCw size={14} /> Retry
                </button>
              </div>
            </div>
          )}

          {showDetailError && (
            <div className="stage-status">
              <div className="stage-status__card stage-status__card--error">
                <AlertCircle size={20} />
                <div>
                  <strong>Could not open this project</strong>
                  <p>{detailError}</p>
                </div>
                <div className="stage-status__actions">
                  <button type="button" className="btn btn--primary" onClick={() => setDetailReload((n) => n + 1)}>
                    <RefreshCw size={14} /> Retry
                  </button>
                  <button type="button" className="btn btn--ghost" onClick={() => setShowNewProject(true)}>
                    <Plus size={14} /> New project
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeProject && !selectedAgent && !detailLoading && (
            <div className="stage-hint">
              <span className="stage-hint__mouse" aria-hidden="true" />
              <span>
                <strong>Drag</strong> to orbit · <strong>Scroll</strong> to zoom · click any <strong>desk box</strong> to talk to an agent
              </span>
            </div>
          )}

          {selectedAgent && activeProject && selectedAgentState && (
            <AgentPanel
              key={selectedAgent.id}
              project={activeProject}
              agent={selectedAgent}
              agentState={selectedAgentState}
              agents={team}
              models={models}
              messages={selectedMessages}
              run={runs[selectedAgent.id]}
              runs={runs}
              providers={providers}
              onClose={closePanel}
              onSend={handleSend}
              onStop={handleStop}
              onRemoveQueued={async (agentId, itemId) => {
                await api.removeQueued(activeProject.id, agentId, itemId);
              }}
              onAcceptAsIs={async (agentId) => {
                if (project) await api.acceptAsIs(project.id, agentId);
              }}
              onResumeQueue={async (agentId) => {
                await api.resumeQueue(activeProject.id, agentId);
              }}
              onUpdateConfig={handleUpdateConfig}
              onOfficeCli={handleOfficeCli}
              onResetSession={handleResetSession}
              onHandoff={handleHandoff}
              onOpenFolder={() => void handleOpenFolder()}
              onSelectAgent={selectAgent}
              onPip={Boolean(performance?.pips[selectedAgent.id])}
              onFire={(agentId) => setFireTargetId(agentId)}
              onVisualReview={handleVisualReview}
              onOpenApproval={handleOpenApproval}
              clearDraftToken={draftClearToken}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      <NewProjectModal
        open={showNewProject}
        config={config}
        onClose={() => setShowNewProject(false)}
        onBrowse={browseFolder}
        onCreate={handleCreateProject}
      />

      {activeProject && (
        <NewEmployeeModal
          open={showAddEmployee}
          projectName={activeProject.name}
          customCount={activeProject.customAgents?.length || 0}
          onClose={() => setShowAddEmployee(false)}
          onCreate={handleAddEmployee}
          onGameTeam={() => setShowGameTeam(true)}
        />
      )}

      {activeProject && (
        <GameTeamModal open={showGameTeam} projectName={activeProject.name} team={team} onClose={() => setShowGameTeam(false)} onHire={handleHireGameTeam} />
      )}

      {activeProject && (
        <TeamTaskModal
          open={showTeamTask}
          projectName={activeProject.name}
          agents={team}
          onClose={() => setShowTeamTask(false)}
          onSubmit={handleTeamTask}
        />
      )}

      {activeProject && (
        <FrameStudio open={showFrames} startId={frameStartId} project={activeProject} team={team} busyIds={Object.keys(runs)} version={frameVersion} onHire={handleHireOne} onClose={() => setShowFrames(false)} onNotify={notify} />
      )}

      {activeProject && approvalAgent && approval && (
        <SecureTerminalModal
          open
          agent={approvalAgent}
          approval={approval}
          onClose={() => setApprovalAgentId(null)}
          onSubmit={(decision, secret) => handleRespondApproval(approval.id, decision, secret)}
        />
      )}

      {activeProject && visualReview && teamMap[visualReview.agentId] && (
        <VisualReviewModal
          open
          project={activeProject}
          agent={teamMap[visualReview.agentId]}
          contextText={visualReview.context}
          onClose={() => setVisualReview(null)}
          onNotify={notify}
        />
      )}

      {activeProject && showWork && (
        <WorkBoardModal
          runs={runs}
          project={activeProject}
          agents={team}
          agentMap={teamMap}
          goal={goal}
          maxConcurrency={config?.maxConcurrency || 5}
          onClose={() => setShowWork(false)}
          onStop={async (agentId) => {
            const stopped = await handleStop(agentId);
            if (stopped) notify(`${teamMapRef.current[agentId]?.firstName || 'The agent'} stopped.`, 'info');
            return stopped;
          }}
          onOpenGoal={() => {
            setShowWork(false);
            setShowGoal(true);
          }}
        />
      )}

      {activeProject && showGoal && (
        <GoalModal
          key={activeProject.id}
          goal={goal}
          projectType={activeProject.type || null}
          agents={team}
          agentMap={teamMap}
          runs={runs}
          maxConcurrency={config?.maxConcurrency || 5}
          onClose={() => setShowGoal(false)}
          onStart={async (text, leadAgentId) => setGoal((await api.sendGoal(activeProject.id, { text, leadAgentId })).goal)}
          onControl={async (action, note) => setGoal((await api.sendGoal(activeProject.id, { action, note })).goal)}
        />
      )}

      {performance && showPerformance && !openReportId && (
        <PerformanceModal
          performance={performance}
          agentMap={teamMap}
          onClose={() => setShowPerformance(false)}
          onOpenReport={setOpenReportId}
          quality={project?.quality || 'full'}
          onQuality={(quality) => {
            const pid = project?.id;
            if (!pid) return;
            api
              .setQuality(pid, quality)
              .then(() => setProject((prev) => (prev?.id === pid ? { ...prev, quality } : prev)))
              .catch((err) => notify(err instanceof Error ? err.message : 'The setting could not be saved.', 'error'));
          }}
        />
      )}

      {performance && report && (
        <TaskReportModal
          key={reportKey(report)}
          review={report}
          performance={performance}
          agent={teamMap[report.agentId] || null}
          onLater={putOffReport}
          onSubmit={handleFeedback}
        />
      )}

      <ConfirmDialog
        open={Boolean(fireTarget)}
        title={fireTarget ? `Let ${fireTarget.name} go?` : 'Fire employee'}
        confirmLabel={fireTarget ? `Fire ${fireTarget.firstName}` : 'Fire employee'}
        busy={firing}
        onCancel={() => {
          if (!firing) setFireTargetId(null);
        }}
        onConfirm={() => void handleFireConfirm()}
        body={
          fireTarget ? (
            <>
              <p>
                <strong>{fireTarget.name}</strong> ({fireTarget.role}) will pack up their cubicle and leave the floor.
                Their profile, chat history and playbook are archived in <code>.nexus/fired/</code>; workspace files are
                kept. They cannot be rehired automatically — you can create a new employee from a JD template anytime.
              </p>
              <code className="confirm__path">Fired employees are removed from the active team and AI relay directory.</code>
            </>
          ) : null
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove project from Nexus?"
        confirmLabel="Remove project"
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void confirmDelete()}
        body={
          deleteTarget ? (
            <>
              <p>
                <strong>“{deleteTarget.name}”</strong> will be removed from the sidebar and this project’s agents will
                stop. Your folder and files are <strong>not deleted</strong>.
              </p>
              <code className="confirm__path">{deleteTarget.folder}</code>
            </>
          ) : null
        }
      />

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
