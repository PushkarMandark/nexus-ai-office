import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Ban,
  BookOpen,
  ChevronDown,
  Clock,
  CornerDownRight,
  ExternalLink,
  GitBranch,
  BadgeCheck,
  KeyRound,
  ListTodo,
  LoaderCircle,
  Lock,
  MousePointerClick,
  RotateCcw,
  ScanEye,
  ShieldCheck,
  Square,
  Terminal,
  TriangleAlert,
  UserMinus,
  X,
  Zap,
} from 'lucide-react';
import { EFFORTS, PROVIDERS, PROVIDER_ORDER, cliPreviewModel, effortLabelOr } from '../agents';
import { assetUrl, formatClock, formatDuration, formatTokens } from '../api';
import type {
  ActiveRun,
  AgentDef,
  AgentRuntime,
  ChatMessage,
  ModelDef,
  Project,
  ProviderStatus,
  Thought,
  Usage,
} from '../types';
import { AgentAvatar } from './AgentAvatar';
import { QualityCard } from './QualityCard';
import { ThoughtIcon } from './ThoughtIcon';

export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        a: ({ href, children: kids, ...props }: any) => (
          <a
            {...props}
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            onClick={(e) => {
              if (window.nexus && href && /^https?:\/\//i.test(href)) {
                e.preventDefault();
                window.nexus.openExternal(href);
              }
            }}
          >
            {kids}
          </a>
        ),
        table: ({ children: kids }: any) => (
          <div className="md__table">
            <table>{kids}</table>
          </div>
        ),
        code: ({ className, children: kids, ...props }: any) => {
          const text = String(kids ?? '');
          const isBlock = /language-/.test(className || '') || text.includes('\n');
          if (isBlock) {
            return (
              <code className={className} {...props}>
                {kids}
              </code>
            );
          }
          return (
            <code className="md__inline" {...props}>
              {kids}
            </code>
          );
        },
      }}
    >
      {children}
    </ReactMarkdown>
  );
}

function usageLabel(u?: Usage | null): string {
  if (!u) return '';
  const parts: string[] = [];
  if (u.inputTokens) parts.push(`${formatTokens(u.inputTokens)} in`);
  if (u.cachedInputTokens) parts.push(`${formatTokens(u.cachedInputTokens)} cached`);
  if (u.cacheReadInputTokens) parts.push(`${formatTokens(u.cacheReadInputTokens)} cached`);
  if (u.outputTokens) parts.push(`${formatTokens(u.outputTokens)} out`);
  if (u.costUsd) parts.push(`$${u.costUsd.toFixed(4)}`);
  return parts.join(' · ');
}

function WorkLog({ steps, live = false }: { steps: Thought[]; live?: boolean }) {
  if (!steps || steps.length <= 1) return null;
  return (
    <details className="worklog" open={live || undefined}>
      <summary>
        <ListTodo size={12} />
        <span>Work log</span>
        <em>{steps.length} steps</em>
        <ChevronDown size={12} className="worklog__chev" />
      </summary>
      <ol>
        {steps.map((s, i) => (
          <li key={`${s.ts}-${i}`} className={`worklog__item worklog__item--${s.kind}`}>
            <ThoughtIcon kind={s.kind} size={12} />
            <span>{s.text}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function stripRelayForDisplay(text: string): string {
  return String(text || '')
    .replace(/\[\[\s*nexus-(?:relay|goal)\s*\]\][\s\S]*?(?:\[\[\s*\/\s*nexus-(?:relay|goal)\s*\]\]|$)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

function skipReasonLabel(reason?: string): string {
  switch (reason) {
    case 'budget':
      return 'relay budget reached';
    case 'depth':
      return 'max depth reached';
    case 'loop':
      return 'loop guard';
    case 'self':
      return 'self';
    case 'unknown':
      return 'unknown teammate';
    case 'limit':
      return 'per-message limit';
    case 'duplicate':
      return 'duplicate';
    default:
      return reason || 'skipped';
  }
}

function looksLikeVisualIssue(text: string): boolean {
  const t = text.toLowerCase();
  const issue = /(issue|problem|bug|broken|wrong|overlap|overlapping|misaligned|cut off|not aligned|looks bad|ugly|glitch|weird|spacing|padding|margin|layout|responsive|doesn'?t look|not working)/;
  const visualScope = /(visual|mark|highlight|screenshot|browser|on the (ui|page|screen)|in the (ui|page|screen)|specific part|this part|section|button|layout|spacing|modal|header|footer|sidebar|card|form|page|screen|menu|nav|banner|hero)/;
  return issue.test(t) && visualScope.test(t) && text.trim().length >= 8;
}

function MessageItem({
  message,
  agent,
  agentMap,
  projectId,
  onSelectAgent,
}: {
  message: ChatMessage;
  agent: AgentDef;
  agentMap: Record<string, AgentDef>;
  projectId: string;
  onSelectAgent: (agentId: string) => void;
}) {
  if (message.role === 'user') {
    if (message.kind === 'visual' && message.visual) {
      const v = message.visual;
      let host = v.url || '';
      try {
        host = new URL(v.url).host;
      } catch {
        /* keep raw url */
      }
      return (
        <div className="msg msg--user msg--visual">
          <div className="handoff-head handoff-head--visual">
            <ScanEye size={12} />
            <span>
              {v.issue || 'Visual UI feedback'} <strong>· {v.file?.split('/').pop() || host}</strong>
            </span>
          </div>
          <div className="msg__visual-card">
            {v.screenshot && (
              <a
                className="msg__visual-shot"
                href={assetUrl(projectId, v.screenshot)}
                target="_blank"
                rel="noreferrer noopener"
                title="Open the annotated screenshot"
              >
                <img src={assetUrl(projectId, v.screenshot)} alt="Annotated UI issue marked by the founder" />
              </a>
            )}
            <div className="msg__visual-body">
              <p>{v.description}</p>
              {v.context && <small className="msg__visual-note">Original note: {v.context}</small>}
              <div className="msg__visual-meta">
                {v.marks?.slice(0, 4).map((m, i) => (
                  <span key={i}>
                    {i + 1}. {[m.part || m.bone, m.clip, m.time != null && `${m.time.toFixed(2)} s`].filter(Boolean).join(' · ') || 'marked place'}
                  </span>
                ))}
                {v.selector && <code>{v.selector}</code>}
                {v.rect && (
                  <span>
                    {Math.round(v.rect.width)}×{Math.round(v.rect.height)} px
                  </span>
                )}
                {v.title && <span title={v.title}>{v.title.slice(0, 46)}</span>}
              </div>
            </div>
          </div>
          <div className="msg__under">{v.file ? 'Marked in Frame Studio' : 'Marked in your running app'} · {formatClock(message.ts)}</div>
        </div>
      );
    }
    const handoff = message.kind === 'handoff';
    const relay = message.kind === 'relay';
    const team = message.kind === 'team';
    let header: React.ReactNode = null;
    if (handoff && message.from) {
      header = (
        <div className="handoff-head">
          <GitBranch size={12} />
          <span>
            Handoff from <strong>{message.from.name}</strong> · {message.from.role}
          </span>
        </div>
      );
    } else if (relay && message.from) {
      header = (
        <div className="handoff-head handoff-head--relay">
          {message.from.reply ? <CornerDownRight size={12} /> : <GitBranch size={12} />}
          <span>
            {message.from.reply ? 'Reply from' : 'Relayed by'} <strong>{message.from.name}</strong> · {message.from.role}
          </span>
        </div>
      );
    } else if (team) {
      header = (
        <div className="handoff-head handoff-head--team">
          <GitBranch size={12} />
          <span>
            <strong>Team task</strong> · you asked the whole office
          </span>
        </div>
      );
    } else if (message.kind === 'goal') {
      header = (
        <div className="handoff-head handoff-head--team">
          <GitBranch size={12} />
          <span>
            <strong>Team goal</strong>
          </span>
        </div>
      );
    } else if (message.kind === 'gate') {
      header = (
        <div className="handoff-head">
          <BadgeCheck size={12} />
          <span>
            <strong>Quality check</strong>{message.from ? ` · ${message.from.name}` : ' · measured by Nexus'}
          </span>
        </div>
      );
    } else if (message.kind === 'rework') {
      header = (
        <div className="handoff-head">
          <CornerDownRight size={12} />
          <span>
            <strong>Sent back</strong> with your feedback
          </span>
        </div>
      );
    }
    return (
      <div className={`msg msg--user${handoff || relay ? ' msg--handoff' : ''}${relay ? ' msg--relay' : ''}${team ? ' msg--team' : ''}`}>
        {header}
        <div className="msg__user-bubble">{message.content}</div>
        <div className="msg__under">
          {handoff ? 'Picked up from a teammate' : relay ? (message.from?.reply ? 'Result routed back to you' : 'Relayed automatically by a teammate') : team ? 'Team task' : message.kind === 'gate' ? 'Automatic check' : 'You'} · {formatClock(message.ts)}
        </div>
      </div>
    );
  }

  const status = message.status || 'done';
  const usage = usageLabel(message.usage);
  return (
    <div className={`msg msg--assistant msg--${status}`}>
      <div className="msg__top">
        <span className="msg__who">
          <span className="msg__dot" style={{ background: agent.color }} />
          {agent.firstName}
          <span className="msg__time">{formatClock(message.ts)}</span>
        </span>
        <span className="msg__chips">
          {message.modelLabel && <span className="tag-chip">{message.modelLabel}</span>}
          {message.effort && <span className="effort-chip">{effortLabelOr(message.effort)}</span>}
        </span>
      </div>
      <div className="msg__body md">
        <Markdown>{message.content}</Markdown>
      </div>
      <WorkLog steps={message.steps || []} />
      {message.relays && message.relays.length > 0 && (
        <div className="relay-list">
          {message.relays.map((r, i) => {
            const target = agentMap[r.to];
            const skipped = r.status === 'skipped';
            return (
              <button
                key={`${r.to}-${i}`}
                type="button"
                className={`relay-chip${skipped ? ' is-skipped' : ''}${r.kind === 'reply' ? ' relay-chip--reply' : ''}`}
                disabled={skipped || !target}
                onClick={() => target && onSelectAgent(r.to)}
                title={skipped ? `Skipped: ${skipReasonLabel(r.reason)}` : r.task}
              >
                {r.kind === 'reply' ? <CornerDownRight size={11} /> : <GitBranch size={11} />}
                <span className="relay-chip__label">
                  {r.kind === 'reply' ? 'Reply →' : 'Relay →'} {target?.firstName || r.toName || r.to}
                </span>
                {skipped ? (
                  <em>{skipReasonLabel(r.reason)}</em>
                ) : r.needsReply ? (
                  <em>needs reply</em>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
      <div className="msg__foot">
        {status === 'error' && (
          <span className="msg__state msg__state--error">
            <TriangleAlert size={11.5} /> Run failed
          </span>
        )}
        {status === 'stopped' && (
          <span className="msg__state">
            <Ban size={11.5} /> Stopped
          </span>
        )}
        {typeof message.durationMs === 'number' && (
          <span className="msg__meta">
            <Clock size={11} /> {formatDuration(message.durationMs)}
          </span>
        )}
        {usage && <span className="msg__meta">{usage}</span>}
      </div>
    </div>
  );
}

type AgentPanelProps = {
  project: Project;
  agent: AgentDef;
  agentState: AgentRuntime;
  agents: AgentDef[];
  models: ModelDef[];
  messages: ChatMessage[];
  run?: ActiveRun;
  runs: Record<string, ActiveRun>;
  providers: ProviderStatus[];
  onClose: () => void;
  onSend: (agentId: string, message: string) => Promise<void>;
  onStop: (agentId: string) => Promise<boolean>;
  onRemoveQueued: (agentId: string, itemId: string) => Promise<void>;
  onResumeQueue: (agentId: string) => Promise<void>;
  onAcceptAsIs: (agentId: string) => Promise<void>;
  onUpdateConfig: (agentId: string, patch: { modelId?: string; effort?: string }) => Promise<void>;
  onOfficeCli: (cli: string) => Promise<void>;
  onResetSession: (agentId: string) => Promise<void>;
  onHandoff: (fromAgentId: string, toAgentId: string) => Promise<void>;
  onOpenFolder: () => void;
  onSelectAgent: (agentId: string) => void;
  onPip?: boolean;
  onFire: (agentId: string) => void;
  onVisualReview: (agentId: string, contextText?: string) => void;
  onOpenApproval: (agentId: string) => void;
  clearDraftToken: number;
  onNotify: (text: string, kind?: 'info' | 'success' | 'error') => void;
};

export function AgentPanel({
  project,
  agent,
  agentState,
  agents,
  models,
  messages,
  run,
  runs,
  providers,
  onClose,
  onSend,
  onStop,
  onRemoveQueued,
  onResumeQueue,
  onAcceptAsIs,
  onUpdateConfig,
  onOfficeCli,
  onResetSession,
  onHandoff,
  onOpenFolder,
  onSelectAgent,
  onPip = false,
  onFire,
  onVisualReview,
  onOpenApproval,
  clearDraftToken,
  onNotify,
}: AgentPanelProps) {
  const [draft, setDraft] = useState('');
  const [composerError, setComposerError] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [handoffTarget, setHandoffTarget] = useState('');
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffError, setHandoffError] = useState('');

  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const nearBottomRef = useRef(true);

  const approval = agentState.approval?.status === 'pending' ? agentState.approval : null;
  const working = !approval && (Boolean(run) || agentState.status === 'working');
  const agentMap = useMemo(() => Object.fromEntries(agents.map((a) => [a.id, a])), [agents]);
  const modelMap = useMemo(() => Object.fromEntries(models.map((m) => [m.id, m])), [models]);
  const model = modelMap[agentState.modelId] || modelMap[agent.defaultModel] || models[0] || null;
  const currentCli = model?.provider || 'codex';
  const cliModels = useMemo(() => {
    const list = models.filter((m) => m.provider === currentCli);
    return list.length ? list : models;
  }, [models, currentCli]);
  const modelGroups = useMemo(() => {
    const groups: { label: string; models: ModelDef[] }[] = [];
    for (const m of cliModels) {
      const label = m.group || PROVIDERS[m.provider]?.vendor || 'Models';
      let g = groups.find((x) => x.label === label);
      if (!g) {
        g = { label, models: [] };
        groups.push(g);
      }
      g.models.push(m);
    }
    return groups;
  }, [cliModels]);
  const effortOptions = useMemo(() => {
    const ids = model?.efforts?.length ? model.efforts : ['low', 'medium', 'high'];
    return ids.map((id) => EFFORTS.find((e) => e.id === id) || { id, label: effortLabelOr(id), hint: '' });
  }, [model]);
  // Offices from before the shared setting can still be mixed; offer to bring everyone together.
  const mixedClis = agents.some((a) => {
    const m = modelMap[project.agents[a.id]?.modelId || a.defaultModel];
    return Boolean(m && m.provider !== currentCli);
  });
  const providerMeta = model ? PROVIDERS[model.provider] : null;
  const providerState = providers.find((p) => p.id === model?.provider);
  const providerHealth = !providerState ? 'unknown' : providerState.ready ? 'ready' : providerState.installed ? 'warn' : 'off';
  const providerVersion = providerState?.version ? providerState.version.replace(/^(?:codex-cli|opencode)\s+v?/i, '') : '';
  const hasSession = Object.keys(agentState.sessions || {}).length > 0;
  const effortHint = effortOptions.find((e) => e.id === agentState.effort)?.hint || '';
  const activeModelArg = model ? cliPreviewModel(model, agentState.effort) : '';
  const canVisualReview =
    agent.id === 'frontend' ||
    Boolean(agent.custom && /(frontend|web|ui|ux|design|motion|react|interface)/i.test(`${agent.role} ${(agent.skills || []).join(' ')}`));

  const latestDone = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role === 'assistant' && m.status === 'done') return m;
    }
    return null;
  }, [messages]);

  const handoffTeammates = agents.filter((a) => a.id !== agent.id);

  // Auto-scroll while streaming, unless the reader deliberately scrolled up.
  // The empty "meet your specialist" state always starts at the top.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (messages.length === 0 && !run) {
      el.scrollTop = 0;
      nearBottomRef.current = true;
      return;
    }
    if (!nearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, run?.text, run?.thought?.text, run?.steps.length, working]);

  // Auto-grow the composer.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(168, Math.max(50, el.scrollHeight))}px`;
  }, [draft]);

  // Clear the draft once visual feedback from the review window has been delivered to this agent.
  useEffect(() => {
    if (clearDraftToken > 0) {
      setDraft('');
      setComposerError('');
    }
  }, [clearDraftToken]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 110;
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    // UI/frontend agents: if the founder is describing a visual problem in a specific part of the
    // interface, open the visual review flow so they can mark it in their running app first.
    if (canVisualReview && looksLikeVisualIssue(text)) {
      onVisualReview(agent.id, text);
      return;
    }
    setSending(true);
    setComposerError('');
    nearBottomRef.current = true;
    try {
      await onSend(agent.id, text);
      setDraft('');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Could not send the task.');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const queue = agentState.queue || [];
  const changeQueue = async (change: () => Promise<void>) => {
    setComposerError('');
    try {
      await change();
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Could not change the queue.');
    }
  };

  const handleStop = async () => {
    if (stopping) return;
    setStopping(true);
    setComposerError('');
    try {
      const stopped = await onStop(agent.id);
      if (!stopped) setComposerError('Nothing is running right now.');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Could not stop the run.');
    } finally {
      setStopping(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const handleCliChange = async (newCli: string) => {
    const list = models.filter((m) => m.provider === newCli);
    if (!list.length) {
      onNotify(`No models are available for the ${newCli} CLI right now. Refresh the catalog or check your installation.`, 'error');
      return;
    }
    try {
      await onOfficeCli(newCli);
      onNotify(`Everyone in the office now uses ${PROVIDERS[newCli as keyof typeof PROVIDERS]?.name || newCli}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not switch the CLI.', 'error');
    }
  };

  const handleModelChange = async (newModelId: string) => {
    const nextModel = modelMap[newModelId] || models.find((m) => m.id === newModelId);
    if (!nextModel) return;
    const nextEffort = nextModel.efforts.includes(agentState.effort) ? agentState.effort : nextModel.defaultEffort;
    try {
      await onUpdateConfig(agent.id, { modelId: newModelId, effort: nextEffort });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update the model.', 'error');
    }
  };

  const handleEffortChange = async (nextEffort: string) => {
    try {
      await onUpdateConfig(agent.id, { effort: nextEffort });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update reasoning effort.', 'error');
    }
  };

  const handleReset = async () => {
    if (resetting || working) return;
    setResetting(true);
    try {
      await onResetSession(agent.id);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not reset the session.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleHandoff = async () => {
    if (!handoffTarget || handoffBusy || working) return;
    setHandoffBusy(true);
    setHandoffError('');
    nearBottomRef.current = true;
    try {
      await onHandoff(agent.id, handoffTarget);
    } catch (err) {
      setHandoffError(err instanceof Error ? err.message : 'Could not hand off the work.');
      setHandoffBusy(false);
    }
  };

  const usePrompt = (prompt: string) => {
    setDraft(prompt);
    setComposerError('');
    nearBottomRef.current = true;
    window.setTimeout(() => {
      textareaRef.current?.focus();
      const el = textareaRef.current;
      if (el) el.setSelectionRange(el.value.length, el.value.length);
    }, 20);
  };

  const statusKind = working ? 'working' : agentState.lastRunStatus === 'error' ? 'attention' : 'ready';
  const statusText = working ? 'Working' : agentState.lastRunStatus === 'error' ? 'Needs attention' : 'Ready';

  return (
    <section className="panel" style={{ ['--accent' as string]: agent.color }} aria-label={`Chat with ${agent.name}`}>
      <div className="panel__hero">
        <div className="panel__hero-glow" />
        <div className="panel__hero-row">
          <AgentAvatar agent={agent} size={54} active={working} />
          <div className="panel__identity">
            <div className="panel__name-row">
              <h2>{agent.name}</h2>
              <span className={`status-pill status-pill--${statusKind}`}>
                <i />
                {statusText}
              </span>
            </div>
            <div className="panel__role">
              {agent.role}
              {onPip && <em className="pip-chip" title="On a performance improvement plan">On PIP</em>}
            </div>
          </div>
          <button
            type="button"
            className="fire-btn"
            onClick={() => onFire(agent.id)}
            disabled={working}
            title={working ? 'Stop the current run before letting this employee go' : `Let ${agent.firstName} go`}
          >
            <UserMinus size={13.5} />
            <span>Fire</span>
          </button>
          <button type="button" className="icon-btn panel__close" onClick={onClose} title="Close (Esc)" aria-label="Close agent panel">
            <X size={18} />
          </button>
        </div>
        <p className="panel__tagline">{agent.tagline}</p>
      </div>

      <div className="panel__config">
        <div className="config-grid config-grid--three">
          <label className="select-field">
            <span className="select-field__label">CLI · everyone</span>
            <div className="select-wrap" title={providerMeta ? `${providerMeta.name} · ${providerMeta.vendor}` : 'CLI'}>
              <select
                value={currentCli}
                onChange={(e) => void handleCliChange(e.target.value)}
                disabled={working}
                aria-label="CLI"
              >
                {PROVIDER_ORDER.map((pid) => {
                  const meta = PROVIDERS[pid];
                  const st = providers.find((p) => p.id === pid);
                  const missing = st ? !st.installed : false;
                  return (
                    <option key={pid} value={pid} disabled={missing}>
                      {meta.name}
                      {missing ? ' (missing)' : ''}
                    </option>
                  );
                })}
              </select>
              <ChevronDown size={14} className="select-wrap__chev" />
            </div>
          </label>

          <label className="select-field">
            <span className="select-field__label">Model</span>
            <div className="select-wrap" title={model ? `${model.label} — ${model.description}` : 'Model'}>
              <select
                value={model?.id || agentState.modelId}
                onChange={(e) => void handleModelChange(e.target.value)}
                disabled={working}
                aria-label="Model"
              >
                {modelGroups.length > 1
                  ? modelGroups.map((group) => (
                      <optgroup key={group.label} label={group.label}>
                        {group.models.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : cliModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
              </select>
              <ChevronDown size={14} className="select-wrap__chev" />
            </div>
          </label>

          <label className="select-field">
            <span className="select-field__label">Effort</span>
            <div className="select-wrap" title={effortHint || 'Reasoning effort passed to the CLI'}>
              <select
                value={effortOptions.some((e) => e.id === agentState.effort) ? agentState.effort : effortOptions[0]?.id || ''}
                onChange={(e) => void handleEffortChange(e.target.value)}
                disabled={working}
                aria-label="Reasoning effort"
              >
                {effortOptions.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="select-wrap__chev" />
            </div>
          </label>
        </div>

        <div className="provider-line">
          <span className={`cli-dot cli-dot--${providerHealth}`} />
          <span className="provider-line__name">
            {providerMeta ? `${providerMeta.name} · ${providerMeta.vendor}` : 'Local CLI'}
            {providerVersion ? ` v${providerVersion}` : ''}
          </span>
          {providerState && <span className="provider-line__state">{providerState.note}</span>}
          <button
            type="button"
            className="fresh-btn"
            onClick={() => void handleReset()}
            disabled={working || resetting || !hasSession}
            title={
              hasSession
                ? 'Start a fresh CLI session next time. Chat history stays; role and project brief are sent once again.'
                : 'Already on a fresh CLI session. Session resumes automatically after the first task.'
            }
          >
            {resetting ? <LoaderCircle size={12} className="spin" /> : <RotateCcw size={12} />}
            Fresh session
          </button>
        </div>

        <div className="cli-preview" title={`${activeModelArg}\nPassed directly to the CLI on every run`}>
          <Terminal size={12} />
          <code>{activeModelArg}</code>
        </div>
        {mixedClis && (
          <button type="button" className="fresh-btn" onClick={() => void handleCliChange(currentCli)}>
            Use {providerMeta?.name || currentCli} for everyone
          </button>
        )}
        {effortHint && (
          <div className="config-note">
            {effortHint} · set in the CLI itself ({currentCli === 'codex' ? '-c model_reasoning_effort' : currentCli === 'claude' ? '--effort' : '-m model#variant'}).
          </div>
        )}
      </div>

      <div className="panel__chat" ref={scrollRef} onScroll={handleScroll}>
        {messages.length === 0 && !run && (
          <div className="panel-empty">
            <div className="panel-empty__avatar">
              <AgentAvatar agent={agent} size={56} />
            </div>
            <h3>Meet {agent.firstName}</h3>
            <p>{agent.tagline}</p>
            <div className="skill-chips">
              {agent.skills.map((s) => (
                <span key={s} className="skill-chip">
                  {s}
                </span>
              ))}
            </div>
            <div className="prompt-suggest">
              <span className="prompt-suggest__label">Try a first task</span>
              {agent.quickPrompts.map((p) => (
                <button key={p} type="button" className="prompt-suggest__item" onClick={() => usePrompt(p)}>
                  <ArrowUpRight size={13} />
                  <span>{p}</span>
                </button>
              ))}
            </div>
            <span className="panel-empty__hint">Tap a suggestion to edit it, then send when you’re ready.</span>
            <details className="playbook">
              <summary>
                <BookOpen size={12} />
                <span>Elite pipeline &amp; GitHub sources</span>
                <em>{agent.pipeline.length} steps · {agent.github.length} sources</em>
                <ChevronDown size={12} className="playbook__chev" />
              </summary>
              <ol className="playbook__pipeline">
                {agent.pipeline.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
              <div className="playbook__sources">
                {agent.github.map((g, i) =>
                  g.repo ? (
                    <button
                      key={`${g.repo}-${i}`}
                      type="button"
                      className="playbook__source"
                      onClick={() => {
                        const url = `https://github.com/${g.repo}`;
                        if (window.nexus?.openExternal) void window.nexus.openExternal(url);
                        else window.open(url, '_blank', 'noopener,noreferrer');
                      }}
                      title={`Open github.com/${g.repo}`}
                    >
                      <ExternalLink size={11} />
                      <span>
                        <strong>{g.repo}</strong>
                        <small>{g.why}</small>
                      </span>
                    </button>
                  ) : (
                    <div key={`prompt-${i}`} className="playbook__source playbook__source--static">
                      <BookOpen size={11} />
                      <span>
                        <strong>{g.label || 'Prompt / library'}</strong>
                        <small>{g.why}</small>
                      </span>
                    </div>
                  )
                )}
              </div>
              <div className="playbook__note">Saved locally at .nexus/playbooks/{agent.id}.md and included in {agent.firstName}’s brief.</div>
            </details>
          </div>
        )}

        {messages.map((m) => (
          <MessageItem key={m.id} message={m} agent={agent} agentMap={agentMap} projectId={project.id} onSelectAgent={onSelectAgent} />
        ))}

        {run && (() => {
          const liveText = stripRelayForDisplay(run.text);
          return (
            <div className="msg msg--assistant msg--streaming">
              <div className="msg__top">
                <span className="msg__who">
                  <span className="msg__dot" style={{ background: agent.color }} />
                  {agent.firstName}
                  <span className="msg__time">now</span>
                </span>
                <span className="msg__chips">
                  <span className="tag-chip">{run.modelLabel}</span>
                  <span className="effort-chip">{effortLabelOr(run.effort)}</span>
                </span>
              </div>
              {liveText ? (
                <div className="msg__body md">
                  <Markdown>{liveText}</Markdown>
                  <span className="stream-caret" />
                </div>
              ) : (
                <div className="stream-wait">
                  <div className="stream-thought">
                    <span className="stream-thought__icon">
                      <ThoughtIcon kind={run.thought.kind} size={14} />
                    </span>
                    <span>{run.thought.text}</span>
                    <span className="typing-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <div className="skeleton-lines" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div className="stream-note">
                    {run.kind === 'relay'
                      ? 'Relayed teammate task — progress comes from CLI events, no extra model calls.'
                      : 'Progress is mapped from CLI events — no extra model calls.'}
                  </div>
                </div>
              )}
              <WorkLog steps={run.steps} live />
            </div>
          );
        })()}
      </div>

      <div className="panel__composer">
        {canVisualReview && (
          <button
            type="button"
            className="visual-review-btn"
            onClick={() => onVisualReview(agent.id, draft.trim() || undefined)}
            title={`Open your local app, mark the issue with a box and send an annotated screenshot to ${agent.firstName}`}
          >
            <span className="visual-review-btn__icon">
              <ScanEye size={15} />
            </span>
            <span className="visual-review-btn__text">
              <strong>Review UI visually</strong>
              <small>Open my local app · mark the issue · send annotated feedback</small>
            </span>
            <MousePointerClick size={14} className="visual-review-btn__tail" />
          </button>
        )}
        {latestDone && (
          <div className="handoff-bar">
            <span className="handoff-bar__label">
              <GitBranch size={12} /> Hand off latest output
            </span>
            <select
              value={handoffTarget}
              onChange={(e) => {
                setHandoffTarget(e.target.value);
                setHandoffError('');
              }}
              disabled={working || handoffBusy}
              aria-label="Choose a teammate for handoff"
            >
              <option value="">Choose teammate…</option>
              {handoffTeammates.map((t) => {
                const busy = Boolean(runs[t.id]) || project.agents[t.id]?.status === 'working';
                return (
                  <option key={t.id} value={t.id}>
                    {t.firstName} · {t.shortRole}
                    {busy ? ' (will queue)' : ''}
                  </option>
                );
              })}
            </select>
            <button
              type="button"
              className="handoff-bar__btn"
              onClick={() => void handleHandoff()}
              disabled={!handoffTarget || working || handoffBusy}
              title="Send the latest completed output to a teammate"
            >
              {handoffBusy ? <LoaderCircle size={12} className="spin" /> : <ArrowRight size={12} />}
              Hand off
            </button>
          </div>
        )}
        {handoffError && (
          <div className="composer-error">
            <TriangleAlert size={13} />
            <span>{handoffError}</span>
          </div>
        )}

        {composerError && (
          <div className="composer-error" role="alert">
            <TriangleAlert size={13} />
            <span>{composerError}</span>
            <button type="button" onClick={() => setComposerError('')} aria-label="Dismiss error">
              <X size={12} />
            </button>
          </div>
        )}

        {approval && (
          <div className="approval-card" role="alert" data-approval-id={approval.id}>
            <div className="approval-card__icon">{approval.kind === 'approval' ? <Lock size={17} /> : <KeyRound size={17} />}</div>
            <div className="approval-card__text">
              <strong>
                {agent.firstName} needs {approval.kind === 'password' || approval.kind === 'secret' ? 'a secret' : approval.kind === 'approval' ? 'your approval' : 'your input'}
              </strong>
              <span className="approval-card__title">{approval.title}</span>
              <p>{approval.prompt}</p>
              {approval.why && <small>{approval.why}</small>}
            </div>
            <button type="button" className="btn btn--primary approval-card__btn" onClick={() => onOpenApproval(agent.id)}>
              <Terminal size={14} /> Open secure terminal
            </button>
          </div>
        )}

        {agentState.gate && (agentState.gate.status === 'active' || !working) && <QualityCard gate={agentState.gate} firstName={agent.firstName} onAccept={() => onAcceptAsIs(agent.id)} />}

        {queue.length > 0 && (
          <div className="task-queue">
            <div className="task-queue__head">
              <strong>Up next · {queue.length}</strong>
              {agentState.queueHeld ? (
                <>
                  <span>{agentState.queueHeld}</span>
                  <button type="button" onClick={() => void changeQueue(() => onResumeQueue(agent.id))}>Continue</button>
                </>
              ) : (
                <span>{working ? 'Starts when this task is done' : agentState.gate?.status === 'active' ? 'Starts when the check is over' : 'Starts when a desk lane is free'}</span>
              )}
            </div>
            <ol>
              {queue.map((q) => (
                <li key={q.id}>
                  <span title={q.params.message}>{q.params.kind === 'rework' ? 'Correction of the last report' : q.params.kind === 'gate' ? 'Quality check' : q.params.message}</span>
                  <button type="button" onClick={() => void changeQueue(() => onRemoveQueued(agent.id, q.id))} aria-label="Remove from queue" title="Remove from queue">
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className={`composer${working ? ' is-working' : ''}`}>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (composerError) setComposerError('');
            }}
            onKeyDown={handleKeyDown}
            placeholder={working || agentState.gate?.status === 'active' ? `Queue the next task for ${agent.firstName}…` : `Give ${agent.firstName} a task…`}
            rows={1}
            maxLength={24000}
            aria-label={`Message ${agent.name}`}
          />
          {working && (
            <button type="button" className="send-btn send-btn--stop" onClick={() => void handleStop()} disabled={stopping} title="Stop run">
              {stopping ? <LoaderCircle size={15} className="spin" /> : <Square size={13} fill="currentColor" />}
              <span>Stop</span>
            </button>
          )}
          <button
            type="button"
            className="send-btn"
            onClick={() => void send()}
            disabled={!draft.trim() || sending}
            title={working ? 'Add to queue (Enter)' : 'Send task (Enter)'}
            aria-label={working ? 'Add to queue' : 'Send task'}
          >
            {sending ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={17} />}
          </button>
        </div>
        <div className="composer__hints">
          <span>
            <kbd>Enter</kbd> send · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line
          </span>
          <span className="composer__hint-right">
            <Zap size={11} /> auto team relay · thoughts 0 extra tokens
          </span>
        </div>
        <div className="composer__trust">
          <ShieldCheck size={12} />
          <span>Edits files, runs commands &amp; relays to teammates in this folder.</span>
          <button type="button" className="composer__link" onClick={onOpenFolder}>
            Open folder
          </button>
        </div>
      </div>
    </section>
  );
}
