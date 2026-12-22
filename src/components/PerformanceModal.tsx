import { useEffect, useState } from 'react';
import { Star, TrendingUp, X } from 'lucide-react';
import { formatRelative } from '../api';
import type { AgentDef, Performance, QualityLevel } from '../types';
import { AgentAvatar } from './AgentAvatar';

const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const monthLabel = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
};
const QUALITY_HINT: Record<QualityLevel, string> = {
  full: 'Nexus measures finished models, videos, sound, effects and screens. A colleague then looks at them, and faults go back to the maker by themselves, up to three times. Uses extra runs of your CLI.',
  measure: 'Nexus measures the finished files and sends faults back. No colleague looks at the result.',
  off: 'You get every result straight away, unchecked.',
};
const PIP_EVENTS = { started: 'PIP started', extended: 'PIP extended', passed: 'Passed PIP' } as const;

type PerformanceModalProps = {
  performance: Performance;
  agentMap: Record<string, AgentDef>;
  onClose: () => void;
  onOpenReport: (reviewId: string) => void;
  quality: QualityLevel;
  onQuality: (level: QualityLevel) => void;
};

export function PerformanceModal({ performance: p, agentMap, onClose, onOpenReport, quality, onQuality }: PerformanceModalProps) {
  const [month, setMonth] = useState(p.month);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const past = p.appraisals.find((a) => a.month === month);
  const rows = past ? past.rows : p.current;
  const bandLabel = Object.fromEntries(p.bands.map((b) => [b.id, b.label]));
  const unrated = past ? [] : Object.values(agentMap).filter((a) => !rows.some((r) => r.agentId === a.id));

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal modal--performance" role="dialog" aria-modal="true" aria-labelledby="performance-title">
        <div className="modal__head">
          <div>
            <div className="eyebrow"><TrendingUp size={12} /> Performance</div>
            <h2 id="performance-title">{monthLabel(month)}</h2>
            <p>
              {past
                ? `Settled. ${money(past.pool)} was shared by rating on a bell curve.`
                : `So far this month. The appraisal and the ${money(p.pool)} pool are settled when the month ends.`}
            </p>
          </div>
          <button type="button" className="icon-btn modal__close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <label className="perf-quality">
          <span>
            <strong>Check results before I get them</strong>
            {QUALITY_HINT[quality]}
          </span>
          <select value={quality} onChange={(e) => onQuality(e.target.value as QualityLevel)}>
            <option value="full">Measure and second look</option>
            <option value="measure">Measure only</option>
            <option value="off">Off</option>
          </select>
        </label>

        {p.waiting.length > 0 && (
          <section className="perf-waiting" aria-label="Waiting for feedback">
            <h3>Waiting for your feedback</h3>
            {p.waiting.map((r) => (
              <button key={r.id} type="button" disabled={r.status === 'rework'} onClick={() => onOpenReport(r.id)}>
                <strong>{r.name}</strong>
                <span>{r.task}</span>
                <small>{r.status === 'rework' ? 'Reworking…' : formatRelative(r.finishedAt)}</small>
              </button>
            ))}
          </section>
        )}

        {p.appraisals.length > 0 && (
          <div className="perf-months" role="group" aria-label="Month">
            {[p.month, ...p.appraisals.map((a) => a.month)].map((m) => (
              <button key={m} type="button" className={`report-answer${m === month ? ' is-yes' : ''}`} aria-pressed={m === month} onClick={() => setMonth(m)}>
                {m === p.month ? 'This month' : monthLabel(m)}
              </button>
            ))}
          </div>
        )}

        {rows.length === 0 ? (
          <p className="perf-empty">No ratings yet this month. When somebody finishes a task you’ll get their report here to rate.</p>
        ) : (
          <>
            <div className="perf-curve" aria-hidden="true">
              {p.bands.map((b) => (
                <div key={b.id} className={`perf-curve__band perf-band--${b.id}`}>
                  <div>{rows.filter((r) => r.band === b.id).map((r) => <i key={r.agentId} />)}</div>
                  <span>{b.label}</span>
                </div>
              ))}
            </div>
            <table className="perf-table">
              <thead>
                <tr><th>Employee</th><th>Tasks</th><th>Rating</th><th>Band</th><th>{past ? 'Bonus' : 'Bonus if settled today'}</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const event = past?.rows.find((x) => x.agentId === r.agentId)?.pipEvent;
                  const pip = event ? PIP_EVENTS[event] : !past && p.pips[r.agentId] ? 'On PIP' : null;
                  return (
                    <tr key={r.agentId}>
                      <td>
                        <span className="perf-who">
                          {agentMap[r.agentId] && <AgentAvatar agent={agentMap[r.agentId]} size={28} />}
                          {r.name}
                          {pip && <em className={`pip-chip${pip === 'Passed PIP' ? ' is-good' : ''}`}>{pip}</em>}
                        </span>
                      </td>
                      <td>{r.tasks}</td>
                      <td><Star size={12} /> {r.score.toFixed(2)}</td>
                      <td><span className={`perf-band perf-band--${r.band}`}>{bandLabel[r.band]}</span></td>
                      <td>{money(r.bonus)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
        {unrated.length > 0 && rows.length > 0 && (
          <p className="perf-empty">Not rated yet, so no share: {unrated.map((a) => (p.pips[a.id] ? `${a.firstName} (on PIP)` : a.firstName)).join(', ')}.</p>
        )}
        <p className="perf-note">A monthly average below {p.pipBelow} starts a performance improvement plan (PIP). {p.pipExit} or better ends it.</p>
      </div>
    </div>
  );
}
