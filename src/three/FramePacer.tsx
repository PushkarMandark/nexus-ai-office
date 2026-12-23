/**
 * Decides how often the office is drawn. Left alone, a WebGL scene redraws at the display's refresh
 * rate for ever, which kept two CPU cores busy on an idle office and starved the agents' own CLIs.
 *
 * Full speed only while the camera is moving; a calm 30 fps while somebody is watching; a slow tick
 * when another window has focus; nothing at all when the window is hidden. With animations disabled
 * (`still`) it never ticks: React changes and the camera ask for the few frames they need. The canvas must run with
 * frameloop="demand". Camera moves need no help here: OrbitControls asks for its own frames.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

const WATCHING_FPS = 30;
const BACKGROUND_FPS = 12;
/** Shadows cost a second pass over the scene; people at desks move too little to need it every frame. */
const SHADOW_EVERY = 3;
/** Standing still, one last frame this long after a change leaves the shadows up to date. */
const SETTLE_MS = 150;

export function FramePacer({ active, still }: { active: boolean; still: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);

  const settleTimer = useRef(0);
  const settling = useRef(false);

  useEffect(() => {
    if (still) {
      invalidate();
      return () => window.clearTimeout(settleTimer.current);
    }
    let raf = 0;
    let timer = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      if (!document.hasFocus()) {
        invalidate();
        timer = window.setTimeout(schedule, 1000 / BACKGROUND_FPS);
        return;
      }
      // The 2 ms slack keeps a 60 Hz display on an even every-other-frame rhythm.
      if (active || now - last >= 1000 / WATCHING_FPS - 2) {
        last = now;
        invalidate();
      }
      schedule();
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const wake = () => {
      window.clearTimeout(timer);
      schedule();
    };
    schedule();
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [invalidate, active, still]);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);

  useFrame(() => {
    if (settling.current || gl.info.render.frame % SHADOW_EVERY === 0) gl.shadowMap.needsUpdate = true;
    if (still && !settling.current) {
      window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => {
        settling.current = true;
        invalidate();
      }, SETTLE_MS);
    }
    settling.current = false;
  });
  return null;
}
