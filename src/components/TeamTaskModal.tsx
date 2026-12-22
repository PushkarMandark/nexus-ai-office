import { useEffect, useRef, useState } from 'react';
import { ArrowRight, GitBranch, LoaderCircle, Network, Sparkles, X } from 'lucide-react';
import type { AgentDef } from '../types';
import { AgentAvatar } from './AgentAvatar';

const TEAM_IDEAS = [
  'Plan and build the MVP for this project end to end: business spec, design, UI, backend, tests and deployment docs.',
  'Design the onboarding flow and visualize it frame by frame as numbered UI states, then hand it to Frontend to build.',
  'Audit the current app for security, quality and missing tests — fix the findings and verify everything.',
  'Create the game concept, frame-by-frame storyboard, core assets and a playable vertical slice.',
];

type TeamTaskModalProps = {
  open: boolean;
  projectName: string;
  agents: AgentDef[];
  onClose: () => void;
  onSubmit: (message: string, leadAgentId: string) => Promise<void>;
};

export function TeamTaskModal({ open, projectName, agents, onClose, onSubmit }: TeamTaskModalProps) {
  const [message, setMessage] = useState('');
  const [leadId, setLeadId] = useState('pm');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const taRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    setMessage('');
    setLeadId('pm');
    setSubmitting(false);
    setError('');
    const t = window.setTimeout(() => taRef.current?.focus(), 70);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, submitting, onClose]);

  if (!open) return null;
  const lead = agents.find((a) => a.id === leadId) || agents[0];

  const start = async () => {
    const text = message.trim();
    if (text.length < 4) {
      setError('Describe what you want the team to tackle.');
      taRef.current?.focus();
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onSubmit(text, leadId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start the team task.');
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !submitting) onClose(); }}>
      <div className="modal modal--team" role="dialog" aria-modal="true" aria-labelledby="team-task-title">
        <div className="modal__glow modal__glow--mint" />
        <div className="modal__head">
          <div>
            <div className="eyebrow eyebrow--mint">
              <Network size={12} /> Team task · {projectName}
            </div>
            <h2 id="team-task-title">Put the whole office on it</h2>
            <p>
              Your lead plans the work, does their part, then relays concrete tasks to the right teammates. Everyone
              sees the shared workspace, results come back automatically, and every handoff is visible in chat.
            </p>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={submitting} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="team-flow">
          <div className="team-flow__step">
            <span>1</span>
            <div>
              <strong>Lead plans &amp; builds</strong>
              <small>Owns the outcome and starts the work</small>
            </div>
          </div>
          <GitBranch size={14} className="team-flow__arrow" />
          <div className="team-flow__step">
            <span>2</span>
            <div>
              <strong>Relays to specialists</strong>
              <small>Only the teammates who add real value</small>
            </div>
          </div>
          <GitBranch size={14} className="team-flow__arrow" />
          <div className="team-flow__step">
            <span>3</span>
            <div>
              <strong>Results flow back</strong>
              <small>Lead integrates · up to 8 relayed runs</small>
            </div>
          </div>
        </div>

        <div className="team-form">
          <label className="field">
            <span className="field__label">
              What should the team tackle? <em>*</em>
            </span>
            <textarea
              ref={taRef}
              value={message}
              onChange={(e) => {
                setMessage(e.target.value);
                if (error) setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void start();
                }
              }}
              placeholder="Describe the outcome you want. The lead will decide who else needs to be involved…"
              rows={4}
              maxLength={8000}
              disabled={submitting}
            />
            <div className="team-ideas">
              {TEAM_IDEAS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  className="team-idea"
                  disabled={submitting}
                  onClick={() => {
                    setMessage(idea);
                    setError('');
                    taRef.current?.focus();
                  }}
                >
                  <Sparkles size={11} />
                  <span>{idea}</span>
                </button>
              ))}
            </div>
          </label>

          <div className="team-lead">
            <div className="team-lead__pick">
              <span className="field__label">Team lead</span>
              <div className="select-wrap">
                <select value={leadId} onChange={(e) => setLeadId(e.target.value)} disabled={submitting} aria-label="Team lead">
                  {agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} — {a.role}
                    </option>
                  ))}
                </select>
                <span className="select-wrap__chev">▾</span>
              </div>
            </div>
            <div className="team-lead__preview">
              <AgentAvatar agent={lead} size={42} active />
              <div>
                <strong>
                  {lead.firstName} leads <span>· {lead.shortRole}</span>
                </strong>
                <small>{lead.tagline}</small>
              </div>
            </div>
          </div>

          {error && (
            <div className="form-error" role="alert">
              <Network size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal__actions">
            <span className="modal__note">
              <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to launch · routing costs 0 extra tokens · live progress opens in Work.
            </span>
            <div className="modal__buttons">
              <button type="button" className="btn btn--ghost" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="button" className="btn btn--primary btn--mint" onClick={() => void start()} disabled={submitting}>
                {submitting ? (
                  <>
                    <LoaderCircle size={15} className="spin" /> Briefing the team…
                  </>
                ) : (
                  <>
                    Launch team task <ArrowRight size={15} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
