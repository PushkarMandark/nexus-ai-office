import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas2d(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function finishTexture(canvas: HTMLCanvasElement, opts: { srgb?: boolean; repeat?: [number, number]; aniso?: number } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (opts.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.anisotropy = opts.aniso ?? 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * A canvas texture that a component makes for itself. React Three Fiber frees materials and geometries but not
 * textures passed as a prop, so without this each unmounted desk or walker left its pictures on the graphics card.
 */
export function useOwnTexture<T extends THREE.Texture | null>(make: () => T, deps: unknown[] = []): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const texture = useMemo(make, deps);
  useEffect(() => () => texture?.dispose(), [texture]);
  return texture;
}

/** For pictures that look the same everywhere: drawn once and shared, so never change or dispose the result. */
function shared(make: () => THREE.CanvasTexture) {
  let texture: THREE.CanvasTexture | null = null;
  return () => (texture ??= make());
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/* ------------------------------- floors ------------------------------- */

export function makeWoodFloorTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 1024;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = mulberry32(20261222);
  const palette = ['#e9d4b0', '#e2caa2', '#efdcbb', '#dcc198', '#e6cfa8', '#edd8b5'];
  const rows = 8;
  const rowH = H / rows;
  const plankLen = 512;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2 === 0 ? 0 : -plankLen / 2) - Math.floor(rand() * 90);
    for (let x = offset; x < W; x += plankLen) {
      const startX = Math.max(0, x);
      const endX = Math.min(W, x + plankLen);
      const color = palette[Math.floor(rand() * palette.length)];
      ctx.fillStyle = color;
      ctx.fillRect(startX, r * rowH, endX - startX, rowH);
      // Grain streaks
      for (let g = 0; g < 7; g++) {
        const gy = r * rowH + 8 + rand() * (rowH - 16);
        ctx.strokeStyle = `rgba(${rand() > 0.5 ? '255,226,188' : '84,51,24'},${0.035 + rand() * 0.05})`;
        ctx.lineWidth = 1 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(startX, gy);
        ctx.bezierCurveTo(startX + (endX - startX) * 0.3, gy + (rand() - 0.5) * 16, startX + (endX - startX) * 0.7, gy + (rand() - 0.5) * 16, endX, gy + (rand() - 0.5) * 8);
        ctx.stroke();
      }
      // Plank end seam
      ctx.fillStyle = 'rgba(112, 82, 48, 0.2)';
      ctx.fillRect(x, r * rowH, 2.2, rowH);
    }
    // Row seam
    ctx.fillStyle = 'rgba(108, 79, 46, 0.24)';
    ctx.fillRect(0, r * rowH, W, 2.2);
    ctx.fillStyle = 'rgba(255, 250, 238, 0.34)';
    ctx.fillRect(0, r * rowH + 3, W, 1.4);
  }
  return finishTexture(canvas, { repeat: [2.6, 3.7] });
}

export function makeRugTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 352;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#eee3d1';
  ctx.fillRect(0, 0, W, H);

  // Border bands
  ctx.fillStyle = '#1f6f73';
  ctx.fillRect(0, 0, W, 12);
  ctx.fillRect(0, H - 12, W, 12);
  ctx.fillStyle = '#d9855d';
  ctx.fillRect(0, 22, W, 7);
  ctx.fillRect(0, H - 29, W, 7);
  ctx.fillStyle = '#1f6f73';
  ctx.fillRect(0, 38, W, 3);
  ctx.fillRect(0, H - 41, W, 3);

  // Repeating diamonds
  const colors = ['#d9855d', '#1f6f73', '#f2c98b', '#2b465a'];
  for (let i = 0; i < 9; i++) {
    const cx = 70 + i * 112;
    const cy = H / 2;
    const s = 58;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i % 2 === 0 ? '#1f6f73' : '#e3cfb0';
    ctx.fillRect(-s, -s, s * 2, s * 2);
    ctx.strokeStyle = colors[i % colors.length];
    ctx.lineWidth = 9;
    ctx.strokeRect(-s + 6, -s + 6, s * 2 - 12, s * 2 - 12);
    ctx.fillStyle = colors[(i + 1) % colors.length];
    ctx.fillRect(-s * 0.32, -s * 0.32, s * 0.64, s * 0.64);
    ctx.restore();
  }
  // Subtle woven noise
  const rand = mulberry32(7);
  for (let i = 0; i < 6000; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? '255,255,255' : '90,65,40'},${rand() * 0.045})`;
    ctx.fillRect(rand() * W, rand() * H, 2, 1);
  }
  return finishTexture(canvas, { repeat: [1, 1] });
}

/* ------------------------------- walls ------------------------------- */

export function makeSlatTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#f0ebe2';
  ctx.fillRect(0, 0, W, H);
  const slatW = 32;
  const gap = 8;
  for (let x = 0; x < W; x += slatW + gap) {
    const g = ctx.createLinearGradient(x, 0, x + slatW, 0);
    g.addColorStop(0, '#d3ac79');
    g.addColorStop(0.3, '#e6c595');
    g.addColorStop(0.65, '#d9b482');
    g.addColorStop(1, '#c79f6c');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, slatW, H);
    ctx.fillStyle = 'rgba(255, 248, 232, 0.3)';
    ctx.fillRect(x + 3, 0, 2, H);
    // subtle vertical grain
    ctx.fillStyle = 'rgba(120, 84, 48, 0.08)';
    ctx.fillRect(x + 11, 0, 2, H);
    ctx.fillRect(x + 22, 0, 1.5, H);
  }
  // Soft vertical shading for depth
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(255,252,246,0.22)');
  vg.addColorStop(0.25, 'rgba(255,252,246,0)');
  vg.addColorStop(0.8, 'rgba(86,60,34,0)');
  vg.addColorStop(1, 'rgba(86,60,34,0.12)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  return finishTexture(canvas, { repeat: [5.4, 1] });
}

export function makeWindowTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 384;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = mulberry32(198);
  // Bright morning sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#8ec4ee');
  sky.addColorStop(0.45, '#c6e2f6');
  sky.addColorStop(0.78, '#f1ede3');
  sky.addColorStop(1, '#f8e7cf');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Soft clouds
  const drawCloud = (cx: number, cy: number, s: number) => {
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy, r] of [
      [-38, 6, 24],
      [-12, -6, 32],
      [18, 2, 27],
      [44, 8, 19],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(cx + dx * s, cy + dy * s, r * s, r * 0.72 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  drawCloud(110, 86, 1.0);
  drawCloud(370, 122, 0.8);
  drawCloud(260, 54, 0.6);

  // Warm sun wash
  const sun = ctx.createRadialGradient(W * 0.78, H * 0.5, 6, W * 0.78, H * 0.5, 190);
  sun.addColorStop(0, 'rgba(255, 246, 222, 0.85)');
  sun.addColorStop(0.4, 'rgba(255, 231, 197, 0.28)');
  sun.addColorStop(1, 'rgba(255, 225, 190, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, W, H);

  // Distant skyline (hazy blue)
  ctx.fillStyle = 'rgba(137, 168, 194, 0.55)';
  for (let x = 0; x < W; ) {
    const w = 16 + rand() * 28;
    const h = 34 + rand() * 74;
    ctx.fillRect(x, H * 0.72 - h, w, h + 80);
    x += w + 4;
  }
  // Mid skyline
  ctx.fillStyle = 'rgba(118, 149, 176, 0.7)';
  for (let x = -8; x < W; ) {
    const w = 22 + rand() * 34;
    const h = 52 + rand() * 96;
    ctx.fillRect(x, H * 0.82 - h, w, h + 70);
    x += w + 5 + rand() * 4;
  }
  // Foreground light buildings with glassy windows
  for (let x = -12; x < W; ) {
    const w = 30 + rand() * 38;
    const h = 64 + rand() * 90;
    const top = H - h - 14;
    const grad = ctx.createLinearGradient(x, top, x + w, H);
    const light = rand() > 0.5;
    grad.addColorStop(0, light ? '#d8dde2' : '#aebdca');
    grad.addColorStop(1, light ? '#aebac4' : '#8598a8');
    ctx.fillStyle = grad;
    ctx.fillRect(x, top, w, h + 14);
    // Glass window bands
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (let wy = top + 10; wy < H - 10; wy += 15) {
      ctx.fillRect(x + 5, wy, w - 10, 6);
    }
    ctx.fillStyle = 'rgba(45, 68, 88, 0.25)';
    ctx.fillRect(x, top, 2, h + 14);
    x += w + 4 + rand() * 8;
  }
  // Soft tree canopy line
  for (let x = -10; x < W + 10; x += 26) {
    const r = 16 + rand() * 14;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(126, 165, 128, 0.85)' : 'rgba(102, 146, 116, 0.85)';
    ctx.beginPath();
    ctx.arc(x, H - 6 + rand() * 12, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Light haze overlay at bottom
  const haze = ctx.createLinearGradient(0, H * 0.55, 0, H);
  haze.addColorStop(0, 'rgba(255, 248, 235, 0)');
  haze.addColorStop(1, 'rgba(255, 246, 232, 0.38)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, W, H);
  return finishTexture(canvas);
}

export function makeNeonTexture(): THREE.CanvasTexture {
  const W = 1024;
  const H = 340;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Clean architectural signage: charcoal letters on light oak slats.
  ctx.save();
  ctx.font = "700 172px 'Space Grotesk', 'Segoe UI', sans-serif";
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '20px';
  ctx.fillStyle = 'rgba(255, 250, 240, 0.55)';
  ctx.fillText('NEXUS', W / 2 + 5, 138);
  ctx.fillStyle = '#1b2a35';
  ctx.fillText('NEXUS', W / 2, 132);
  ctx.restore();

  // Terracotta rule with center diamond
  ctx.strokeStyle = '#c96a45';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(318, 230);
  ctx.lineTo(486, 230);
  ctx.moveTo(538, 230);
  ctx.lineTo(706, 230);
  ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, 230);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#c96a45';
  ctx.fillRect(-11, -11, 22, 22);
  ctx.restore();

  ctx.save();
  ctx.font = "600 38px 'JetBrains Mono', 'Consolas', monospace";
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '9px';
  ctx.fillStyle = '#31424f';
  ctx.fillText('AI OFFICE', W / 2 + 4, 286);
  ctx.restore();

  // Teal accent dot, subtle and brand-consistent
  for (const [sx, sy, sr] of [
    [176, 108, 8],
    [848, 162, 6],
  ] as const) {
    ctx.fillStyle = '#2f8f8b';
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function makeCoffeeNeonTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(512, 160);
  ctx.clearRect(0, 0, 512, 160);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.font = "700 80px 'Space Grotesk', 'Segoe UI', sans-serif";
  (ctx as unknown as { letterSpacing: string }).letterSpacing = '4px';
  ctx.fillStyle = '#fff8ec';
  ctx.fillText('FRESH BREW', 256, 66);
  ctx.fillStyle = '#1b2a35';
  ctx.fillText('FRESH BREW', 256, 62);
  ctx.restore();
  ctx.font = "600 23px 'JetBrains Mono', monospace";
  ctx.fillStyle = '#b85e3d';
  ctx.fillText('— FUEL FOR GREAT SHIPS —', 256, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* --------------------------- monitor screens --------------------------- */

function screenBase(ctx: CanvasRenderingContext2D, W: number, H: number, accent: string, title: string) {
  ctx.fillStyle = '#08111b';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, 'rgba(35, 58, 82, 0.55)');
  g.addColorStop(1, 'rgba(8, 17, 27, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // Title bar
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 0, W, 34);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#ff6b6b', '#fbbf24', '#34d399'][i];
    ctx.beginPath();
    ctx.arc(18 + i * 17, 17, 5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = accent;
  ctx.fillRect(0, 34, W, 3);
  ctx.font = "600 16px 'JetBrains Mono', monospace";
  ctx.fillStyle = 'rgba(226, 240, 255, 0.7)';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 68, 17);
}

function drawCodeLines(ctx: CanvasRenderingContext2D, x: number, y: number, count: number, accent: string, seed = 1, maxW = 300) {
  const rand = mulberry32(seed);
  const colors = [accent, '#7dd3fc', '#fbbf24', '#c4b5fd', '#94a3b8', '#f472b6'];
  for (let i = 0; i < count; i++) {
    const indent = Math.floor(rand() * 3) * 22;
    let cx = x + indent;
    const cy = y + i * 22;
    const segments = 2 + Math.floor(rand() * 3);
    for (let s = 0; s < segments; s++) {
      const w = 18 + rand() * 62;
      if (cx + w > x + maxW) break;
      ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
      ctx.globalAlpha = 0.82;
      rr(ctx, cx, cy, w, 8, 4);
      ctx.fill();
      cx += w + 9;
    }
  }
  ctx.globalAlpha = 1;
}

export function makeScreenTexture(agentId: string, accent: string): THREE.CanvasTexture {
  const W = 512;
  const H = 320;
  const { canvas, ctx } = canvas2d(W, H);
  const a = accent;

  switch (agentId) {
    case 'backend': {
      screenBase(ctx, W, H, a, 'api/src/server.ts');
      // Sidebar file tree
      ctx.fillStyle = 'rgba(255,255,255,0.035)';
      ctx.fillRect(0, 37, 118, H - 37);
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = i === 2 ? a : 'rgba(190, 215, 235, 0.35)';
        rr(ctx, 16 + (i % 3 === 0 ? 0 : 10), 60 + i * 24, 62 - (i % 4) * 8, 7, 3.5);
        ctx.fill();
      }
      drawCodeLines(ctx, 138, 66, 9, a, 11, 350);
      // Test passing pill
      rr(ctx, 136, 268, 300, 32, 10);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
      ctx.fill();
      ctx.fillStyle = a;
      ctx.font = "600 15px 'JetBrains Mono', monospace";
      ctx.fillText('✓  api tests passed · 48/48', 152, 285);
      break;
    }
    case 'frontend': {
      screenBase(ctx, W, H, a, 'localhost:3000 — Lumen');
      // Sidebar
      ctx.fillStyle = 'rgba(255,255,255,0.045)';
      rr(ctx, 16, 56, 84, 244, 12);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i === 1 ? a : 'rgba(200, 225, 245, 0.25)';
        rr(ctx, 28, 74 + i * 28, 56 - (i % 2) * 12, 8, 4);
        ctx.fill();
      }
      // Hero card
      const grad = ctx.createLinearGradient(118, 56, 490, 190);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.85)');
      grad.addColorStop(0.55, 'rgba(99, 102, 241, 0.65)');
      grad.addColorStop(1, 'rgba(244, 114, 182, 0.7)');
      ctx.fillStyle = grad;
      rr(ctx, 116, 56, 376, 138, 16);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      rr(ctx, 138, 82, 156, 15, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      rr(ctx, 138, 108, 208, 9, 4.5);
      ctx.fill();
      rr(ctx, 138, 124, 168, 9, 4.5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      rr(ctx, 138, 152, 92, 26, 13);
      ctx.fill();
      // Three cards
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        rr(ctx, 116 + i * 130, 210, 116, 82, 12);
        ctx.fill();
        ctx.fillStyle = ['#38bdf8', '#f472b6', '#fbbf24'][i];
        rr(ctx, 128 + i * 130, 222, 28, 28, 9);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        rr(ctx, 128 + i * 130, 260, 72, 6, 3);
        ctx.fill();
        rr(ctx, 128 + i * 130, 272, 52, 6, 3);
        ctx.fill();
      }
      break;
    }
    case 'designer': {
      screenBase(ctx, W, H, a, 'Lumen — Design System v2');
      // Toolbar
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      rr(ctx, 14, 52, 46, 250, 12);
      ctx.fill();
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i === 0 ? a : 'rgba(230, 235, 245, 0.28)';
        ctx.beginPath();
        ctx.roundRect(25, 64 + i * 31, 24, 24, 7);
        ctx.fill();
      }
      // Canvas
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      rr(ctx, 74, 52, 420, 250, 12);
      ctx.fill();
      // Shapes
      ctx.fillStyle = 'rgba(244, 114, 182, 0.85)';
      ctx.beginPath();
      ctx.arc(156, 140, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
      rr(ctx, 222, 82, 112, 112, 28);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(362, 198);
      ctx.bezierCurveTo(390, 68, 456, 86, 450, 182);
      ctx.stroke();
      ctx.fillStyle = 'rgba(168, 85, 247, 0.85)';
      ctx.beginPath();
      ctx.moveTo(104, 270);
      ctx.lineTo(190, 218);
      ctx.lineTo(276, 270);
      ctx.closePath();
      ctx.fill();
      // Palette swatches
      const swatches = ['#f472b6', '#38bdf8', '#fbbf24', '#a78bfa', '#34d399', '#fb7185'];
      swatches.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(340 + i * 26, 260, 11, 0, Math.PI * 2);
        ctx.fill();
      });
      // selection handles
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.strokeRect(220, 80, 116, 116);
      ctx.setLineDash([]);
      break;
    }
    case 'qa': {
      screenBase(ctx, W, H, a, 'QA-RUN-042.xlsx');
      const rows = [
        ['UI login + onboarding', 'PASS'],
        ['API auth & refresh token', 'PASS'],
        ['DB integrity / migrations', 'PASS'],
        ['Security: IDOR & XSS', 'FAIL'],
        ['Accessibility audit', 'PASS'],
        ['Regression suite', 'RUN'],
      ];
      ctx.font = "600 15px 'Inter', sans-serif";
      rows.forEach(([label, state], i) => {
        const y = 56 + i * 39;
        ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.055)';
        rr(ctx, 22, y, 468, 31, 8);
        ctx.fill();
        const col = state === 'PASS' ? '#34d399' : state === 'FAIL' ? '#fb7185' : '#fbbf24';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(42, y + 15.5, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(230, 240, 250, 0.85)';
        ctx.textAlign = 'left';
        ctx.fillText(label, 60, y + 16);
        ctx.fillStyle = col;
        ctx.textAlign = 'right';
        ctx.font = "700 12px 'JetBrains Mono', monospace";
        ctx.fillText(state, 476, y + 16);
        ctx.font = "600 15px 'Inter', sans-serif";
      });
      ctx.textAlign = 'left';
      // Progress bar
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      rr(ctx, 22, 296, 360, 8, 4);
      ctx.fill();
      ctx.fillStyle = a;
      rr(ctx, 22, 296, 296, 8, 4);
      ctx.fill();
      ctx.fillStyle = a;
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.fillText('17/22', 444, 302);
      break;
    }
    case 'pm': {
      screenBase(ctx, W, H, a, 'Sprint 04 — Roadmap');
      const cols = ['Now', 'Next', 'Later'];
      const cardCols = ['#a78bfa', '#38bdf8', '#f472b6', '#fbbf24', '#34d399'];
      for (let c = 0; c < 3; c++) {
        const x = 18 + c * 162;
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        rr(ctx, x, 52, 150, 248, 12);
        ctx.fill();
        ctx.fillStyle = 'rgba(230, 238, 250, 0.55)';
        ctx.font = "700 13px 'Inter', sans-serif";
        ctx.fillText(cols[c], x + 14, 72);
        const n = 3 - (c === 2 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          ctx.fillStyle = 'rgba(255,255,255,0.09)';
          rr(ctx, x + 10, 88 + k * 62, 130, 50, 9);
          ctx.fill();
          ctx.fillStyle = cardCols[(c * 2 + k) % cardCols.length];
          rr(ctx, x + 20, 98 + k * 62, 44, 7, 3.5);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.36)';
          rr(ctx, x + 20, 113 + k * 62, 96, 5, 2.5);
          ctx.fill();
          rr(ctx, x + 20, 123 + k * 62, 68, 5, 2.5);
          ctx.fill();
        }
      }
      break;
    }
    case 'devops': {
      screenBase(ctx, W, H, a, 'deploy — production');
      ctx.font = "500 15px 'JetBrains Mono', monospace";
      const lines: [string, string][] = [
        ['$ nexus ci --branch main', 'rgba(200,220,240,0.75)'],
        ['✓ lint · typecheck · unit tests', '#34d399'],
        ['✓ build image  ghcr.io/lumen/api', '#34d399'],
        ['✓ push + scan vulnerabilities 0', '#34d399'],
        ['➜ deploying to cloud run…', a],
        ['✓ healthy · latency 84ms', '#34d399'],
      ];
      lines.forEach(([text, col], i) => {
        ctx.fillStyle = col;
        ctx.fillText(text, 26, 70 + i * 29);
      });
      // Pipeline stages
      for (let i = 0; i < 5; i++) {
        const x = 24 + i * 94;
        ctx.fillStyle = i < 4 ? a : 'rgba(255,255,255,0.16)';
        rr(ctx, x, 258, 78, 36, 10);
        ctx.fill();
        ctx.fillStyle = i < 4 ? '#08111b' : 'rgba(255,255,255,0.45)';
        ctx.font = "700 12px 'JetBrains Mono', monospace";
        ctx.fillText(['CI', 'TEST', 'BUILD', 'SCAN', 'DEPLOY'][i], x + 13, 277);
      }
      break;
    }
    case 'business-po': {
      screenBase(ctx, W, H, a, 'business-spec.md');
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      rr(ctx, 24, 52, 286, 250, 12);
      ctx.fill();
      ctx.fillStyle = '#0f1c28';
      ctx.font = "800 22px 'Space Grotesk', sans-serif";
      ctx.fillText('Lumen Business Case', 42, 86);
      ctx.fillStyle = '#64748b';
      rr(ctx, 42, 104, 160, 6, 3);
      ctx.fill();
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = i === 0 ? '#84cc16' : '#cbd5e1';
        rr(ctx, 42, 128 + i * 19, [210, 180, 230, 150, 200, 170, 120][i], 6, 3);
        ctx.fill();
      }
      // Growth chart card
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      rr(ctx, 326, 52, 168, 250, 12);
      ctx.fill();
      ctx.fillStyle = a;
      ctx.font = "700 13px 'JetBrains Mono', monospace";
      ctx.fillText('RETENTION ↑', 342, 76);
      const bars = [52, 78, 66, 108, 134, 162];
      bars.forEach((h, i) => {
        const grad = ctx.createLinearGradient(0, 276 - h, 0, 276);
        grad.addColorStop(0, a);
        grad.addColorStop(1, 'rgba(163, 230, 53, 0.25)');
        ctx.fillStyle = grad;
        rr(ctx, 342 + i * 24, 276 - h, 16, h, 5);
        ctx.fill();
      });
      break;
    }
    case 'whitehat': {
      screenBase(ctx, W, H, a, 'root@nexus:~ — audit');
      ctx.font = "500 15px 'JetBrains Mono', monospace";
      const lines: [string, string][] = [
        ['$ recon --scope localhost:3000', 'rgba(220,230,245,0.72)'],
        ['→ mapping routes · sessions · inputs', 'rgba(220,230,245,0.55)'],
        ['$ probe authz --role user', '#fda4af'],
        ['! finding  HIGH  IDOR /api/habits/:id', '#f43f5e'],
        ['! finding  MED   missing rate limit', '#fbbf24'],
        ['$ writing docs/security/findings.md', 'rgba(220,230,245,0.72)'],
      ];
      lines.forEach(([text, col], i) => {
        ctx.fillStyle = col;
        ctx.fillText(text, 26, 70 + i * 29);
      });
      // Shield
      ctx.save();
      ctx.translate(428, 236);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
      ctx.strokeStyle = a;
      ctx.lineWidth = 4;
      rr(ctx, -44, -48, 88, 100, 16);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = a;
      ctx.font = "700 11px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.fillText('LOCAL ONLY', 428, 300);
      ctx.textAlign = 'left';
      break;
    }
    case 'game-designer': {
      screenBase(ctx, W, H, a, 'World Builder — Level_01');
      // Grid floor
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.18)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(30 + i * 40, 60);
        ctx.lineTo(256 + (i - 6) * 70, 310);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 260 - i * 18);
        ctx.lineTo(512, 260 - i * 18 + 80);
        ctx.stroke();
      }
      // Low-poly terrain
      const drawPoly = (pts: number[][], fill: string, stroke: string) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.stroke();
      };
      drawPoly([[84, 248], [170, 136], [262, 240]], 'rgba(45, 212, 191, 0.55)', '#99f6e4');
      drawPoly([[170, 136], [232, 206], [262, 240]], 'rgba(20, 184, 166, 0.5)', '#5eead4');
      drawPoly([[236, 250], [332, 162], [420, 246]], 'rgba(56, 189, 248, 0.45)', '#bae6fd');
      drawPoly([[332, 162], [382, 222], [420, 246]], 'rgba(14, 116, 144, 0.6)', '#7dd3fc');
      // Isometric crystal / character
      drawPoly([[382, 82], [430, 104], [430, 156], [382, 178], [334, 156], [334, 104]], 'rgba(250, 204, 21, 0.75)', '#fef08a');
      drawPoly([[382, 82], [430, 104], [382, 128], [334, 104]], 'rgba(253, 224, 71, 0.9)', '#fef9c3');
      drawPoly([[334, 104], [382, 128], [382, 178], [334, 156]], 'rgba(234, 179, 8, 0.8)', '#fde047');
      // Stats HUD
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      rr(ctx, 18, 262, 178, 42, 10);
      ctx.fill();
      ctx.fillStyle = '#99f6e4';
      ctx.font = "600 12px 'JetBrains Mono', monospace";
      ctx.fillText('MESHES 14 · RIGS 3', 30, 284);
      break;
    }
    case 'composer': {
      screenBase(ctx, W, H, a, 'Score — “First Light” · 92bpm');
      // Timeline lanes
      for (let lane = 0; lane < 4; lane++) {
        ctx.fillStyle = lane % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.05)';
        rr(ctx, 20, 54 + lane * 46, 472, 38, 8);
        ctx.fill();
      }
      // Clips
      const clips: [number, number, number, string][] = [
        [0, 30, 170, 'rgba(232, 121, 249, 0.55)'],
        [1, 190, 220, 'rgba(56, 189, 248, 0.45)'],
        [2, 60, 300, 'rgba(251, 191, 36, 0.45)'],
        [3, 16, 390, 'rgba(52, 211, 153, 0.4)'],
      ];
      clips.forEach(([lane, x, w, col]) => {
        ctx.fillStyle = col;
        rr(ctx, 26 + x, 60 + lane * 46, w, 26, 7);
        ctx.fill();
      });
      // Waveform
      const rand = mulberry32(42);
      for (let i = 0; i < 76; i++) {
        const h = 6 + rand() * 44 * Math.sin((i / 76) * Math.PI);
        const grad = ctx.createLinearGradient(0, 290 - h / 2, 0, 290 + h / 2);
        grad.addColorStop(0, '#e879f9');
        grad.addColorStop(1, '#fbbf24');
        ctx.fillStyle = grad;
        rr(ctx, 28 + i * 6, 290 - h / 2, 3.5, h, 1.8);
        ctx.fill();
      }
      // Playhead
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(248, 46, 2, 250);
      ctx.beginPath();
      ctx.arc(249, 46, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      screenBase(ctx, W, H, a, 'Nexus');
      drawCodeLines(ctx, 30, 70, 9, a, 5, 440);
    }
  }
  return finishTexture(canvas, { aniso: 4 });
}

/* ------------------------------ extras ------------------------------ */

export function makeVendingTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(512, 96);
  ctx.fillStyle = '#12313a';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#5eead4';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 80);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "700 34px 'Space Grotesk', 'Segoe UI', sans-serif";
  ctx.fillStyle = '#eafffb';
  ctx.fillText('TEA · SNACKS · DRINKS', 256, 50);
  ctx.fillStyle = '#ffb066';
  ctx.beginPath();
  ctx.arc(34, 48, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(478, 48, 7, 0, Math.PI * 2);
  ctx.fill();
  return finishTexture(canvas, { aniso: 4 });
}

export function makeStickyLabelTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const { canvas, ctx } = canvas2d(256, 96);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "700 44px 'Space Grotesk', 'Segoe UI', sans-serif";
  ctx.fillStyle = fg;
  ctx.fillText(text, 128, 52);
  return finishTexture(canvas, { aniso: 4 });
}

/** Soft radial blob used as cheap contact shadow / ambient occlusion under furniture. */
export const softShadowTexture = shared(() => {
  const { canvas, ctx } = canvas2d(256, 256);
  const g = ctx.createRadialGradient(128, 128, 8, 128, 128, 126);
  g.addColorStop(0, 'rgba(22, 16, 11, 0.72)');
  g.addColorStop(0.45, 'rgba(22, 16, 11, 0.38)');
  g.addColorStop(0.78, 'rgba(22, 16, 11, 0.1)');
  g.addColorStop(1, 'rgba(22, 16, 11, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return finishTexture(canvas, { srgb: false, aniso: 2 });
});

export const keyboardTexture = shared(() => {
  const W = 256;
  const H = 84;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#2b3742';
  ctx.fillRect(0, 0, W, H);
  const rows = 4;
  const cols = 13;
  const padX = 7;
  const padY = 7;
  const gap = 3;
  const kw = (W - padX * 2 - gap * (cols - 1)) / cols;
  const kh = (H - padY * 2 - gap * (rows - 1)) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      let x = padX + c * (kw + gap);
      let w = kw;
      if (r === rows - 1 && c === 3) {
        w = kw * 4 + gap * 3;
      }
      if (r === rows - 1 && c > 3 && c < 8) continue;
      ctx.fillStyle = r === 0 ? '#3a4855' : '#43515e';
      rr(ctx, x, padY + r * (kh + gap), w, kh, 2.5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.32)';
      ctx.fillRect(x + 3, padY + r * (kh + gap) + 3, Math.max(2, w - 6), 1.6);
    }
  }
  // Slight role-agnostic accent bar
  ctx.fillStyle = 'rgba(94, 234, 212, 0.55)';
  rr(ctx, W - 20, H - 11, 12, 3, 1.5);
  ctx.fill();
  return finishTexture(canvas, { aniso: 4 });
});

export function makeMiniTerminalTexture(accent = '#f43f5e'): THREE.CanvasTexture {
  const W = 200;
  const H = 320;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#070d14';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 0, W, 26);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(15, 13, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(230,240,250,0.7)';
  ctx.font = "600 11px 'JetBrains Mono', monospace";
  ctx.textBaseline = 'middle';
  ctx.fillText('nexus-sec — tail -f', 28, 13);
  ctx.font = "500 12px 'JetBrains Mono', monospace";
  const palette = [accent, '#fda4af', '#fbbf24', '#7dd3fc', '#a7f3d0', 'rgba(200,215,230,0.6)'];
  const rand = mulberry32(77);
  for (let i = 0; i < 18; i++) {
    const y = 44 + i * 14.5;
    ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
    const w = 50 + rand() * 108;
    rr(ctx, 14, y, w, 5, 2.5);
    ctx.fill();
  }
  // hex stream blocks
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      ctx.fillStyle = `rgba(244, 63, 94, ${0.12 + rand() * 0.32})`;
      ctx.fillRect(128 + c * 9, 212 + r * 14, 5, 7);
    }
  }
  return finishTexture(canvas, { aniso: 4 });
}

export function makePinboardTexture(accent: string): THREE.CanvasTexture {
  const W = 256;
  const H = 160;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#efe8db';
  ctx.fillRect(0, 0, W, H);
  // pinned notes
  ctx.save();
  ctx.translate(58, 62);
  ctx.rotate(-0.06);
  ctx.fillStyle = accent;
  ctx.fillRect(-34, -28, 68, 56);
  ctx.fillStyle = 'rgba(15, 25, 35, 0.5)';
  rr(ctx, -24, -12, 46, 5, 2.5);
  ctx.fill();
  rr(ctx, -24, 2, 34, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = '#e11d48';
  ctx.beginPath();
  ctx.arc(0, -24, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(176, 84);
  ctx.rotate(0.08);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(-44, -34, 88, 68);
  ctx.fillStyle = 'rgba(15, 25, 35, 0.45)';
  rr(ctx, -30, -16, 58, 5, 2.5);
  ctx.fill();
  rr(ctx, -30, 0, 44, 5, 2.5);
  ctx.fill();
  rr(ctx, -30, 16, 50, 5, 2.5);
  ctx.fill();
  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.arc(0, -28, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return finishTexture(canvas, { aniso: 4 });
}

/** Woven round rug: concentric bands of two colours on a neutral ground. */
export function makeRoundRugTexture(a: string, b: string): THREE.CanvasTexture {
  const S = 512;
  const { canvas, ctx } = canvas2d(S, S);
  const ring = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, (r * S) / 2, 0, Math.PI * 2);
    ctx.fill();
  };
  ring(1.5, a);
  ring(0.94, b);
  ring(0.8, a);
  ring(0.77, b);
  ring(0.4, a);
  ring(0.37, b);
  const rand = mulberry32(77);
  ctx.globalAlpha = 0.05;
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#3a2c1e';
    ctx.fillRect(rand() * S, rand() * S, 3, 1.4);
  }
  ctx.globalAlpha = 1;
  return finishTexture(canvas);
}

/** Abstract framed prints for the walls. */
export function makePosterTexture(art: number): THREE.CanvasTexture {
  const [W, H] = [360, 480];
  const { canvas, ctx } = canvas2d(W, H);
  const pal = ['#d9855d', '#1f6f78', '#e2b04a', '#24313c', '#f0c9b0'];
  ctx.fillStyle = '#f8f2e7';
  ctx.fillRect(0, 0, W, H);
  const disc = (x: number, y: number, r: number, c: string, from = 0, to = Math.PI * 2) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x, y, r, from, to);
    ctx.fill();
  };
  if (art % 3 === 0) {
    disc(W * 0.62, H * 0.3, 74, pal[(art + 2) % 5]);
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = pal[(art + i + 3) % 5];
      ctx.beginPath();
      ctx.moveTo(0, H * (0.52 + i * 0.12));
      ctx.bezierCurveTo(W * 0.3, H * (0.38 + i * 0.13), W * 0.6, H * (0.68 + i * 0.1), W, H * (0.5 + i * 0.13));
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.fill();
    }
  } else if (art % 3 === 1) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 3; x++) {
        const k = (x * 2 + y * 3 + art) % 5;
        disc(66 + x * 114, 72 + y * 112, 48, pal[k], (k * Math.PI) / 2, (k * Math.PI) / 2 + Math.PI);
        disc(66 + x * 114, 72 + y * 112, 20, pal[(k + 2) % 5]);
      }
    }
  } else {
    ctx.strokeStyle = pal[1];
    ctx.lineWidth = 9;
    for (let r = 28; r < 330; r += 27) {
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.96, r, Math.PI, Math.PI * 2);
      ctx.strokeStyle = pal[Math.floor(r / 27) % 5];
      ctx.stroke();
    }
    disc(W * 0.5, H * 0.17, 40, pal[2]);
  }
  return finishTexture(canvas);
}

/* ==========================================================================
   Lights-off mode, kitchen, game lounge & arcade textures
   ========================================================================== */

/** Additive white radial glow used for monitor halos at night. */
export const glowTexture = shared(() => {
  const { canvas, ctx } = canvas2d(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 63);
  g.addColorStop(0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.72, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finishTexture(canvas, { srgb: false, aniso: 2 });
});

/** Night city view for the office windows when the lights are off. */
export function makeNightWindowTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 384;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = mulberry32(4242);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#040817');
  sky.addColorStop(0.45, '#0b1630');
  sky.addColorStop(0.8, '#142342');
  sky.addColorStop(1, '#1d2f4f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(210,228,255,${0.25 + rand() * 0.6})`;
    const r = rand() > 0.85 ? 1.6 : 0.9;
    ctx.beginPath();
    ctx.arc(rand() * W, rand() * H * 0.55, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const moon = ctx.createRadialGradient(392, 78, 4, 392, 78, 70);
  moon.addColorStop(0, 'rgba(214,228,255,0.55)');
  moon.addColorStop(0.35, 'rgba(180,205,255,0.16)');
  moon.addColorStop(1, 'rgba(180,205,255,0)');
  ctx.fillStyle = moon;
  ctx.fillRect(300, 0, 200, 170);
  ctx.fillStyle = '#e6eeff';
  ctx.beginPath();
  ctx.arc(392, 78, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0b1630';
  ctx.beginPath();
  ctx.arc(403, 70, 22, 0, Math.PI * 2);
  ctx.fill();
  const drawSkyline = (baseY: number, color: string, minH: number, maxH: number, winChance: number) => {
    ctx.fillStyle = color;
    for (let x = -10; x < W; ) {
      const w = 22 + rand() * 36;
      const h = minH + rand() * (maxH - minH);
      ctx.fillRect(x, baseY - h, w, h + 80);
      for (let wy = baseY - h + 10; wy < baseY - 8; wy += 13) {
        for (let wx = x + 5; wx < x + w - 6; wx += 9) {
          if (rand() < winChance) {
            ctx.fillStyle = rand() > 0.35 ? 'rgba(255,214,130,0.92)' : 'rgba(140,220,255,0.85)';
            ctx.fillRect(wx, wy, 4, 6);
            ctx.fillStyle = color;
          }
        }
      }
      x += w + 4 + rand() * 5;
    }
  };
  drawSkyline(H * 0.86, '#0d1830', 50, 130, 0.16);
  drawSkyline(H * 0.99, '#070f20', 70, 180, 0.3);
  const glow = ctx.createLinearGradient(0, H * 0.78, 0, H);
  glow.addColorStop(0, 'rgba(255,176,102,0)');
  glow.addColorStop(1, 'rgba(255,176,102,0.26)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, H * 0.78, W, H * 0.22);
  return finishTexture(canvas);
}

/** White subway-tile backsplash for the kitchen. */
export function makeKitchenTileTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 512;
  const { canvas, ctx } = canvas2d(W, H);
  ctx.fillStyle = '#d8d2c6';
  ctx.fillRect(0, 0, W, H);
  const cols = 4;
  const rows = 10;
  const tw = W / cols;
  const th = H / rows;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? -tw / 2 : 0;
    for (let c = -1; c <= cols; c++) {
      const x = c * tw + off + 3;
      const y = r * th + 3;
      const g = ctx.createLinearGradient(x, y, x, y + th - 6);
      g.addColorStop(0, '#fffdf7');
      g.addColorStop(1, '#efe9dc');
      ctx.fillStyle = g;
      rr(ctx, x, y, tw - 6, th - 6, 6);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillRect(x + 8, y + 4, tw - 24, 3);
    }
  }
  return finishTexture(canvas);
}

/** Arcade cabinet marquee: neon NEXUS ARCADE sign. */
export function makeArcadeMarqueeTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 128;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = mulberry32(77);
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#1b0b3a');
  bg.addColorStop(0.5, '#3b0f5c');
  bg.addColorStop(1, '#0b1f4a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.5})`;
    ctx.fillRect(rand() * W, rand() * H, 2, 2);
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = "800 54px 'Space Grotesk', 'Segoe UI', sans-serif";
  ctx.shadowColor = '#ff4fd8';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffe3fb';
  ctx.fillText('NEXUS ARCADE', W / 2, H / 2 + 2);
  ctx.shadowColor = '#38bdf8';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#9be7ff';
  ctx.font = "700 15px 'JetBrains Mono', monospace";
  ctx.fillText('INSERT COIN · 1UP · HI-SCORE', W / 2, H - 14);
  ctx.shadowBlur = 0;
  return finishTexture(canvas);
}

/** Pixel-art space shooter screen for the arcade cabinet. */
export function makeArcadeScreenTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 192;
  const { canvas, ctx } = canvas2d(W, H);
  const rand = mulberry32(909);
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 46; i++) {
    ctx.fillStyle = `rgba(140,180,255,${0.25 + rand() * 0.55})`;
    ctx.fillRect(Math.floor(rand() * W), Math.floor(rand() * H), 2, 2);
  }
  const colors = ['#ff4fd8', '#38bdf8', '#facc15', '#4ade80'];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 7; c++) {
      const x = 26 + c * 30;
      const y = 34 + r * 22;
      ctx.fillStyle = colors[r];
      ctx.fillRect(x + 4, y, 12, 6);
      ctx.fillRect(x, y + 6, 20, 6);
      ctx.fillRect(x + 2, y + 12, 4, 4);
      ctx.fillRect(x + 14, y + 12, 4, 4);
      ctx.fillStyle = '#05060f';
      ctx.fillRect(x + 5, y + 5, 3, 3);
      ctx.fillRect(x + 12, y + 5, 3, 3);
    }
  }
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(112, 164, 32, 6);
  ctx.fillRect(120, 156, 16, 8);
  ctx.fillRect(126, 148, 4, 10);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(114, 168, 5, 10);
  ctx.fillRect(137, 168, 5, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(127, 96, 3, 18);
  ctx.font = "700 13px 'JetBrains Mono', monospace";
  ctx.fillStyle = '#fef08a';
  ctx.fillText('SCORE 0420', 10, 16);
  ctx.fillStyle = '#fb7185';
  ctx.fillText('HI 9999', 172, 16);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(108 + i * 14, 10, 8, 8);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  return finishTexture(canvas);
}

/** Colorful side-scrolling platformer screen for the game lounge TV. */
export function makeTvGameTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 288;
  const { canvas, ctx } = canvas2d(W, H);
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2a1d7a');
  sky.addColorStop(0.5, '#7c3aed');
  sky.addColorStop(0.82, '#fb7185');
  sky.addColorStop(1, '#fdba74');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const sun = ctx.createLinearGradient(0, 70, 0, 190);
  sun.addColorStop(0, '#fef08a');
  sun.addColorStop(0.55, '#fb923c');
  sun.addColorStop(1, '#ec4899');
  ctx.fillStyle = sun;
  ctx.beginPath();
  ctx.arc(360, 146, 78, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(124,58,237,0.55)';
  for (let y = 122; y < 220; y += 13) ctx.fillRect(280, y, 160, 4);
  ctx.fillStyle = '#3b1d6e';
  ctx.beginPath();
  ctx.moveTo(0, 210);
  for (let x = 0; x <= W; x += 32) ctx.lineTo(x, 172 + Math.sin(x * 0.035) * 26 + Math.sin(x * 0.09) * 8);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.fill();
  const floorY = 214;
  const ground = ctx.createLinearGradient(0, floorY, 0, H);
  ground.addColorStop(0, '#1e1b4b');
  ground.addColorStop(1, '#0f0a24');
  ctx.fillStyle = ground;
  ctx.fillRect(0, floorY, W, H - floorY);
  ctx.strokeStyle = 'rgba(94,234,212,0.55)';
  ctx.lineWidth = 2;
  for (let x = -40; x < W + 80; x += 44) {
    ctx.beginPath();
    ctx.moveTo(x, floorY);
    ctx.lineTo(x - 36, H);
    ctx.stroke();
  }
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, floorY + i * 18 + 4);
    ctx.lineTo(W, floorY + i * 18 + 4);
    ctx.stroke();
  }
  const platforms: Array<[number, number, number, number, string]> = [
    [24, 196, 128, 16, '#fbbf24'],
    [188, 160, 104, 14, '#38bdf8'],
    [330, 204, 134, 16, '#f472b6'],
  ];
  for (const [x, y, w, h, c] of platforms) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x, y, w, 4);
  }
  for (const [x, y] of [[86, 160], [112, 160], [230, 122], [264, 122], [392, 164], [430, 164]]) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(x - 2, y - 5, 4, 10);
  }
  const hx = 70;
  const hy = 162;
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(hx + 6, hy, 20, 8);
  ctx.fillStyle = '#fde68a';
  ctx.fillRect(hx + 8, hy + 8, 16, 12);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(hx + 2, hy + 20, 28, 16);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(hx + 6, hy + 36, 8, 12);
  ctx.fillRect(hx + 18, hy + 36, 8, 12);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(hx + 24, hy + 24, 10, 5);
  ctx.fillStyle = '#a3e635';
  ctx.beginPath();
  ctx.arc(446, 196, 14, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(432, 196, 28, 8);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(440, 186, 4, 5);
  ctx.fillRect(450, 186, 4, 5);
  ctx.fillStyle = 'rgba(2,6,23,0.55)';
  ctx.fillRect(0, 0, W, 34);
  ctx.font = "700 17px 'JetBrains Mono', monospace";
  ctx.fillStyle = '#fef08a';
  ctx.fillText('SCORE 0420', 14, 23);
  ctx.fillStyle = '#f8fafc';
  ctx.fillText('WORLD 1-1', 200, 23);
  ctx.fillStyle = '#fb7185';
  ctx.fillText('♥ ♥ ♥', 416, 23);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  return finishTexture(canvas);
}
