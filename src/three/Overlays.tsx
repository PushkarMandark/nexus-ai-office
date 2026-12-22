import { useEffect, useState, type RefObject } from 'react';
import { Html } from '@react-three/drei';
import { Lock, Terminal } from 'lucide-react';
import type { AgentDef, ApprovalRequest, Thought } from '../types';
import { ThoughtIcon } from '../components/ThoughtIcon';
import { CHAR_LOCAL } from './layout';

type PortalRef = RefObject<HTMLElement | null>;

type DeskLabelProps = {
  agent: AgentDef;
  active: boolean;
  dimmed: boolean;
  working: boolean;
  fired?: boolean;
  away?: boolean;
  approval?: boolean;
  statusLine: string;
  portal: PortalRef;
  onClick: () => void;
};

export function DeskLabel({ agent, active, dimmed, working, fired = false, away = false, approval = false, statusLine, portal, onClick }: DeskLabelProps) {
  return (
    <Html position={[0, 1.03, 1.4]} portal={portal as RefObject<HTMLElement>} zIndexRange={[8, 2]} style={{ pointerEvents: 'none' }}>
      <div
        className={`desk-label${active ? ' is-active' : ''}${working ? ' is-working' : ''}${fired ? ' is-fired' : ''}${away ? ' is-away' : ''}${approval ? ' is-approval' : ''}${dimmed ? ' is-dimmed' : ''}`}
        style={{ ['--accent' as string]: agent.color }}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        role="button"
        tabIndex={-1}
        title={`${agent.name} — ${agent.role}\nClick to open chat`}
      >
        <span className="desk-label__bar" />
        <div className="desk-label__head">
          <span className="desk-label__dot" />
          <span className="desk-label__name">{agent.name}</span>
          {working ? (
            <span className="desk-label__eq" aria-label="working">
              <i />
              <i />
              <i />
            </span>
          ) : (
            <span className="desk-label__online" />
          )}
        </div>
        <div className="desk-label__role">{agent.shortRole}</div>
        <div className="desk-label__status">{statusLine}</div>
      </div>
    </Html>
  );
}

const CLOUD_TTL = 15000;

type ThoughtCloudProps = {
  agent: AgentDef;
  working: boolean;
  runThought: Thought | null;
  lastThought: Thought | null;
  portal: PortalRef;
  onClick: () => void;
};

/**
 * Thought cloud rendered above the character's head.
 * Its text comes from cheap CLI event mapping on the server — never an extra model call.
 */
export function ThoughtCloud({ agent, working, runThought, lastThought, portal, onClick }: ThoughtCloudProps) {
  const thought = working ? runThought : lastThought;
  const ts = thought?.ts ?? 0;
  const [, setTick] = useState(0);

  useEffect(() => {
    if (working || !lastThought) return;
    const remaining = CLOUD_TTL - (Date.now() - (lastThought.ts || 0));
    if (remaining <= 0) return;
    const timer = setTimeout(() => setTick((n) => n + 1), remaining + 80);
    return () => clearTimeout(timer);
  }, [working, lastThought, lastThought?.ts, lastThought?.text]);

  if (!thought) return null;
  const visible = working || Date.now() - ts < CLOUD_TTL;
  if (!visible) return null;

  const kind = thought.kind || 'think';
  return (
    <Html position={[CHAR_LOCAL.x, 3.32, CHAR_LOCAL.z + 0.12]} portal={portal as RefObject<HTMLElement>} zIndexRange={[18, 11]} style={{ pointerEvents: 'none' }}>
      <div
        className={`thought-cloud thought-cloud--${kind}${working ? ' is-working' : ''}`}
        style={{ ['--accent' as string]: agent.color }}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        role="button"
        tabIndex={-1}
        title={`${agent.firstName} is ${working ? 'working' : 'finished'}`}
      >
        <div className="thought-cloud__inner">
          <span className="thought-cloud__bubble" key={`${thought.ts}-${thought.text}`}>
            <span className="thought-cloud__icon">
              <ThoughtIcon kind={kind} />
            </span>
            <span className="thought-cloud__text">{thought.text}</span>
            {working && (
              <span className="thought-cloud__dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </span>
          <span className="thought-cloud__tail" aria-hidden="true" />
          <span className="thought-cloud__tail thought-cloud__tail--sm" aria-hidden="true" />
        </div>
      </div>
    </Html>
  );
}

type ApprovalCloudProps = {
  agent: AgentDef;
  approval: ApprovalRequest;
  portal: PortalRef;
  onOpen: () => void;
  onSelect: () => void;
};

/**
 * Message bubble over an agent who is waiting for the founder's approval or a secret.
 * The primary button opens the masked secure terminal for this request.
 */
export function ApprovalCloud({ agent, approval, portal, onOpen, onSelect }: ApprovalCloudProps) {
  const needsSecret = approval.kind === 'password' || approval.kind === 'secret';
  return (
    <Html position={[CHAR_LOCAL.x, 3.3, CHAR_LOCAL.z + 0.12]} portal={portal as RefObject<HTMLElement>} zIndexRange={[26, 18]} style={{ pointerEvents: 'none' }}>
      <div
        className={`approval-cloud approval-cloud--${approval.kind}`}
        style={{ ['--accent' as string]: agent.color }}
        data-approval-id={approval.id}
        data-agent={agent.id}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <div className="approval-cloud__inner">
          <div className="approval-cloud__bubble">
            <span className="approval-cloud__icon">
              <Lock size={14} />
            </span>
            <div className="approval-cloud__text">
              <strong>{agent.firstName} needs {needsSecret ? 'a secret' : approval.kind === 'approval' ? 'your approval' : 'your input'}</strong>
              <span className="approval-cloud__title">{approval.title}</span>
              <span className="approval-cloud__prompt">{approval.prompt}</span>
              <button
                type="button"
                className="approval-cloud__btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen();
                }}
              >
                <Terminal size={12} /> Open terminal
              </button>
            </div>
          </div>
          <span className="approval-cloud__tail" aria-hidden="true" />
          <span className="approval-cloud__tail approval-cloud__tail--sm" aria-hidden="true" />
        </div>
      </div>
    </Html>
  );
}
