import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Box as BoxIcon,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clapperboard,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  MapPin,
  Music,
  Orbit,
  Pause,
  Play,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { AgentDef, FrameSequence, IssueMark, Project } from '../types';
import { MarkIssue } from './MarkIssue';
import { ReferenceBrief } from './ReferenceBrief';
import { Ui360View } from './Ui360View';
import type { Pin } from './ModelStage';

const ModelStage = lazy(() => import('./ModelStage'));

type FrameStudioProps = {
  open: boolean;
  /** Show this item first, e.g. the video an agent has just finished. */
  startId?: string | null;
  project: Project;
  team: AgentDef[];
  /** Agents at work now. */
  busyIds: string[];
  /** Goes up whenever an agent finishes, so a repaired model appears by itself. */
  version: number;
  onClose: () => void;
  /** Hires one game specialist and returns their id. */
  onHire: (templateId: string) => Promise<string>;
  onNotify: (text: string, kind?: 'info' | 'success' | 'error') => void;
};

/** The project path of a served file. */
const filePath = (src: string) => new URL(src, window.location.href).searchParams.get('path') || '';

/** The picture on screen with its numbered marks, as a PNG. */
function picture(el: HTMLVideoElement | HTMLImageElement | null, marks: IssueMark[], shown: IssueMark[]): string | null {
  if (!el) return null;
  const w = 'videoWidth' in el ? el.videoWidth : el.naturalWidth;
  const h = 'videoHeight' in el ? el.videoHeight : el.naturalHeight;
  if (!w || !h) return null;
  const k = Math.min(1, 1600 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext('2d')!;
  g.drawImage(el, 0, 0, c.width, c.height);
  const size = Math.max(12, c.width / 55);
  marks.forEach((m, i) => {
    if (!m.spot || !shown.includes(m)) return;
    const [x, y] = [m.spot[0] * c.width, m.spot[1] * c.height];
    g.beginPath();
    g.arc(x, y, size, 0, Math.PI * 2);
    g.fillStyle = '#ff5d5d';
    g.fill();
    g.lineWidth = size / 5;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `bold ${size * 1.2}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(i + 1), x, y);
  });
  return c.toDataURL('image/png');
}

/** Where the picture really is inside an element that letterboxes it. */
function pictureBox(el: HTMLVideoElement | HTMLImageElement) {
  const r = el.getBoundingClientRect();
  const w = ('videoWidth' in el ? el.videoWidth : el.naturalWidth) || r.width;
  const h = ('videoHeight' in el ? el.videoHeight : el.naturalHeight) || r.height;
  const k = Math.min(r.width / w, r.height / h);
  return { left: r.left + (r.width - w * k) / 2, top: r.top + (r.height - h * k) / 2, width: w * k, height: h * k };
}

/** The numbered marks over the picture; they are drawn into the screenshot separately. */
function PictureMarks({ el, marks, shown }: { el: HTMLVideoElement | HTMLImageElement | null; marks: IssueMark[]; shown: IssueMark[] }) {
  const stage = el?.closest('.fs-stage')?.getBoundingClientRect();
  if (!el || !stage) return null;
  const box = pictureBox(el);
  return (
    <>
      {marks.map(
        (m, i) =>
          m.spot &&
          shown.includes(m) && (
            <span key={i} className="fs-pin" style={{ left: box.left - stage.left + m.spot[0] * box.width, top: box.top - stage.top + m.spot[1] * box.height }}>
              {i + 1}
            </span>
          )
      )}
    </>
  );
}

function sequenceMeta(seq: FrameSequence): string {
  if (seq.model) return `${seq.model.name.split('.').pop()?.toUpperCase()} · ${Math.max(0.1, seq.model.bytes / 1048576).toFixed(1)} MB · ${seq.dir}`;
  if (seq.video?.audio) return `Sound · ${seq.dir}`;
  if (seq.video) return `Video · ${seq.fps} fps · frame step`;
  const n = seq.frames.length;
  return `${n} frame${n === 1 ? '' : 's'} · ${seq.fps} fps`;
}

export function FrameStudio({ open, startId, project, team, busyIds, version, onClose, onHire, onNotify }: FrameStudioProps) {
  const [sequences, setSequences] = useState<FrameSequence[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [videoDuration, setVideoDuration] = useState(0);
  const [videoTime, setVideoTime] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [marking, setMarking] = useState(false);
  const [ui360, setUi360] = useState(false);
  const [marks, setMarks] = useState<IssueMark[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [reference, setReference] = useState<{ files: string[]; kind: 'video' | 'image' } | null>(null);
  const [adding, setAdding] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [sent, setSent] = useState<{ seqId: string; agentId: string } | null>(null);
  const capture = useRef<(() => string | null) | null>(null);
  const moment = useRef<(() => IssueMark | null) | null>(null);
  const escape = useRef<(() => boolean) | null>(null);
  const pinKey = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError('');
      try {
        const res = await api.frames(project.id);
        setSequences(res.sequences);
        setActiveId((prev) => {
          const wanted = prev || startId;
          if (wanted && res.sequences.some((s) => s.id === wanted)) return wanted;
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
    [project.id, startId, onNotify]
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

  const addFiles = async (list: FileList | null) => {
    const files = [...(list || [])].slice(0, 6);
    if (!files.length || adding) return;
    setAdding(true);
    try {
      const paths: string[] = [];
      for (const f of files) paths.push(await api.addReference(project.id, f));
      await load(true);
      const film = paths.some((f) => /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(f));
      const picture = paths.some((f) => /\.(png|jpe?g|webp)$/i.test(f));
      if (film || picture) {
        stopMarking();
        setReference({ files: paths, kind: film ? 'video' : 'image' });
      } else onNotify(`Added ${paths.join(', ')}. Any agent can use it now.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'The file could not be added.', 'error');
    } finally {
      setAdding(false);
      if (picker.current) picker.current.value = '';
    }
  };

  const stopMarking = useCallback(() => {
    setMarking(false);
    setMarks([]);
    setPins([]);
  }, []);
  useEffect(stopMarking, [activeId, open, stopMarking]);
  useEffect(() => setReference(null), [open]);

  // An agent finished something: look again, but not under the founder's hands while they are marking.
  useEffect(() => {
    if (open && version && !marking) void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, marking]);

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
        if (escape.current?.()) return;
        if (marking) stopMarking();
        else onClose();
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
  }, [open, step, togglePlay, jump, onClose, marking, stopMarking]);

  if (!open) return null;

  const activeFrame = !isVideo ? frames[frameIndex] : null;
  const caption = activeFrame?.caption || activeSeq?.notes || '';
  const isModel = Boolean(activeSeq?.model);
  const fixer = sent && sent.seqId === activeId ? team.find((a) => a.id === sent.agentId) : null;

  const markPicture = (el: HTMLVideoElement | HTMLImageElement, x: number, y: number) => {
    const box = pictureBox(el);
    const spot = [(x - box.left) / box.width, (y - box.top) / box.height];
    if (spot.some((v) => v < 0 || v > 1) || marks.length >= 12) return;
    videoRef.current?.pause();
    setPlaying(false);
    const time = videoRef.current?.currentTime;
    // The picture of a sound is its waveform: where you click is the second you mean.
    const at = activeSeq?.video?.audio ? spot[0] * (videoRef.current?.duration || 0) : time || 0;
    setMarks((prev) => [...prev, { spot, time: isVideo ? at : null, frame: isVideo ? Math.floor(at * fps) + 1 : frameIndex + 1 }]);
  };
  // Marks of another moment would point at the wrong thing in the picture that is showing now.
  const onScreen = marks.filter((m) => (isVideo ? Math.abs((m.time || 0) - videoTime) < 0.2 : m.frame === frameIndex + 1));

  const sendIssue = async ({ type, agentId, description }: { type: string; agentId: string; description: string }) => {
    if (!activeSeq) return;
    const src = activeSeq.model?.src || activeSeq.video?.src || activeFrame?.src || '';
    const now = isModel ? moment.current?.() : isVideo ? { time: videoRef.current?.currentTime } : { frame: frameIndex + 1 };
    const list: IssueMark[] = isModel ? pins.map(({ anchor: _a, local: _l, key: _k, ...m }) => m) : marks;
    await api.studioIssue(project.id, {
      agentId,
      type,
      file: filePath(src),
      title: activeSeq.title,
      description: !list.length && now ? `${description}\n(On screen: ${[('clip' in now && now.clip) || '', 'time' in now && now.time != null ? `${now.time.toFixed(2)} s` : '', 'frame' in now && now.frame ? `frame ${now.frame}` : ''].filter(Boolean).join(', ')})` : description,
      marks: list,
      screenshotDataUrl: isModel ? capture.current?.() : picture(videoRef.current || imageRef.current, marks, onScreen),
    });
    const who = team.find((a) => a.id === agentId)?.firstName;
    onNotify(busyIds.includes(agentId) ? `${who} fixes this right after the current task.` : `${who} is on it now.`, 'success');
    setSent({ seqId: activeSeq.id, agentId });
    stopMarking();
  };
  const markButton = (
    <button
      type="button"
      className={`fs-toggle fs-toggle--mark${marking ? ' is-on' : ''}`}
      aria-pressed={marking}
      onClick={() => {
        if (marking) stopMarking();
        else {
          setUi360(false);
          setMarking(true);
        }
      }}
      title="Point at what is wrong and send it to an agent"
    >
      <MapPin size={13} /> Mark issue
    </button>
  );
  const toggle360 = () => {
    if (ui360) {
      setUi360(false);
      return;
    }
    stopMarking();
    setPlaying(false);
    setUi360(true);
  };
  const ui360Button = !isVideo ? (
    <button
      type="button"
      className={`fs-toggle fs-toggle--360${ui360 ? ' is-on' : ''}`}
      aria-pressed={ui360}
      onClick={toggle360}
      title="Wrap this UI frame onto a curved 360° screen — drag to orbit, scroll to zoom"
    >
      <Orbit size={13} /> 360° UI
    </button>
  ) : null;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles(e.dataTransfer.files);
        }}
        className="modal frame-studio" role="dialog" aria-modal="true" aria-labelledby="frame-studio-title">
        <div className="fs-head">
          <div className="fs-head__title">
            <span className="fs-head__icon">
              <Clapperboard size={18} />
            </span>
            <div>
              <div className="eyebrow eyebrow--mint">Frame Studio</div>
              <h2 id="frame-studio-title">
                Videos, frames and 3D models <span>· {project.name}</span>
              </h2>
            </div>
          </div>
          <div className="fs-head__actions">
            <input ref={picker} type="file" multiple hidden accept=".mp4,.mov,.m4v,.webm,.mkv,.avi,.png,.jpg,.jpeg,.webp,.glb,.fbx,.bvh,.wav,.mp3,.m4a" onChange={(e) => void addFiles(e.target.files)} />
            <button type="button" className="fs-toggle" onClick={() => picker.current?.click()} disabled={adding} title="A video or pictures the team should rebuild. You can also drop files here.">
              {adding ? <LoaderCircle size={13} className="spin" /> : <Upload size={13} />} Add clip or picture
            </button>
            <button type="button" className="icon-btn" onClick={() => void load(true)} title="Look for new videos, frames and models" aria-label="Scan again" disabled={loading}>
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
              <span>Videos, sound &amp; frames</span>
              <span className="count-pill">{sequences.filter((s) => !s.model).length}</span>
            </div>
            {sequences.length === 0 && !loading && (
              <div className="fs-list__empty">Nothing to show yet.</div>
            )}
            {sequences.map((seq, i) => {
              const thumb = seq.video ? seq.video.poster : seq.frames[0]?.src;
              const heading = seq.model && !sequences[i - 1]?.model;
              return (
                <Fragment key={seq.id}>
                {heading && <div className="fs-list__head fs-list__head--next">3D models</div>}
                <button
                  type="button"
                  className={`fs-seq${seq.id === activeId ? ' is-active' : ''}`}
                  onClick={() => setActiveId(seq.id)}
                  title={seq.title}
                >
                  <span className="fs-seq__thumb">
                    {thumb ? <img src={thumb} alt="" draggable={false} /> : seq.model ? <BoxIcon size={16} /> : seq.video?.audio ? <Music size={16} /> : <Film size={16} />}
                  </span>
                  <span className="fs-seq__text">
                    <strong>{seq.title}</strong>
                    <small>
                      {sequenceMeta(seq)}
                      {seq.source === 'auto' && !seq.model ? ' · auto' : ''}
                    </small>
                  </span>
                </button>
                </Fragment>
              );
            })}
          </aside>

          <section className="fs-viewer">
            {fixer && !marking && (
              <div className="fs-fixing">
                {busyIds.includes(fixer.id) ? <LoaderCircle size={12} className="spin" /> : <MapPin size={12} />}
                {busyIds.includes(fixer.id) ? `${fixer.firstName} is repairing this. The new version appears here by itself.` : `${fixer.firstName} has finished. Check the marked place again.`}
              </div>
            )}
            {reference && !marking && (
              <ReferenceBrief
                key={reference.files.join()}
                files={reference.files}
                kind={reference.kind}
                team={team}
                busyIds={busyIds}
                onCancel={() => setReference(null)}
                onSend={async ({ agentId, hire, message }) => {
                  const id = hire ? await onHire(hire) : agentId;
                  await api.runAgent(project.id, id, message);
                  setReference(null);
                  onNotify('The work has started. Results appear here as they are finished.', 'success');
                }}
              />
            )}
            {marking && activeSeq && (
              <MarkIssue
                key={activeSeq.id}
                kind={isModel ? 'model' : activeSeq.video?.audio ? 'sound' : 'film'}
                start={isModel && /world|level/i.test(activeSeq.dir) ? 'world' : undefined}
                marks={isModel ? pins : marks}
                team={team}
                busyIds={busyIds}
                onRemove={(i) => (isModel ? setPins((p) => p.filter((_, k) => k !== i)) : setMarks((m) => m.filter((_, k) => k !== i)))}
                onCancel={stopMarking}
                onSend={sendIssue}
              />
            )}
            {loading && sequences.length === 0 && (
              <div className="fs-empty">
                <LoaderCircle size={24} className="spin" />
                <h3>Scanning the workspace…</h3>
                <p>Looking for videos, frame sequences and 3D models.</p>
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
                <h3>Nothing to show yet</h3>
                <p>
                  Ask <strong>Lena (Designer)</strong>, <strong>Mia (Frontend)</strong>, <strong>Leo (Game Designer)</strong> or{' '}
                  <strong>Amara (Music &amp; Direction)</strong> to visualize a UI flow, game scene or video storyboard frame by frame.
                  When they save frames or videos under a <code>frames/</code> folder — or add a <code>frames.json</code> manifest —
                  this studio plays them automatically. GLB and FBX models from a <strong>3D Artist</strong> or <strong>Character Artist</strong> open
                  here in 3D, and cuts from a <strong>Video Editor</strong> play here too.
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

            {!loading && !error && activeSeq?.model && (
              <Suspense
                fallback={
                  <div className="fs-empty">
                    <LoaderCircle size={24} className="spin" />
                    <h3>Opening the 3D viewer…</h3>
                  </div>
                }
              >
                <ModelStage
                  key={`${activeSeq.id}-${activeSeq.updatedAt}`} src={activeSeq.model.src} name={activeSeq.model.name}
                  textures={activeSeq.model.textures}
                  marking={marking}
                  pins={pins}
                  onPin={(p) => setPins((prev) => (prev.length < 12 ? [...prev, { ...p, key: pinKey.current++ }] : prev))}
                  capture={capture}
                  moment={moment}
                  escape={escape}
                  extra={markButton}
                />
              </Suspense>
            )}

            {!loading && !error && activeSeq && !activeSeq.model && (
              <>
                <div
                  className={`fs-stage${marking ? ' is-marking' : ''}`}
                  onClickCapture={(e) => {
                    const el = videoRef.current || imageRef.current;
                    if (!marking || !el) return;
                    e.stopPropagation();
                    markPicture(el, e.clientX, e.clientY);
                  }}
                >
                  {marking && <PictureMarks el={videoRef.current || imageRef.current} marks={marks} shown={onScreen} />}
                  {activeSeq.video ? (
                    <video
                      key={`${activeSeq.id}-${activeSeq.updatedAt}`}
                      ref={videoRef}
                      src={activeSeq.video.src}
                      poster={activeSeq.video.poster}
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
                  ) : ui360 && activeFrame ? (
                    <Ui360View
                      key={activeSeq.id}
                      src={activeFrame.src}
                      alt={activeFrame.caption || activeFrame.name || activeSeq.title}
                    />
                  ) : (
                    <img
                      key={activeFrame?.src || activeSeq.id}
                      ref={imageRef}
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
                  {ui360Button}
                  {markButton}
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
