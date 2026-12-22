import { useCallback, useEffect, useRef, useState } from 'react';
import { Info, LoaderCircle, MonitorSmartphone, MousePointerClick, RefreshCw, ScanEye, Send, X } from 'lucide-react';
import { api } from '../api';
import type { AgentDef, Project } from '../types';

type VisualReviewModalProps = {
  open: boolean;
  project: Project;
  agent: AgentDef;
  contextText?: string;
  onClose: () => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'error') => void;
};

export function VisualReviewModal({ open, project, agent, contextText = '', onClose, onNotify }: VisualReviewModalProps) {
  const [targets, setTargets] = useState<Array<{ url: string; running: boolean }>>([]);
  const [url, setUrl] = useState('http://localhost:5173');
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const storageKey = `nexus-review-url-${project.id}`;

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    try {
      const res = await api.reviewTargets(project.id);
      setTargets(res.targets);
      const saved = window.localStorage.getItem(storageKey);
      // Last time's address may be another project's app by now: use it only while it is a live suggestion.
      const live = res.targets.filter((t) => t.running).map((t) => t.url);
      const savedIsLive = live.some((t) => saved?.startsWith(t));
      setUrl((prev) => (savedIsLive ? saved : live[0] || saved || res.targets[0]?.url || prev) || 'http://localhost:5173');
    } catch {
      setTargets([]);
    } finally {
      setLoadingTargets(false);
    }
  }, [project.id, storageKey]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setBusy(false);
    void loadTargets();
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [open, loadTargets]);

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

  const openReview = async () => {
    if (busy) return;
    const clean = url.trim();
    if (!/^https?:\/\/[^\s]+$/i.test(clean)) {
      setError('Enter your app’s local URL, for example http://localhost:5173 or http://localhost:3000.');
      inputRef.current?.focus();
      return;
    }
    if (!window.nexus?.openReview) {
      setError('Visual UI review needs the Nexus desktop app (Electron) — it is not available in the browser preview.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api.reviewCheck(project.id, clean);
      const res = await window.nexus.openReview({
        projectId: project.id,
        agentId: agent.id,
        agentName: agent.name,
        url: clean,
        context: contextText.trim(),
      });
      if (!res?.ok) {
        setError(res?.error || 'Could not open the review window.');
        setBusy(false);
        return;
      }
      window.localStorage.setItem(storageKey, clean);
      onNotify(`Review window opened for ${clean} — mark the UI issue and send it to ${agent.firstName}.`, 'info');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open the review window.');
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal modal--review" role="dialog" aria-modal="true" aria-labelledby="visual-review-title">
        <div className="modal__glow" />
        <div className="modal__head">
          <div>
            <div className="eyebrow eyebrow--amber">
              <ScanEye size={12} /> Visual UI review · {agent.firstName}
            </div>
            <h2 id="visual-review-title">Show {agent.firstName} exactly what’s wrong</h2>
            <p>
              Open your running app in a dedicated review window. Mark the problem area with a box (or click an element),
              describe what should change, and {agent.firstName} gets the annotated screenshot, selector and element HTML
              instantly — then fixes it in the code.
            </p>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="review-context">
          {contextText.trim() && (
            <div className="review-context__note">
              <strong>Your note will be attached:</strong>
              <span>{contextText.trim().slice(0, 260)}{contextText.trim().length > 260 ? '…' : ''}</span>
            </div>
          )}

          <label className="field">
            <span className="field__label">
              Local app URL <em>*</em>
              <small>
                <button type="button" className="link-btn" onClick={() => void loadTargets()} disabled={loadingTargets}>
                  <RefreshCw size={11} className={loadingTargets ? 'spin' : ''} /> Rescan project
                </button>
              </small>
            </span>
            <div className="field__control">
              <MonitorSmartphone size={15} className="field__icon" />
              <input
                ref={inputRef}
                type="text"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (error) setError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void openReview();
                  }
                }}
                placeholder="http://localhost:5173"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                style={{ paddingLeft: 34, fontFamily: 'var(--font-mono)', fontSize: 11.5 }}
              />
            </div>
          </label>
          {targets.length > 0 && (
            <div className="review-targets">
              <span>Apps of this project:</span>
              <div>
                {targets.map((t) => (
                  <button
                    key={t.url}
                    type="button"
                    className={`review-target${url.trim() === t.url ? ' is-active' : ''}`}
                    onClick={() => {
                      setUrl(t.url);
                      setError('');
                    }}
                    disabled={busy}
                  >
                    {t.url}
                    {t.running ? ' · running' : ' · not running'}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="review-steps">
          <div className="review-step">
            <span>
              <MonitorSmartphone size={15} />
            </span>
            <div>
              <strong>1 · Open the review window</strong>
              <small>Your local app loads with a Nexus marking overlay — the agent’s dev server must be running.</small>
            </div>
          </div>
          <div className="review-step">
            <span>
              <MousePointerClick size={15} />
            </span>
            <div>
              <strong>2 · Mark the exact issue</strong>
              <small>Drag a box around the broken part, or click an element to select it automatically.</small>
            </div>
          </div>
          <div className="review-step">
            <span>
              <Send size={15} />
            </span>
            <div>
              <strong>3 · Describe &amp; send</strong>
              <small>An annotated screenshot, CSS selector and element HTML are delivered to {agent.firstName} and a fix run starts.</small>
            </div>
          </div>
        </div>

        {error && (
          <div className="form-error" role="alert">
            <Info size={15} />
            <span>{error}</span>
          </div>
        )}

        <div className="modal__actions">
          <span className="modal__note">
            If your app isn’t running yet, ask {agent.firstName} to start it or run <code>npm run dev</code> in the project folder.
          </span>
          <div className="modal__buttons">
            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary" onClick={() => void openReview()} disabled={busy}>
              {busy ? <LoaderCircle size={15} className="spin" /> : <MonitorSmartphone size={15} />}
              Open review window
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
