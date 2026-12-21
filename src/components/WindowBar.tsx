import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';

export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="nbg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb066" />
          <stop offset="1" stopColor="#ff7a59" />
        </linearGradient>
      </defs>
      <path d="M32 7 54 19.5v25L32 57 10 44.5v-25L32 7Z" fill="none" stroke="url(#nbg)" strokeWidth="4.5" strokeLinejoin="round" />
      <path d="M32 32 54 19.5M32 32 10 19.5M32 32v25" fill="none" stroke="url(#nbg)" strokeWidth="4.5" strokeLinejoin="round" />
      <circle cx="32" cy="32" r="5" fill="#5eead4" />
    </svg>
  );
}

type WindowBarProps = {
  projectName?: string | null;
  subtitle?: string;
};

export function WindowBar({ projectName, subtitle }: WindowBarProps) {
  const nexus = window.nexus;
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!nexus) return;
    let mounted = true;
    nexus.isMaximized().then((v) => mounted && setMaximized(v)).catch(() => {});
    const off = nexus.onMaximizedChange((v) => setMaximized(v));
    return () => {
      mounted = false;
      off?.();
    };
  }, [nexus]);

  return (
    <header className="window-bar" onDoubleClick={() => nexus?.toggleMaximize()}>
      <div className="window-bar__left">
        <span className="window-bar__mark">
          <BrandMark size={20} />
        </span>
        <span className="window-bar__brand">Nexus</span>
        <span className="window-bar__tag">AI Office</span>
        {projectName && (
          <>
            <span className="window-bar__sep" />
            <span className="window-bar__project" title={projectName}>
              {projectName}
            </span>
            {subtitle && <span className="window-bar__subtitle">{subtitle}</span>}
          </>
        )}
      </div>
      <div className="window-bar__center">
        {!nexus && (
          <span className="window-bar__pilot">
            <span className="dot dot--online" /> Web preview
          </span>
        )}
      </div>
      <div className="window-bar__right">
        <span className="window-bar__desktop">
          <span className="dot dot--online" /> Desktop app
        </span>
        {nexus && (
          <div className="window-controls" onDoubleClick={(e) => e.stopPropagation()}>
            <button type="button" className="window-control" aria-label="Minimize window" title="Minimize" onClick={() => nexus.minimize()}>
              <Minus size={15} strokeWidth={1.9} />
            </button>
            <button
              type="button"
              className="window-control"
              aria-label={maximized ? 'Restore window' : 'Maximize window'}
              title={maximized ? 'Restore' : 'Maximize'}
              onClick={() => nexus.toggleMaximize()}
            >
              {maximized ? <Copy size={12.5} strokeWidth={1.9} /> : <Square size={12.5} strokeWidth={1.9} />}
            </button>
            <button type="button" className="window-control window-control--close" aria-label="Close window" title="Close" onClick={() => nexus.close()}>
              <X size={16} strokeWidth={1.9} />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
