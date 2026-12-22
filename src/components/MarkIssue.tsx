/** The card in Frame Studio that sends a marked fault in a model, world or video to the agent who can repair it. */
import { useEffect, useMemo, useState } from 'react';
import { LoaderCircle, Send, X } from 'lucide-react';
import { ISSUE_TYPES, agentsForIssue } from '../../shared/game-studio.js';
import type { AgentDef, IssueMark } from '../types';

type MarkIssueProps = {
  kind: 'model' | 'film' | 'sound';
  /** The kind of issue this item has most often. */
  start?: string;
  marks: IssueMark[];
  team: AgentDef[];
  busyIds: string[];
  onRemove: (index: number) => void;
  onCancel: () => void;
  onSend: (issue: { type: string; agentId: string; description: string }) => Promise<void>;
};

const placeName = (m: IssueMark) =>
  [m.part || (m.spot ? 'Picture' : 'Place'), m.bone, m.clip, m.time != null && `${m.time.toFixed(2)} s`, m.time == null && m.frame != null && `frame ${m.frame}`].filter(Boolean).join(' · ');

export function MarkIssue({ kind, start, marks, team, busyIds, onRemove, onCancel, onSend }: MarkIssueProps) {
  const types = ISSUE_TYPES.filter((t) => t.on === kind);
  const [type, setType] = useState(start || types[0].id);
  const [picked, setPicked] = useState('');
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const choices = useMemo(() => agentsForIssue(type, team), [type, team]);
  const agentId = picked && team.some((a) => a.id === picked) ? picked : choices[0]?.agent.id || '';
  const agent = team.find((a) => a.id === agentId);
  useEffect(() => setPicked(''), [type]);

  const send = async () => {
    setSending(true);
    setError('');
    try {
      await onSend({ type, agentId, description: description.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The issue could not be sent.');
      setSending(false);
    }
  };

  return (
    <form
      className="fs-issue"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="fs-issue__head">
        <strong>Mark an issue</strong>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Stop marking">
          <X size={14} />
        </button>
      </div>
      <div className="fs-issue__types" role="group" aria-label="Kind of issue">
        {types.map((t) => (
          <button key={t.id} type="button" title={t.hint} className={t.id === type ? 'is-on' : ''} aria-pressed={t.id === type} onClick={() => setType(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {marks.length ? (
        <ol className="fs-issue__marks">
          {marks.map((m, i) => (
            <li key={i}>
              <b>{i + 1}</b>
              <span title={placeName(m)}>{placeName(m)}</span>
              <button type="button" onClick={() => onRemove(i)} aria-label={`Remove mark ${i + 1}`}>
                <X size={11} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="fs-issue__hint">{kind === 'model' ? 'Click the broken place on the model.' : kind === 'sound' ? 'Stop at the second that sounds wrong and click the picture.' : 'Stop at the moment and click the place.'} Without a mark, the whole thing is meant.</p>
      )}
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        maxLength={4000}
        rows={3}
        placeholder={kind === 'model' ? 'e.g. The elbow collapses when the arm bends' : kind === 'sound' ? 'e.g. The drums are too loud' : 'e.g. The title is cut off'}
        aria-label="What is wrong"
      />
      <label>
        Who fixes it
        <select value={agentId} onChange={(e) => setPicked(e.target.value)}>
          {choices.map(({ agent: a, fits }) => (
            <option key={a.id} value={a.id}>
              {a.firstName}, {a.role}
              {fits ? '' : ' (other craft)'}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="fs-issue__error">{error}</p>}
      <button type="submit" className="btn btn--primary" disabled={sending || description.trim().length < 3 || !agentId}>
        {sending ? <LoaderCircle size={13} className="spin" /> : <Send size={13} />}
        {busyIds.includes(agentId) ? `Next in ${agent?.firstName}’s queue` : `Send to ${agent?.firstName || 'agent'}`}
      </button>
    </form>
  );
}
