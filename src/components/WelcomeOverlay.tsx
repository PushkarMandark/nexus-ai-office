import { ArrowRight, Cpu, FolderTree, Sparkles, Zap } from 'lucide-react';
import { BrandMark } from './WindowBar';

export function WelcomeOverlay({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome__card">
        <div className="welcome__brand">
          <span className="welcome__logo">
            <BrandMark size={28} />
          </span>
          <span className="eyebrow">Nexus AI Office</span>
        </div>
        <h1>
          Ten AI specialists.
          <br />
          One beautiful office.
        </h1>
        <p className="welcome__lead">
          Create a project, pick a folder on your computer, and your whole team clocks in. Every specialist works in
          their own cubicle, uses your local AI CLIs, and thinks out loud in a cloud above their head.
        </p>
        <button type="button" className="btn btn--primary btn--lg welcome__cta" onClick={onCreate}>
          <Sparkles size={17} />
          Create your first project
          <ArrowRight size={16} />
        </button>
        <div className="welcome__features">
          <div className="welcome__feature">
            <span className="welcome__feature-icon">
              <FolderTree size={15} />
            </span>
            <div>
              <strong>Real project folders</strong>
              <small>Agents read, write and build in the folder you choose.</small>
            </div>
          </div>
          <div className="welcome__feature">
            <span className="welcome__feature-icon">
              <Cpu size={15} />
            </span>
            <div>
              <strong>Claude Code &amp; Codex CLIs</strong>
              <small>One CLI for the whole office, with a model and reasoning effort per agent.</small>
            </div>
          </div>
          <div className="welcome__feature">
            <span className="welcome__feature-icon">
              <Zap size={15} />
            </span>
            <div>
              <strong>Live thoughts, zero extra tokens</strong>
              <small>Typing, clouds and step updates are derived from CLI events.</small>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
