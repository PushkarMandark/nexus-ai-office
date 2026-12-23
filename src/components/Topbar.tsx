import { useRef, useState } from 'react';
import { Activity, Check, Clapperboard, Copy, FolderOpen, House, KeyRound, MoonStar, Network, Orbit, PanelLeftOpen, Pause, Play, Tags, Target, TrendingUp } from 'lucide-react';
import type { Goal, Project } from '../types';

type TopbarProps = {
  project: Project | null;
  loading: boolean;
  workingCount: number;
  queuedCount: number;
  maxConcurrency: number;
  frameCount: number;
  sidebarOpen: boolean;
  autoRotate: boolean;
  showOverlays: boolean;
  lightsOff: boolean;
  still: boolean;
  onOpenSidebar: () => void;
  onOverview: () => void;
  onToggleAutoRotate: () => void;
  onToggleOverlays: () => void;
  onToggleLights: () => void;
  onToggleStill: () => void;
  approvalCount: number;
  onOpenApproval: () => void;
  onOpenWork: () => void;
  onOpenFolder: () => void;
  onCopyPath: () => Promise<void> | void;
  onTeamTask: () => void;
  onOpenFrames: () => void;
  goal: Goal | null;
  onOpenGoal: () => void;
  waitingCount: number;
  onOpenPerformance: () => void;
};

export function Topbar({
  project,
  loading,
  workingCount,
  queuedCount,
  maxConcurrency,
  frameCount,
  sidebarOpen,
  autoRotate,
  showOverlays,
  lightsOff,
  still,
  onOpenSidebar,
  onOverview,
  onToggleAutoRotate,
  onToggleOverlays,
  onToggleLights,
  onToggleStill,
  approvalCount,
  onOpenApproval,
  onOpenWork,
  onOpenFolder,
  onCopyPath,
  onTeamTask,
  onOpenFrames,
  goal,
  onOpenGoal,
  waitingCount,
  onOpenPerformance,
}: TopbarProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  const handleCopy = async () => {
    if (!project) return;
    try {
      await onCopyPath();
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* handled upstream */
    }
  };

  return (
    <div className="topbar">
      <div className="topbar__left">
        {!sidebarOpen && (
          <button type="button" className="glass-square" onClick={onOpenSidebar} title="Show projects" aria-label="Show projects">
            <PanelLeftOpen size={17} />
          </button>
        )}
        <div className="project-pill">
          <span className="project-pill__icon">
            <FolderOpen size={16} />
          </span>
          <div className="project-pill__text">
            <div className="project-pill__row">
              <span className="project-pill__name">{project ? project.name : 'Nexus studio floor'}</span>
              {project && workingCount > 0 && (
                <span className="project-pill__live">
                  <i />
                  {workingCount} working
                </span>
              )}
            </div>
            {project ? (
              <button type="button" className="project-pill__path" onClick={handleCopy} title="Copy folder path">
                <span>{project.folder}</span>
                {copied ? <Check size={11.5} /> : <Copy size={11.5} />}
              </button>
            ) : (
              <span className="project-pill__path project-pill__path--static">Create a project to brief your team</span>
            )}
          </div>
          {project && (
            <button type="button" className="project-pill__open" onClick={onOpenFolder} title="Open project folder" aria-label="Open project folder">
              <FolderOpen size={15} />
            </button>
          )}
        </div>
        {loading && (
          <div className="loading-chip">
            <span className="spinner spinner--sm" /> Loading floor…
          </div>
        )}
      </div>

      {project && (
        <div className="topbar__right">
          <div className="view-pill" role="group" aria-label="Office view controls">
            <button type="button" className="view-btn" onClick={onOverview} title="Reset camera to overview">
              <House size={14} />
              <span>Overview</span>
            </button>
            <button
              type="button"
              className={`view-btn${autoRotate && !still ? ' is-on' : ''}`}
              onClick={onToggleAutoRotate}
              disabled={still}
              title={still ? 'Enable animations to orbit the office' : autoRotate ? 'Stop auto-orbit' : 'Slowly orbit the office'}
              aria-pressed={autoRotate && !still}
            >
              <Orbit size={14} />
              <span>Orbit</span>
            </button>
            <button
              type="button"
              className={`view-btn${showOverlays ? ' is-on' : ''}`}
              onClick={onToggleOverlays}
              title={showOverlays ? 'Hide desk boxes & thought clouds' : 'Show desk boxes & thought clouds'}
              aria-pressed={showOverlays}
            >
              <Tags size={14} />
              <span>Labels</span>
            </button>
            <button
              type="button"
              className={`view-btn view-btn--night${lightsOff ? ' is-on' : ''}`}
              onClick={onToggleLights}
              title={lightsOff ? 'Turn the office lights back on' : 'Lights off — the office goes dark and only the monitors glow'}
              aria-pressed={lightsOff}
            >
              <MoonStar size={14} />
              <span>Lights off</span>
            </button>
            <button
              type="button"
              className={`view-btn view-btn--still${still ? ' is-on' : ''}`}
              onClick={onToggleStill}
              title={still ? 'Let the team move around the office again' : 'Everyone stays in their seat and the office stops moving, which uses less memory and power'}
            >
              {still ? <Play size={14} /> : <Pause size={14} />}
              <span>{still ? 'Enable animations' : 'Disable animations'}</span>
            </button>
          </div>
          {approvalCount > 0 && (
            <button
              type="button"
              className="tool-btn tool-btn--approval"
              onClick={onOpenApproval}
              title="An agent is waiting for your approval or a secret in the secure terminal"
            >
              <KeyRound size={14} />
              <span>{approvalCount} approval{approvalCount === 1 ? '' : 's'}</span>
            </button>
          )}
          <button
            type="button"
            className={`tool-btn tool-btn--team${goal?.status === 'paused' ? ' is-waiting' : ''}`}
            onClick={onOpenGoal}
            title="Give the whole team a goal; they work until it is reached"
          >
            <Target size={14} />
            <span>Goal</span>
            {goal?.status === 'active' && <em>{goal.criteria.length ? `${goal.criteria.filter((c) => c.met).length}/${goal.criteria.length}` : '…'}</em>}
            {goal?.status === 'paused' && <em>needs you</em>}
          </button>
          <button
            type="button"
            className="tool-btn tool-btn--team"
            onClick={onTeamTask}
            title="Start a team task — your lead agent relays work to the right teammates automatically"
          >
            <Network size={14} />
            <span>Team task</span>
          </button>
          <button
            type="button"
            className={`tool-btn tool-btn--work${workingCount > 0 ? ' is-live' : ''}`}
            onClick={onOpenWork}
            title="Live work: see what every agent is running, their latest step and queued tasks"
          >
            <Activity size={14} />
            <span>Work</span>
            {workingCount > 0 ? <em>{workingCount}</em> : queuedCount > 0 ? <em>{queuedCount}</em> : null}
          </button>
          <button
            type="button"
            className="tool-btn"
            onClick={onOpenFrames}
            title="Frame Studio: watch videos, step through frames and turn 3D models made by your agents"
          >
            <Clapperboard size={14} />
            <span>Frames</span>
            {frameCount > 0 && <em>{frameCount}</em>}
          </button>
          <button type="button" className="tool-btn" onClick={onOpenPerformance} title="Ratings, monthly appraisal and bonus pool">
            <TrendingUp size={14} />
            <span>Performance</span>
            {waitingCount > 0 && <em title="Reports waiting for your feedback">{waitingCount}</em>}
          </button>
          <div className="capacity-chip" title={`Up to ${maxConcurrency} agents can work at once`}>
            <span className="capacity-chip__dot" />
            {workingCount}/{maxConcurrency}
          </div>
        </div>
      )}
    </div>
  );
}
