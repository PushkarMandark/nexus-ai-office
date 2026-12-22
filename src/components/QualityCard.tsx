/** Where a finished result stands in its check: measured, looked at by a colleague, corrected, passed. */
import { useState } from 'react';
import { BadgeCheck, LoaderCircle, TriangleAlert } from 'lucide-react';
import type { QualityGate } from '../types';

type QualityCardProps = { gate: QualityGate; firstName: string; onAccept: () => Promise<void> };

export function QualityCard({ gate, firstName, onAccept }: QualityCardProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = gate.status === 'active';
  const title =
    gate.phase === 'measuring'
      ? 'Nexus is measuring the result'
      : gate.phase === 'reviewing'
        ? `${gate.reviewer?.firstName || 'A colleague'} is taking a second look`
        : gate.phase === 'fixing'
          ? `${firstName} is correcting ${gate.issues.length} point${gate.issues.length === 1 ? '' : 's'}`
          : gate.status === 'passed'
            ? `Checked and passed${gate.round ? ` after ${gate.round} correction${gate.round === 1 ? '' : 's'}` : ''}`
            : 'Checked, with open points';
  const measured = gate.measured.filter((m) => !m.note);
  const missed = gate.measured.filter((m) => m.note);
  return (
    <section className={`quality-card is-${gate.status}`} aria-live="polite">
      <div className="quality-card__head">
        {active ? <LoaderCircle size={14} className="spin" /> : gate.status === 'passed' ? <BadgeCheck size={14} /> : <TriangleAlert size={14} />}
        <strong>{title}</strong>
        {active && (
          <button
            type="button"
            disabled={busy}
            title="Stop checking and take the result as it is"
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await onAccept();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'That did not work. Try again.');
              }
              setBusy(false);
            }}
          >
            Accept as it is
          </button>
        )}
      </div>
      <p>
        {gate.note ? `${gate.note} ` : ''}
        {active && gate.round > 0 ? `Correction ${gate.round} of ${gate.maxRounds}. ` : ''}
        {measured.length ? `${measured.length} file${measured.length === 1 ? '' : 's'} measured. ` : ''}
        {missed.length ? `Not measured: ${missed.map((m) => `${m.file.split('/').pop()} (${m.note})`).join(', ')} ` : ''}
        {gate.scores.length ? `Second look: ${gate.scores.map((s) => `${s}/10`).join(' → ')}.` : ''}
      </p>
      {gate.issues.length > 0 && (
        <details open={gate.status === 'open'}>
          <summary>
            {gate.issues.length} point{gate.issues.length === 1 ? '' : 's'}
          </summary>
          <ul>
            {gate.issues.map((i, n) => (
              <li key={n}>
                {i.where && <b>{i.where.split('/').pop()}: </b>}
                {i.what}
              </li>
            ))}
          </ul>
        </details>
      )}
      {error && <p className="fs-issue__error">{error}</p>}
    </section>
  );
}
