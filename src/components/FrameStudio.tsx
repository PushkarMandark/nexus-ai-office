import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clapperboard,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  Pause,
  Play,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { FrameSequence, Project } from '../types';

type FrameStudioProps = {
  open: boolean;
  project: Project;
  onClose: () => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'error') => void;
};

function sequenceMeta(seq: FrameSequence): string {
  if (seq.video) return `Video · ${seq.fps} fps · frame step`;
  const n = seq.frames.length;
  return `${n} frame${n === 1 ? '' : 's'} · ${seq.fps} fps`;
}

export function FrameStudio({ open, project, onClose, onNotify }: FrameStudioProps) {
  const [sequences, setSequences] = useState<FrameSequence[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoTime, setVideoTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await api.frames(project.id);
        setSequences(res.sequences);
        setActiveId((prev) => {
          if (prev && res.sequences.some((s) => s.id === prev)) return prev;
          return res.sequences[0]?.id || null;
        });
        if (!silent) setFrameIndex(0);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not scan the project for frames.';
        setError(msg);
        if (silent) onNotify(msg, 'error');
      } finally {
        setLoading(false);
      }
    },
    [project.id, onNotify]
  );

  useEffect(() => {
    if (!open) return;
    setActiveId(null);
    setFrameIndex(0);
    setPlaying(false);
    setVideoDuration(0);
    setVideoTime(0);
    void load(false);
  }, [open, load]);

  const activeSeq = useMemo(() => sequences.find((s) => s.id === activeId) || null, [sequences, activeId]);
  const isVideo = Boolean(activeSeq?.video);
  const frames = activeSeq?.frames || [];
  const fps = activeSeq?.fps || 4;
  const totalImageFrames = frames.length;
  const totalVideoFrames = Math.max(0, Math.round(videoDuration * fps));
  const currentVideoFrame = Math.min(totalVideoFrames || 0, Math.floor(videoTime * fps) + 1);

  // Reset playback state when switching sequences.
  useEffect(() => {
    setPlaying(false);
    setFrameIndex(0);
    setVideoDuration(0);
    setVideoTime(0);
    const v = videoRef.current;
    if (v) {
      try {
        v.pause();
        v.currentTime = 0;
      } catch {
        /* ignore */
      }
    }
  }, [activeId]);

  // Image sequence autoplay.
  useEffect(() => {
    if (!open || !playing || isVideo || !activeSeq || totalImageFrames < 2) return;
    const delay = Math.max(40, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      setFrameIndex((i) => (i + 1) % totalImageFrames);
    }, delay);
    return () => window.clearInterval(timer);
  }, [open, playing, isVideo, activeSeq, totalImageFrames, fps]);

  const stepImage = useCallback(
    (delta: number) => {
      if (!totalImageFrames) return;
      setPlaying(false);
      setFrameIndex((i) => (i + delta + totalImageFrames) % totalImageFrames);
    },
    [totalImageFrames]
  );

  const stepVideo = useCallback(
    (deltaFrames: number) => {
      const v = videoRef.current;
      if (!v) return;
      setPlaying(false);
      try {
        v.pause();
        const step = 1 / fps;
        const max = Number.isFinite(v.duration) ? v.duration : v.currentTime;
        v.currentTime = Math.max(0, Math.min(max, v.currentTime + deltaFrames * step));
        setVideoTime(v.currentTime);
      } catch {
        /* ignore */
      }
    },
    [fps]
  );

  const togglePlay = useCallback(() => {
    if (!activeSeq) return;
    if (isVideo) {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) {
        void v.play().catch(() => setPlaying(false));
      } else {
        v.pause();
      }
      return;
    }
    if (totalImageFrames < 2) return;
    setPlaying((p) => !p);
  }, [activeSeq, isVideo, totalImageFrames]);

  const step = useCallback(
    (delta: number) => {
      if (!activeSeq) return;
      if (isVideo) stepVideo(delta);
      else stepImage(delta);
    },
    [activeSeq, isVideo, stepVideo, stepImage]
  );

  const jump = useCallback(
    (to: 'start' | 'end') => {
      if (!activeSeq) return;
      if (isVideo) {
        const v = videoRef.current;
        if (!v) return;
        setPlaying(false);
        v.pause();
        const max = Number.isFinite(v.duration) ? v.duration : 0;
        v.currentTime = to === 'start' ? 0 : Math.max(0, max - 1 / fps);
        setVideoTime(v.currentTime);
      } else {
        setPlaying(false);
        setFrameIndex(to === 'start' ? 0 : Math.max(0, totalImageFrames - 1));
      }
    },
    [activeSeq, isVideo, fps, totalImageFrames]
  );

  // Keyboard controls while the studio is open.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Home') {
        e.preventDefault();
        jump('start');
      } else if (e.key === 'End') {
        e.preventDefault();
        jump('end');
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, step, togglePlay, jump, onClose]);

  if (!open) return null;

  const activeFrame = !isVideo ? frames[frameIndex] : null;
  const caption = activeFrame?.caption || activeSeq?.notes || '';

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal frame-studio" role="dialog" aria-modal="true" aria-labelledby="frame-studio-title">
        <div className="fs-head">
          <div className="fs-head__title">
            <span className="fs-head__icon">
              <Clapperboard size={18} />
            </span>
            <div>
              <div className="eyebrow eyebrow--mint">Frame Studio</div>
              <h2 id="frame-studio-title">
                Frame-by-frame visualizer <span>· {project.name}</span>
              </h2>
            </div>
          </div>
          <div className="fs-head__actions">
            <button type="button" className="icon-btn" onClick={() => void load(true)} title="Rescan project for frames" aria-label="Rescan frames" disabled={loading}>
              <RefreshCw size={15} className={loading ? 'spin' : ''} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} title="Close (Esc)" aria-label="Close Frame Studio">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="fs-body">
          <aside className="fs-list" aria-label="Frame sequences">
            <div className="fs-list__head">
              <span>Sequences</span>
              <span className="count-pill">{sequences.length}</span>
            </div>
            {sequences.length === 0 && !loading && (
              <div className="fs-list__empty">No sequences discovered yet.</div>
            )}
            {sequences.map((seq) => {
              const thumb = seq.video ? null : seq.frames[0]?.src;
              return (
                <button
                  key={seq.id}
                  type="button"
                  className={`fs-seq${seq.id === activeId ? ' is-active' : ''}`}
                  onClick={() => setActiveId(seq.id)}
                  title={seq.title}
                >
                  <span className="fs-seq__thumb">
                    {thumb ? <img src={thumb} alt="" draggable={false} /> : <Film size={16} />}
                  </span>
                  <span className="fs-seq__text">
                    <strong>{seq.title}</strong>
                    <small>
                      {sequenceMeta(seq)}
                      {seq.source === 'auto' ? ' · auto' : ''}
                    </small>
                  </span>
                </button>
              );
            })}
          </aside>

          <section className="fs-viewer">
            {loading && sequences.length === 0 && (
              <div className="fs-empty">
                <LoaderCircle size={24} className="spin" />
                <h3>Scanning the workspace…</h3>
                <p>Looking for frames/ folders, storyboards and frames.json manifests.</p>
              </div>
            )}

            {!loading && error && (
              <div className="fs-empty fs-empty--error">
                <AlertCircle size={24} />
                <h3>Couldn’t scan for frames</h3>
                <p>{error}</p>
                <button type="button" className="btn btn--primary" onClick={() => void load(false)}>
                  <RefreshCw size={14} /> Try again
                </button>
              </div>
            )}

            {!loading && !error && !activeSeq && (
              <div className="fs-empty fs-empty--guide">
                <div className="fs-empty__icon">
                  <Clapperboard size={26} />
                </div>
                <h3>No frame sequences yet</h3>
                <p>
                  Ask <strong>Lena (Designer)</strong>, <strong>Mia (Frontend)</strong>, <strong>Leo (Game Designer)</strong> or{' '}
                  <strong>Amara (Music &amp; Direction)</strong> to visualize a UI flow, game scene or video storyboard frame by frame.
                  When they save frames or videos under a <code>frames/</code> folder — or add a <code>frames.json</code> manifest —
                  this studio plays them automatically.
                </p>
                <pre className="fs-sample">{`{
  "sequences": [{
    "id": "onboarding-ui",
    "title": "Onboarding — UI states",
    "fps": 3,
    "frames": [
      { "src": "frame-001.svg", "caption": "Welcome — default" },
      { "src": "frame-002.svg", "caption": "Goal picker — selected" }
    ]
  }]
}`}</pre>
                <div className="fs-empty__hints">
                  <span><ImageIcon size={12} /> design/frames/</span>
                  <span><ImageIcon size={12} /> frontend/frames/</span>
                  <span><Film size={12} /> game/frames/</span>
                  <span><Film size={12} /> audio/frames/</span>
                </div>
                <button type="button" className="btn btn--ghost" onClick={() => void load(true)}>
                  <RefreshCw size={14} /> Scan again
                </button>
              </div>
            )}

            {!loading && !error && activeSeq && (
              <>
                <div className="fs-stage">
                  {activeSeq.video ? (
                    <video
                      key={activeSeq.id}
                      ref={videoRef}
                      src={activeSeq.video.src}
                      playsInline
                      preload="metadata"
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        setVideoDuration(Number.isFinite(v.duration) ? v.duration : 0);
                      }}
                      onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
                      onPlay={() => setPlaying(true)}
                      onPause={() => setPlaying(false)}
                      onEnded={() => setPlaying(false)}
                      onClick={togglePlay}
                    />
                  ) : (
                    <img
                      key={activeFrame?.src || activeSeq.id}
                      src={activeFrame?.src}
                      alt={activeFrame?.caption || activeFrame?.name || activeSeq.title}
                      draggable={false}
                    />
                  )}
                  <span className="fs-stage__badge">
                    {activeSeq.source === 'manifest' ? 'Manifest' : 'Auto-detected'}
                    <em>{activeSeq.dir === '.' ? project.name : activeSeq.dir}</em>
                  </span>
                </div>

                <div className="fs-caption">
                  {isVideo ? (
                    <>
                      <strong>{activeSeq.video?.name}</strong>
                      <span>{activeSeq.notes || 'Step through this video frame by frame with the arrow keys.'}</span>
                    </>
                  ) : (
                    <>
                      <strong>
                        {activeSeq.title}
                        {frames.length > 1 ? ` · Frame ${String(frameIndex + 1).padStart(2, '0')}` : ''}
                      </strong>
                      <span>{caption || activeFrame?.name || 'No caption for this frame.'}</span>
                    </>
                  )}
                </div>

                <div className="fs-controls">
                  <div className="fs-buttons">
                    <button type="button" className="fs-btn" onClick={() => jump('start')} title="First frame (Home)" aria-label="First frame">
                      <ChevronsLeft size={16} />
                    </button>
                    <button type="button" className="fs-btn" onClick={() => step(-1)} title="Previous frame (←)" aria-label="Previous frame">
                      <ChevronLeft size={17} />
                    </button>
                    <button type="button" className="fs-btn fs-btn--play" onClick={togglePlay} title="Play / Pause (Space)" aria-label={playing ? 'Pause' : 'Play'}>
                      {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                    </button>
                    <button type="button" className="fs-btn" onClick={() => step(1)} title="Next frame (→)" aria-label="Next frame">
                      <ChevronRight size={17} />
                    </button>
                    <button type="button" className="fs-btn" onClick={() => jump('end')} title="Last frame (End)" aria-label="Last frame">
                      <ChevronsRight size={16} />
                    </button>
                  </div>

                  {isVideo ? (
                    <>
                      <input
                        className="fs-scrub"
                        type="range"
                        min={0}
                        max={videoDuration || 0}
                        step={1 / fps}
                        value={Math.min(videoTime, videoDuration || 0)}
                        onChange={(e) => {
                          const v = videoRef.current;
                          const t = Number(e.target.value);
                          setPlaying(false);
                          if (v) {
                            v.pause();
                            v.currentTime = t;
                          }
                          setVideoTime(t);
                        }}
                        aria-label="Scrub video"
                      />
                      <span className="fs-counter">
                        Frame {String(currentVideoFrame || 0).padStart(2, '0')} / {totalVideoFrames || '—'}
                      </span>
                    </>
                  ) : (
                    <>
                      <input
                        className="fs-scrub"
                        type="range"
                        min={0}
                        max={Math.max(0, totalImageFrames - 1)}
                        step={1}
                        value={frameIndex}
                        onChange={(e) => {
                          setPlaying(false);
                          setFrameIndex(Number(e.target.value));
                        }}
                        aria-label="Scrub frames"
                      />
                      <span className="fs-counter">
                        {String(frameIndex + 1).padStart(2, '0')} / {String(totalImageFrames).padStart(2, '0')}
                      </span>
                    </>
                  )}
                  <span className="fs-fps">{fps} fps</span>
                </div>

                {!isVideo && frames.length > 1 && (
                  <div className="fs-thumbs" aria-label="Frames">
                    {frames.slice(0, 80).map((f, i) => (
                      <button
                        key={`${f.src}-${i}`}
                        type="button"
                        className={`fs-thumb${i === frameIndex ? ' is-active' : ''}`}
                        onClick={() => {
                          setPlaying(false);
                          setFrameIndex(i);
                        }}
                        title={f.caption || `Frame ${i + 1}`}
                      >
                        <img src={f.src} alt="" loading="lazy" draggable={false} />
                        <span>{String(i + 1).padStart(2, '0')}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <div className="fs-foot">
          <span>
            <kbd>←</kbd> <kbd>→</kbd> step frame · <kbd>Space</kbd> play / pause · <kbd>Home</kbd>/<kbd>End</kbd> jump
          </span>
          <span>
            Agents publish frames to <code>frames/</code> + <code>frames.json</code> · <kbd>Esc</kbd> to close
          </span>
        </div>
      </div>
    </div>
  );
}
