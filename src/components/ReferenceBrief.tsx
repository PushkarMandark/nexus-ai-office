/** What should the team make of the clip or picture the founder has just added? */
import { useMemo, useState } from 'react';
import { LoaderCircle, Send, X } from 'lucide-react';
import { REFERENCE_JOBS, agentsForIssue, gameTemplate } from '../../shared/game-studio.js';
import type { AgentDef } from '../types';

type ReferenceBriefProps = {
  files: string[];
  kind: 'video' | 'image';
  team: AgentDef[];
  busyIds: string[];
  onCancel: () => void;
  /** `hire` is a template to take on first when nobody suitable is here. */
  onSend: (job: { agentId: string; hire: string | null; message: string }) => Promise<void>;
};

export function ReferenceBrief({ files, kind, team, busyIds, onCancel, onSend }: ReferenceBriefProps) {
  const jobs = REFERENCE_JOBS.filter((j) => j.on === kind);
  const [jobId, setJobId] = useState(jobs[0].id);
  const [picked, setPicked] = useState('');
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const job = jobs.find((j) => j.id === jobId) || jobs[0];
  const able = useMemo(() => agentsForIssue(jobId, team).filter((c) => c.fits && job.who.includes(c.agent.jdTemplateId || c.agent.id)), [jobId, team, job]);
  const newcomer = job.who.map((id) => gameTemplate(id)).find((t) => t && !team.some((a) => a.jdTemplateId === t.id)) || null;
  const best = able[0]?.agent;
  // Offer the best specialist first, even when that means hiring them.
  const hireFirst = newcomer && (!best || job.who.indexOf(newcomer.id) < job.who.indexOf(best.jdTemplateId || best.id));
  const choice = picked || (hireFirst ? `hire:${newcomer.id}` : best?.id || '');

  return (
    <form
      className="fs-issue"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        const hire = choice.startsWith('hire:') ? choice.slice(5) : null;
        try {
          await onSend({
            agentId: hire ? '' : choice,
            hire,
            message: `${job.task}\n\nReference: ${files.join(', ')}${wish.trim() ? `\n\nMy wishes: ${wish.trim()}` : ''}`,
          });
        } catch (err) {
          setError(err instanceof Error ? err.message : 'The task could not be sent.');
          setBusy(false);
        }
      }}
    >
      <div className="fs-issue__head">
        <strong>What should we make?</strong>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
          <X size={14} />
        </button>
      </div>
      <p className="fs-issue__hint">{files.map((f) => f.split('/').pop()).join(', ')}</p>
      <div className="fs-issue__types" role="group" aria-label="What to make">
        {jobs.map((j) => (
          <button
            key={j.id}
            type="button"
            title={j.hint}
            className={j.id === jobId ? 'is-on' : ''}
            aria-pressed={j.id === jobId}
            onClick={() => {
              setJobId(j.id);
              setPicked('');
            }}
          >
            {j.label}
          </button>
        ))}
      </div>
      <p className="fs-issue__hint">{job.hint}.</p>
      <textarea value={wish} onChange={(e) => setWish(e.target.value)} maxLength={6000} rows={3} placeholder="Changes you want, e.g. at night, in snow, with a robot hero" aria-label="Your wishes" />
      <label>
        Who makes it
        <select value={choice} onChange={(e) => setPicked(e.target.value)}>
          {newcomer && (
            <option value={`hire:${newcomer.id}`}>
              Hire {newcomer.person}, {newcomer.role}
            </option>
          )}
          {able.map(({ agent: a }) => (
            <option key={a.id} value={a.id}>
              {a.firstName}, {a.role}
              {busyIds.includes(a.id) ? ' (busy, goes in the queue)' : ''}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="fs-issue__error">{error}</p>}
      <button type="submit" className="btn btn--primary" disabled={busy || !choice}>
        {busy ? <LoaderCircle size={13} className="spin" /> : <Send size={13} />} {choice.startsWith('hire:') ? 'Hire and start' : 'Start'}
      </button>
    </form>
  );
}
