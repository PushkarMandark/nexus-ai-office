/** Hires a whole game team in one go: one specialist per craft, plus the engine the founder wants. */
import { useEffect, useMemo, useState } from 'react';
import { Gamepad2, LoaderCircle, Users, X } from 'lucide-react';
import { MAX_TEAM, buildCustomAppearance } from '../../shared/employees.js';
import { GAME_TEAM_OPTIONAL, GAME_TEMPLATES } from '../../shared/game-studio.js';
import type { AgentDef } from '../types';

type GameTeamModalProps = {
  open: boolean;
  projectName: string;
  team: AgentDef[];
  onClose: () => void;
  onHire: (templateIds: string[]) => Promise<void>;
};

export function GameTeamModal({ open, projectName, team, onClose, onHire }: GameTeamModalProps) {
  const here = useMemo(() => new Set(team.map((a) => a.jdTemplateId)), [team]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const free = MAX_TEAM - team.length;
  useEffect(() => {
    if (!open) return;
    setError('');
    setBusy(false);
    const wanted = GAME_TEMPLATES.filter((t) => !here.has(t.id) && !GAME_TEAM_OPTIONAL.has(t.id)).map((t) => t.id);
    setPicked(new Set(wanted.slice(0, Math.max(0, free))));
    // Only when the window opens: hiring changes the team while it is still showing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const over = picked.size - free;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal game-team" role="dialog" aria-modal="true" aria-labelledby="game-team-title">
        <div className="fs-head">
          <div className="fs-head__title">
            <span className="fs-head__icon">
              <Gamepad2 size={18} />
            </span>
            <div>
              <div className="eyebrow eyebrow--amber">Game team</div>
              <h2 id="game-team-title">
                Hire a game studio <span>· {projectName}</span>
              </h2>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <p className="game-team__intro">One specialist per craft, each with their own pipeline and tools. Pick Unity or Unreal if you already know your engine.</p>
        <div className="game-team__grid">
          {GAME_TEMPLATES.map((t) => {
            const hired = here.has(t.id);
            const look = buildCustomAppearance(t.suggestedAvatar, t.suggestedDress);
            return (
              <label key={t.id} className={`game-team__card${picked.has(t.id) ? ' is-on' : ''}${hired ? ' is-hired' : ''}`} style={{ ['--accent' as string]: look.accent }}>
                <input type="checkbox" checked={hired || picked.has(t.id)} disabled={hired || busy} onChange={() => toggle(t.id)} />
                <span>
                  <strong>{t.role}</strong>
                  <small>{hired ? 'Already on the team' : t.person}</small>
                  <em>{t.summary}</em>
                </span>
              </label>
            );
          })}
        </div>
        <div className="game-team__foot">
          <span className={over > 0 || error ? 'is-error' : ''}>
            {error || (over > 0 ? `Only ${free} desks are free. Untick ${over} more.` : `${picked.size} chosen · ${free} free desks`)}
          </span>
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || !picked.size || over > 0}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await onHire([...picked]);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'The team could not be hired.');
                setBusy(false);
              }
            }}
          >
            {busy ? <LoaderCircle size={14} className="spin" /> : <Users size={14} />} Hire {picked.size || ''}
          </button>
        </div>
      </div>
    </div>
  );
}
