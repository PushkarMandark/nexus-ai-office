import { useEffect, useState } from 'react';
import { Check, ClipboardCheck, LoaderCircle, RotateCcw, Star, X } from 'lucide-react';
import { formatDuration, type ReviewFeedback } from '../api';
import type { AgentDef, Performance, TaskReview } from '../types';
import { AgentAvatar } from './AgentAvatar';
import { Markdown } from './AgentPanel';

const QUALITY_LABELS: Record<string, string> = { good: 'Good', great: 'Great', outstanding: 'Outstanding' };

type TaskReportModalProps = {
  review: TaskReview;
  performance: Performance;
  agent: AgentDef | null;
  onLater: () => void;
  onSubmit: (feedback: ReviewFeedback) => Promise<void>;
};

/** What an agent delivered, and the founder's verdict on it. Mount with a key per report. */
export function TaskReportModal({ review, performance, agent, onLater, onSubmit }: TaskReportModalProps) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [quality, setQuality] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      e.stopPropagation();
      onLater();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onLater]);

  const isGoal = review.kind === 'goal';
  const firstName = isGoal ? 'the team' : agent?.firstName || review.name.split(' ')[0];
  const answered = performance.checks.every((c) => c.id in checks);
  const allCorrect = answered && performance.checks.every((c) => checks[c.id]);
  const reworks = review.rounds.length;
  const rating = quality ? Math.max(1, performance.quality[quality] - performance.reworkCost * reworks) : null;
  const ready = answered && (allCorrect ? Boolean(quality) : comment.trim().length >= 3);

  const submit = async (feedback: ReviewFeedback) => {
    setBusy(true);
    setError('');
    try {
      await onSubmit(feedback);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your feedback.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal modal--report" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <div className="modal__head">
          <div className="report-who">
            {agent && <AgentAvatar agent={agent} size={46} active />}
            <div>
              <div className="eyebrow">
                <ClipboardCheck size={12} /> {reworks ? `Reworked ${reworks === 1 ? 'once' : `${reworks} times`}` : isGoal ? 'Goal reached' : 'Task finished'} · {formatDuration(review.durationMs)}
              </div>
              <h2 id="report-title">{isGoal ? 'The team’s goal report' : `${firstName}’s report`}</h2>
              {isGoal && <p>Your rating counts for all {review.team?.length || 1} people who worked on it.</p>}
            </div>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onLater} disabled={busy} aria-label="Decide later">
            <X size={18} />
          </button>
        </div>

        <details className="report-task">
          <summary>What you asked for</summary>
          <p>{review.task}</p>
        </details>
        {review.reworkFailed && (
          <div className="form-error" role="status">The last rework did not finish, so this is still the earlier report.</div>
        )}
        <div className="report-body">
          <Markdown>{review.report}</Markdown>
        </div>

        <div className="report-checks">
          {performance.checks.map((c) => (
            <div key={c.id} className="report-check" role="group" aria-label={c.label}>
              <span>{c.label}</span>
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  className={`report-answer${checks[c.id] === v ? (v ? ' is-yes' : ' is-no') : ''}`}
                  aria-pressed={checks[c.id] === v}
                  disabled={busy}
                  onClick={() => setChecks((prev) => ({ ...prev, [c.id]: v }))}
                >
                  {v ? <Check size={13} /> : <X size={13} />} {v ? 'Yes' : 'No'}
                </button>
              ))}
            </div>
          ))}
        </div>

        {allCorrect && (
          <div className="report-quality" role="group" aria-label="How good was it?">
            <span>How good was it?</span>
            {Object.keys(performance.quality).map((q) => (
              <button key={q} type="button" className={`report-answer${quality === q ? ' is-yes' : ''}`} aria-pressed={quality === q} disabled={busy} onClick={() => setQuality(q)}>
                {QUALITY_LABELS[q] || q}
              </button>
            ))}
            {rating !== null && (
              <strong className="report-rating">
                <Star size={14} /> {rating.toFixed(2)} / 5
                {reworks > 0 && <small> after {reworks} rework{reworks === 1 ? '' : 's'}</small>}
              </strong>
            )}
          </div>
        )}

        {answered && (
          <label className="field report-comment">
            <span className="field__label">
              {allCorrect ? 'Comment (optional)' : `What should ${firstName} fix?`} {!allCorrect && <em>*</em>}
            </span>
            <textarea rows={3} maxLength={4000} value={comment} disabled={busy} onChange={(e) => setComment(e.target.value)} />
          </label>
        )}

        {error && <div className="form-error" role="alert">{error}</div>}

        <div className="modal__actions">
          <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => void submit({ skip: true })}>
            Don’t rate this
          </button>
          <div className="modal__buttons">
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={onLater}>
              Later
            </button>
            <button
              type="button"
              className="btn btn--primary"
              disabled={busy || !ready}
              onClick={() => void submit({ checks, comment: comment.trim(), ...(allCorrect && quality ? { quality } : {}) })}
            >
              {busy ? <LoaderCircle size={15} className="spin" /> : answered && !allCorrect ? <RotateCcw size={15} /> : <Check size={15} />}
              {answered && !allCorrect ? `Send back to ${firstName}` : 'Save rating'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
