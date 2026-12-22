/**
 * Decides how often the office is drawn. Left alone, a WebGL scene redraws at the display's refresh
 * rate for ever, which kept two CPU cores busy on an idle office and starved the agents' own CLIs.
 *
 * Full speed only while the camera is moving; a calm 30 fps while somebody is watching; a slow tick
 * when another window has focus; nothing at all when the window is hidden. The canvas must run with
 * frameloop="demand". Camera moves need no help here: OrbitControls asks for its own frames.
 */
import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

const WATCHING_FPS = 30;
const BACKGROUND_FPS = 12;
/** Shadows cost a second pass over the scene; people at desks move too little to need it every frame. */
const SHADOW_EVERY = 3;

export function FramePacer({ active }: { active: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  const gl = useThree((s) => s.gl);

  useEffect(() => {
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
  }, [invalidate, active]);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl]);

  useFrame(() => {
    if (gl.info.render.frame % SHADOW_EVERY === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}
