import { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, MousePointer2, RotateCcw } from 'lucide-react';

const SLICES = 13;
const ARC_DEG = 130;
const VIRTUAL_W = 860;
const SLICE_OVERLAP = 0.8;

/**
 * 360° UI viewer: wraps the current UI frame onto a curved 3D screen (13 slices on a 150° arc)
 * and lets you orbit it in real time — drag horizontally for full 360° yaw, vertically for tilt,
 * scroll to zoom, double-click to reset. Auto-sway gently keeps the UI readable while moving.
 */
export function Ui360View({ src, alt }: { src?: string; alt?: string }) {
  const [aspect, setAspect] = useState(16 / 10);
  const [yaw, setYaw] = useState(0);
  const [tilt, setTilt] = useState(-5);
  const [zoom, setZoom] = useState(1);
  const [auto, setAuto] = useState(true);
  const [box, setBox] = useState({ w: 680, h: 320 });
  const rootRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; yaw: number; tilt: number } | null>(null);
  const autoRef = useRef(true);
  autoRef.current = auto;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) setBox({ w: r.width, h: r.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!src) return;
    const im = new Image();
    im.onload = () => {
      if (im.naturalWidth > 0 && im.naturalHeight > 0) {
        setAspect(Math.max(0.55, Math.min(2.6, im.naturalWidth / im.naturalHeight)));
      }
    };
    im.src = src;
  }, [src]);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const loop = () => {
      if (autoRef.current && !dragRef.current) {
        const p = (performance.now() - t0) / 1000;
        setYaw(Math.sin(p * 0.55) * 21);
        setTilt(-5 + Math.sin(p * 0.37) * 3.5);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const reset = useCallback(() => {
    setAuto(false);
    dragRef.current = null;
    setYaw(0);
    setTilt(-5);
    setZoom(1);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, yaw, tilt };
    setAuto(false);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setYaw(d.yaw + (e.clientX - d.x) * 0.42);
    setTilt(Math.max(-24, Math.min(22, d.tilt - (e.clientY - d.y) * 0.16)));
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null;
      try {
        (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  const ang = ARC_DEG / SLICES;
  const sliceW = VIRTUAL_W / SLICES;
  const radius = sliceW / (2 * Math.tan(((ang * Math.PI) / 180) / 2));
  const chord = 2 * radius * Math.sin(((ARC_DEG * Math.PI) / 180) / 2);
  const imgH = VIRTUAL_W / aspect;
  const fit = Math.max(0.22, Math.min(1.2, (box.w - 44) / (chord + 24), (box.h - 74) / imgH));
  const normYaw = ((((yaw + 180) % 360) + 360) % 360) - 180;

  return (
    <div
      ref={rootRef}
      className="ui360"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={reset}
      onWheel={(e) => {
        setAuto(false);
        setZoom((z) => Math.max(0.6, Math.min(1.35, z - e.deltaY * 0.0008)));
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          setAuto(false);
          setYaw((y) => y - 8);
        } else if (e.key === 'ArrowRight') {
          setAuto(false);
          setYaw((y) => y + 8);
        } else if (e.key === 'ArrowUp') {
          setAuto(false);
          setTilt((t) => Math.max(-24, t - 3));
        } else if (e.key === 'ArrowDown') {
          setAuto(false);
          setTilt((t) => Math.min(22, t + 3));
        } else if (e.key === '0') reset();
      }}
      role="img"
      aria-label={alt ? `360 degree view: ${alt}` : '360 degree UI view'}
      tabIndex={0}
      data-yaw={Math.round(normYaw)}
    >
      <div className="ui360__viewport">
        <div
          className="ui360__rig"
          style={{ transform: `scale(${fit * zoom}) rotateX(${tilt}deg) rotateY(${yaw}deg)` }}
        >
          {Array.from({ length: SLICES }, (_, i) => (
            <div
              key={i}
              className="ui360__slice"
              style={{
                width: sliceW + SLICE_OVERLAP,
                height: imgH,
                marginLeft: -(sliceW + SLICE_OVERLAP) / 2,
                marginTop: -imgH / 2,
                backgroundImage: src ? `url("${src}")` : undefined,
                backgroundSize: `${VIRTUAL_W}px ${imgH}px`,
                backgroundPosition: `${-i * sliceW}px 0`,
                transform: `rotateY(${(i - (SLICES - 1) / 2) * ang}deg) translateZ(${radius}px)`,
              }}
            />
          ))}
        </div>
      </div>
      <div className="ui360__hud">
        <span className="ui360__badge">
          <Compass size={13} /> 360° UI · yaw {Math.round(normYaw)}° · tilt {Math.round(tilt)}°
        </span>
        <span className="ui360__hint">
          <MousePointer2 size={12} /> drag to orbit 360° · scroll to zoom · double-click reset
        </span>
        <span className="ui360__actions">
          <button
            type="button"
            className={`ui360__btn${auto ? ' is-on' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              setAuto((v) => !v);
            }}
            title="Gentle auto-sway"
          >
            Auto sway
          </button>
          <button type="button" className="ui360__btn" onClick={(e) => { e.stopPropagation(); reset(); }} title="Reset view (0)">
            <RotateCcw size={12} /> Reset
          </button>
        </span>
      </div>
    </div>
  );
}
