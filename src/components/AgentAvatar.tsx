import type { AgentDef } from '../types';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function AgentAvatar({
  agent,
  size = 44,
  active = false,
  className = '',
}: {
  agent: AgentDef;
  size?: number;
  active?: boolean;
  className?: string;
}) {
  const a = agent.appearance;
  return (
    <span
      className={`agent-avatar ${active ? 'is-active' : ''} ${className}`}
      style={{
        width: size,
        height: size,
        ['--accent' as string]: agent.color,
        ['--skin' as string]: a.skin,
        ['--hair' as string]: a.hair,
        ['--outfit' as string]: a.outfit,
        borderRadius: Math.round(size * 0.32),
        fontSize: Math.round(size * 0.34),
      }}
      title={`${agent.name} — ${agent.role}`}
    >
      <span className="agent-avatar__sheen" />
      <span className="agent-avatar__initials">{initials(agent.name)}</span>
      <span className="agent-avatar__dot" />
    </span>
  );
}
