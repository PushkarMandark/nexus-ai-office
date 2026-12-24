import { useEffect, useState } from 'react';
import { Check, Circle, Clock, LoaderCircle, Pause, Play, Square, Target, X } from 'lucide-react';
import { membersFor, projectType as findProjectType } from '../../shared/project-types.js';
import { formatClock } from '../api';
import type { ActiveRun, AgentDef, Goal } from '../types';
import { AgentAvatar } from './AgentAvatar';

const STATUS: Record<Goal['status'], string> = { active: 'Working', paused: 'Waiting for you', reached: 'Reached', stopped: 'Stopped' };
const TASK_STATUS = { queued: 'Next', running: 'Working', done: 'Done', failed: 'Failed' } as const;

type GoalModalProps = {
  goal: Goal | null;
  /** The kind of project, which brings its own lead and stages. */
  projectType: string | null;
  agents: AgentDef[];
  agentMap: Record<string, AgentDef>;
  /** Live runs, so the goal view never claims somebody is planning while they are not. */
  runs: Record<string, ActiveRun>;
  maxConcurrency: number;
  onClose: () => void;
  onStart: (text: string, leadAgentId: string) => Promise<void>;
  onControl: (action: 'pause' | 'resume' | 'stop' | 'note', note?: string) => Promise<void>;
};

export function GoalModal({ goal, projectType, agents, agentMap, runs, maxConcurrency, onClose, onStart, onControl }: GoalModalProps) {
  const open = goal && (goal.status === 'active' || goal.status === 'paused') ? goal : null;
  const [writeNew, setWriteNew] = useState(!goal);
  const [text, setText] = useState('');
  const kind = findProjectType(projectType);
  const stageNow = kind ? Math.max(0, kind.stages.findIndex((s) => s.id === goal?.stage)) : 0;
  const [leadId, setLeadId] = useState((kind && membersFor([kind.lead], agents)[0]?.id) || (agents.some((a) => a.id === 'pm') ? 'pm' : agents[0]?.id || ''));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmStop, setConfirmStop] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };
  const showForm = !open && (writeNew || !goal);
  const met = goal?.criteria.filter((c) => c.met).length || 0;
  const roundTasks = goal?.tasks.filter((t) => t.round === goal.round) || [];
  const activeCount = Object.keys(runs).length;
  const busyLanes = activeCount >= maxConcurrency;
  const leadName = agentMap[goal?.leadId || '']?.firstName || 'The lead';
  const leadRun = goal ? runs[goal.leadId] : null;
  const checkerRun = goal?.checkerId ? runs[goal.checkerId] : null;
  const taskCounts = {
    running: roundTasks.filter((t) => t.status === 'running').length,
    queued: roundTasks.filter((t) => t.status === 'queued').length,
    done: roundTasks.filter((t) => t.status === 'done').length,
    failed: roundTasks.filter((t) => t.status === 'failed').length,
  };
  let now = '';
  let moving = true;
  if (goal?.phase === 'work') {
    now =
      taskCounts.running > 0
        ? `Round ${goal.round}: ${taskCounts.running} running · ${taskCounts.queued} next · ${taskCounts.done} done`
        : taskCounts.queued > 0
          ? busyLanes
            ? `Round ${goal.round}: ${taskCounts.queued} task${taskCounts.queued === 1 ? '' : 's'} waiting for a free desk lane (${activeCount}/${maxConcurrency} busy)`
            : `Round ${goal.round}: starting ${taskCounts.queued} task${taskCounts.queued === 1 ? '' : 's'}…`
          : `Round ${goal.round}: wrapping up`;
    moving = taskCounts.running > 0;
  } else if (goal?.phase === 'measure') {
    now = 'Nexus is measuring the finished files';
  } else if (goal?.phase === 'verify') {
    const who = agentMap[goal.checkerId || '']?.firstName || 'A teammate';
    if (checkerRun) now = `${who} is checking whether the goal is really reached`;
    else {
      now = busyLanes
        ? `${who} is waiting for a free desk lane to run the independent check (${activeCount}/${maxConcurrency} busy)`
        : `${who} is starting the independent check…`;
      moving = false;
    }
  } else if (goal?.round) {
    if (leadRun?.kind === 'goal') now = `${leadName} is reviewing round ${goal.round}`;
    else if (leadRun) now = `${leadName} is finishing another task, then reviews round ${goal.round}`;
    else {
      now = busyLanes
        ? `${leadName} is waiting for a free desk lane to review round ${goal.round} (${activeCount}/${maxConcurrency} busy)`
        : `${leadName} is starting the review of round ${goal.round}…`;
      moving = false;
    }
  } else if (leadRun?.kind === 'goal') {
    now = `${leadName} is planning the first round`;
  } else if (leadRun) {
    now = `${leadName} is finishing another task, then plans the first round`;
  } else {
    now = busyLanes
      ? `${leadName} is waiting for a free desk lane to plan the first round (${activeCount}/${maxConcurrency} busy)`
      : `${leadName} is starting to plan the first round…`;
    moving = false;
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal modal--goal" role="dialog" aria-modal="true" aria-labelledby="goal-title">
        <div className="modal__head">
          <div>
            <div className="eyebrow eyebrow--mint">
              <Target size={12} /> Team goal{goal && !showForm ? ` · ${STATUS[goal.status]}` : ''}
            </div>
            <h2 id="goal-title">{showForm ? 'Give the team a goal' : goal!.criteria.length ? `${met} of ${goal!.criteria.length} criteria met` : 'Getting started'}</h2>
            {showForm && <p>{kind ? `The team takes it through ${kind.stages.length} stages, from ${kind.stages[0].name} to ${kind.stages[kind.stages.length - 1].name}, until a teammate has checked that it is reached.` : 'Everybody works on it together, round after round, until a teammate has checked that it is reached.'}</p>}
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={busy} aria-label="Close"><X size={18} /></button>
        </div>

        {showForm ? (
          <div className="form">
            <label className="field">
              <span className="field__label">What should be true when the team is finished? <em>*</em></span>
              <textarea rows={5} maxLength={8000} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="The habit tracker runs locally, users can add and tick off habits, and all tests pass." />
            </label>
            <label className="field">
              <span className="field__label">Team lead</span>
              <div className="select-wrap">
                <select value={leadId} disabled={busy} onChange={(e) => setLeadId(e.target.value)}>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.name} — {a.role}</option>)}
                </select>
                <span className="select-wrap__chev">▾</span>
              </div>
            </label>
            {error && <div className="form-error" role="alert">{error}</div>}
            <div className="modal__actions">
              <span className="modal__note">Runs without you and uses your CLI plan until the goal is reached. Pause or stop it at any time.</span>
              <button type="button" className="btn btn--primary btn--mint" disabled={busy || text.trim().length < 8} onClick={() => void act(async () => { await onStart(text.trim(), leadId); setWriteNew(false); })}>
                {busy ? <LoaderCircle size={15} className="spin" /> : <Target size={15} />} Start working
              </button>
            </div>
          </div>
        ) : (
          goal && (
            <div className="goal-view">
              <p className="goal-text">{goal.text}</p>
              {goal.status === 'active' && (
                <p className="goal-now">
                  {moving ? <LoaderCircle size={14} className="spin" /> : <Clock size={14} />} {now}
                </p>
              )}
              {goal.status === 'paused' && <p className="goal-now is-paused"><Pause size={14} /> {goal.pausedReason}</p>}
              {kind && goal.stage && (
                <ol className="goal-stages" aria-label="Stages">
                  {kind.stages.map((s, i) => (
                    <li key={s.id} className={goal.status === 'reached' || i < stageNow ? 'is-done' : i === stageNow ? 'is-now' : ''} title={`${s.work}\nProof: ${s.proof}`}>
                      {s.name}
                    </li>
                  ))}
                </ol>
              )}
              {goal.criteria.length > 0 && (
                <ul className="goal-criteria">
                  {goal.criteria.map((c) => (
                    <li key={c.text} className={c.met ? 'is-met' : ''}>
                      {c.met ? <Check size={15} aria-label="Met" /> : <Circle size={15} aria-label="Open" />} {c.text}
                    </li>
                  ))}
                </ul>
              )}
              {roundTasks.length > 0 && (
                <section>
                  <h3>Round {goal.round}</h3>
                  <ul className="goal-tasks">
                    {roundTasks.map((t) => (
                      <li key={t.id}>
                        {agentMap[t.to] && <AgentAvatar agent={agentMap[t.to]} size={26} active={t.status === 'running'} />}
                        <strong>{agentMap[t.to]?.firstName || t.to}</strong>
                        <span title={t.task}>{t.task}</span>
                        <em className={`is-${t.status}`}>{TASK_STATUS[t.status]}</em>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <details className="goal-log">
                <summary>What happened so far</summary>
                <ol>{[...goal.log].reverse().map((l, i) => <li key={`${l.ts}-${i}`}><time>{formatClock(l.ts)}</time> {l.text}</li>)}</ol>
              </details>
              {open && (
                <label className="field">
                  <span className="field__label">{open.status === 'paused' ? 'Your answer or guidance' : 'Tell the team something'}</span>
                  <textarea rows={2} maxLength={4000} value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
                </label>
              )}
              {error && <div className="form-error" role="alert">{error}</div>}
              <div className="modal__actions">
                {open ? (
                  <button type="button" className="btn btn--danger" disabled={busy} onClick={() => (confirmStop ? void act(() => onControl('stop')) : setConfirmStop(true))}>
                    <Square size={13} /> {confirmStop ? 'Yes, stop for good' : 'Stop goal'}
                  </button>
                ) : <span />}
                <div className="modal__buttons">
                  {open?.status === 'active' && (
                    <>
                      <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void act(() => onControl('pause'))}><Pause size={14} /> Pause</button>
                      <button type="button" className="btn btn--primary btn--mint" disabled={busy || !note.trim()} onClick={() => void act(async () => { await onControl('note', note.trim()); setNote(''); })}>Send to team</button>
                    </>
                  )}
                  {open?.status === 'paused' && (
                    <button type="button" className="btn btn--primary btn--mint" disabled={busy} onClick={() => void act(async () => { await onControl('resume', note.trim()); setNote(''); })}><Play size={14} /> Continue</button>
                  )}
                  {!open && <button type="button" className="btn btn--primary btn--mint" onClick={() => setWriteNew(true)}><Target size={14} /> New goal</button>}
                </div>
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
