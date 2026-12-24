import { Folder, PanelLeftClose, Plus, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react';
import { AGENTS } from '../agents';
import { formatRelative } from '../api';
import type { AppConfig, ProjectSummary, ProviderStatus } from '../types';

function projectGradient(seed: string): string {
  const palettes = [
    ['#ffb066', '#ff7a59'],
    ['#5eead4', '#0ea5a5'],
    ['#a5b4fc', '#7c6cf6'],
    ['#f9a8d4', '#ec4899'],
    ['#fde68a', '#f59e0b'],
    ['#86efac', '#22a06b'],
    ['#93c5fd', '#4f7cf7'],
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const [a, b] = palettes[hash % palettes.length];
  return `linear-gradient(140deg, ${a}, ${b})`;
}

function projectLetter(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9]/g, '');
  return (clean[0] || name.trim()[0] || 'N').toUpperCase();
}

function shortFolder(folder: string): string {
  const parts = folder.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || folder;
}

type SidebarProps = {
  projects: ProjectSummary[];
  activeId: string | null;
  activeWorkingCount: number;
  config: AppConfig | null;
  providers: ProviderStatus[];
  providersLoading: boolean;
  /** Opens the tool's own sign-in. Only in the Mac app, where a terminal may not know the included tools. */
  onSignIn?: (providerId: string) => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRequestDelete: (project: ProjectSummary) => void;
  onRefreshProviders: () => void;
  onCollapse: () => void;
  canAddEmployee: boolean;
  activeTeamCount: number;
  onAddEmployee: () => void;
  modelCount: number;
  catalogUpdatedAt: string;
};

export function Sidebar({
  projects,
  activeId,
  activeWorkingCount,
  config,
  providers,
  providersLoading,
  onSignIn,
  onSelect,
  onNew,
  onRequestDelete,
  onRefreshProviders,
  onCollapse,
  canAddEmployee,
  activeTeamCount,
  onAddEmployee,
  modelCount,
  catalogUpdatedAt,
}: SidebarProps) {
  return (
    <aside className="sidebar" aria-label="Projects">
      <div className="sidebar__top">
        <div>
          <div className="eyebrow">Your studio</div>
          <h2 className="sidebar__title">Projects</h2>
        </div>
        <button type="button" className="icon-btn icon-btn--ghost" onClick={onCollapse} title="Collapse sidebar" aria-label="Collapse sidebar">
          <PanelLeftClose size={17} />
        </button>
      </div>

      <button type="button" className="new-project-btn" onClick={onNew}>
        <span className="new-project-btn__plus">
          <Plus size={18} strokeWidth={2.4} />
        </span>
        <span className="new-project-btn__text">
          <strong>New project</strong>
          <small>Start a new workspace</small>
        </span>
        <kbd>Ctrl N</kbd>
      </button>

      <div className="sidebar__section-head">
        <span>All projects</span>
        <span className="count-pill">{projects.length}</span>
      </div>

      <div className="project-list">
        {projects.length === 0 && (
          <div className="project-list__empty">
            <span className="project-list__empty-icon">
              <Plus size={16} />
            </span>
            <p>No projects yet.</p>
            <small>Create one and ten specialists will be waiting at their desks.</small>
          </div>
        )}
        {projects.map((p) => {
          const active = p.id === activeId;
          const working = active ? activeWorkingCount : p.workingCount || 0;
          return (
            <div
              key={p.id}
              role="button"
              tabIndex={0}
              className={`project-card${active ? ' is-active' : ''}`}
              onClick={() => onSelect(p.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(p.id);
                }
              }}
              title={`${p.name}\n${p.folder}`}
            >
              <span className="project-card__tile" style={{ background: projectGradient(p.id + p.name) }}>
                {projectLetter(p.name)}
              </span>
              <span className="project-card__body">
                <span className="project-card__name-row">
                  <span className="project-card__name">{p.name}</span>
                  {working > 0 && (
                    <span className="project-card__live" title={`${working} agent${working > 1 ? 's' : ''} working`}>
                      <i />
                      {working}
                    </span>
                  )}
                </span>
                <span className="project-card__path">
                  <Folder size={11} />
                  {shortFolder(p.folder)}
                </span>
                <span className="project-card__meta">
                  {active && working > 0 ? `${working} working now` : `Edited ${formatRelative(p.updatedAt)}`}
                </span>
              </span>
              <button
                type="button"
                className="project-card__delete"
                title="Remove project from Nexus (files are kept)"
                aria-label={`Remove ${p.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete(p);
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="add-employee-btn"
        onClick={onAddEmployee}
        disabled={!canAddEmployee}
        title={canAddEmployee ? 'Design a new AI specialist and add their cubicle to this floor' : 'Select a project first'}
      >
        <span className="add-employee-btn__icon">
          <UserPlus size={16} />
        </span>
        <span className="add-employee-btn__text">
          <strong>Add employee</strong>
          <small>{canAddEmployee ? `Design a new specialist · ${activeTeamCount} on this floor` : 'Select a project to hire'}</small>
        </span>
      </button>

      <div className="sidebar__bottom">
        <div className="team-card">
          <div className="team-card__head">
            <span className="team-card__icon">
              <Users size={14} />
            </span>
            <div>
              <strong>Built-in team of ten</strong>
              <small>Every floor opens with the core crew — hire custom specialists anytime.</small>
            </div>
          </div>
          <div className="team-card__dots">
            {AGENTS.map((a) => (
              <span
                key={a.id}
                className="team-dot"
                style={{ background: a.color }}
                title={`${a.name} — ${a.role}`}
              />
            ))}
          </div>
        </div>

        <div className="cli-card">
          <div className="cli-card__head">
            <span>CLI connections</span>
            <span
              className="cli-card__count"
              title={`Auto-discovered from installed CLIs${catalogUpdatedAt ? ` · updated ${formatRelative(catalogUpdatedAt)}` : ''}`}
            >
              {modelCount} models
            </span>
            <button
              type="button"
              className="icon-btn icon-btn--tiny"
              onClick={onRefreshProviders}
              title="Refresh installed CLIs and the model catalog"
              aria-label="Refresh CLIs and model catalog"
              disabled={providersLoading}
            >
              <RefreshCw size={12.5} className={providersLoading ? 'spin' : ''} />
            </button>
          </div>
          {providers.length === 0 && <div className="cli-row cli-row--muted">Checking local CLIs…</div>}
          {providers.map((p) => {
            const state = p.ready ? 'ready' : p.installed ? 'warn' : 'off';
            const version = p.version ? p.version.replace(/^(?:codex-cli|opencode)\s+v?/i, '') : '';
            return (
              <div key={p.id} className={`cli-row cli-row--${state}`} title={`${p.name} ${version ? `v${version}` : ''} — ${p.note}`}>
                <span className={`cli-dot cli-dot--${state}`} />
                <div className="cli-row__text">
                  <strong>{p.name}</strong>
                  <small>
                    {p.vendor}
                    {version ? ` · v${version}` : ''}
                  </small>
                </div>
                {onSignIn && p.installed && !p.authenticated ? (
                  <button type="button" className="cli-signin" onClick={() => onSignIn(p.id)} title={`Sign in to ${p.name} in a Terminal window`}>
                    Sign in
                  </button>
                ) : (
                  <span className={`cli-badge cli-badge--${state}`}>{p.note}</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="sidebar__foot">
          <span>Local-first</span>
          <span className="sidebar__foot-dot">·</span>
          <span>v{config?.version || '1.0.0'}</span>
        </div>
      </div>
    </aside>
  );
}
