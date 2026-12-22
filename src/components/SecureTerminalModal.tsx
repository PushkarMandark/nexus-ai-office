import { useEffect, useRef, useState } from 'react';
import { Ban, Check, Eye, EyeOff, KeyRound, LoaderCircle, Lock, ShieldCheck, Terminal, TriangleAlert, X } from 'lucide-react';
import type { AgentDef, ApprovalRequest } from '../types';

type SecureTerminalModalProps = {
  open: boolean;
  agent: AgentDef;
  approval: ApprovalRequest;
  onClose: () => void;
  onSubmit: (decision: 'approve' | 'deny', secret?: string) => Promise<void>;
};

const KIND_LABEL: Record<ApprovalRequest['kind'], string> = {
  approval: 'Permission request',
  password: 'Password / secret needed',
  secret: 'Secret needed',
  input: 'Input needed',
};

/**
 * In-app secure terminal shown when an agent asks for approval, a password or a secret.
 * The secret is masked, sent once to the continuation run via the child-process environment
 * (NEXUS_APPROVAL_SECRET) and is never written to chat, project files or logs.
 */
export function SecureTerminalModal({ open, agent, approval, onClose, onSubmit }: SecureTerminalModalProps) {
  const [secret, setSecret] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const needsSecret = approval.kind === 'password' || approval.kind === 'secret';
  const wantsText = approval.kind === 'input';

  useEffect(() => {
    if (!open) return;
    setSecret('');
    setReveal(false);
    setBusy(null);
    setError('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 120);
    return () => window.clearTimeout(t);
  }, [open, approval.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, busy, onClose]);

  if (!open) return null;

  const submit = async (decision: 'approve' | 'deny') => {
    if (busy) return;
    const value = secret;
    if (decision === 'approve' && needsSecret && !value.trim()) {
      setError(needsSecret ? 'Enter the password / secret first.' : 'Enter the requested input first.');
      inputRef.current?.focus();
      return;
    }
    setBusy(decision);
    setError('');
    try {
      await onSubmit(decision, decision === 'approve' && value ? value : undefined);
      setSecret('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The secure terminal could not deliver your answer.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal modal--terminal" role="dialog" aria-modal="true" aria-labelledby="secure-terminal-title">
        <div className="terminal__bar">
          <span className="terminal__dots" aria-hidden="true"><i /><i /><i /></span>
          <div className="terminal__title">
            <Terminal size={14} />
            <span id="secure-terminal-title">Nexus Secure Terminal</span>
            <em>{agent.name} · {agent.role}</em>
          </div>
          <button type="button" className="icon-btn terminal__close" onClick={onClose} disabled={Boolean(busy)} aria-label="Close secure terminal">
            <X size={16} />
          </button>
        </div>

        <div className="terminal__screen">
          <div className="terminal__line terminal__line--muted">nexus@office:~$ secure-channel --agent {approval.agentId}</div>
          <div className="terminal__line">
            <span className="terminal__prompt">&gt;</span> {approval.title}
          </div>
          <div className="terminal__line terminal__line--body">{approval.prompt}</div>
          {approval.why && <div className="terminal__line terminal__line--muted">reason: {approval.why}</div>}
          <div className="terminal__line terminal__line--muted">
            channel: encrypted local IPC · source: {approval.source === 'cli-prompt' ? 'CLI prompt detected' : 'agent request'} · nothing is written to chat or disk
          </div>
        </div>

        <div className="terminal__form">
          <div className="terminal__head-row">
            <span className={`terminal__kind terminal__kind--${approval.kind}`}>
              {needsSecret ? <KeyRound size={13} /> : <Lock size={13} />}
              {KIND_LABEL[approval.kind]}
            </span>
            {needsSecret && (
              <button type="button" className="terminal__reveal" onClick={() => setReveal((v) => !v)} title={reveal ? 'Hide secret' : 'Show secret'}>
                {reveal ? <EyeOff size={13} /> : <Eye size={13} />}
                {reveal ? 'Hide' : 'Show'}
              </button>
            )}
          </div>

          {(needsSecret || wantsText) && (
            <label className="terminal__field">
              <span>{needsSecret ? `Secret for ${agent.firstName} (masked)` : 'Input for the agent'}</span>
              <div className="terminal__input-wrap">
                <span className="terminal__caret" aria-hidden="true">$</span>
                <input
                  ref={inputRef}
                  type={needsSecret && !reveal ? 'password' : 'text'}
                  value={secret}
                  onChange={(e) => {
                    setSecret(e.target.value);
                    if (error) setError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void submit('approve');
                    }
                  }}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={needsSecret ? 'Type the password / secret (never stored)…' : 'Type the answer for the agent…'}
                  aria-label={needsSecret ? 'Password or secret' : 'Input for the agent'}
                />
              </div>
            </label>
          )}

          {approval.kind === 'approval' && (
            <p className="terminal__hint">
              Approving continues {agent.firstName}’s task with the permission granted. Denying stops that action and asks for a safe alternative.
            </p>
          )}
          {(needsSecret || wantsText) && (
            <p className="terminal__hint">
              <ShieldCheck size={12} /> Delivered once to {agent.firstName}’s continuation run as <code>NEXUS_APPROVAL_SECRET</code> — never stored in chat, project files or logs.
            </p>
          )}

          {error && (
            <div className="terminal__error" role="alert">
              <TriangleAlert size={13} />
              <span>{error}</span>
            </div>
          )}

          <div className="terminal__actions">
            <button type="button" className="btn btn--ghost terminal__deny" onClick={() => void submit('deny')} disabled={Boolean(busy)}>
              {busy === 'deny' ? <LoaderCircle size={14} className="spin" /> : <Ban size={14} />}
              Deny
            </button>
            <button type="button" className="btn btn--primary terminal__approve" onClick={() => void submit('approve')} disabled={Boolean(busy) || (needsSecret && !secret.trim())}>
              {busy === 'approve' ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
              {needsSecret ? 'Send securely & continue' : wantsText ? 'Send & continue' : 'Approve & continue'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
