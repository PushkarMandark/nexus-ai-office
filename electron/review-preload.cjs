// Preload for Nexus's dedicated UI Review window.
// Injects an isolated (Shadow DOM) visual-feedback overlay into whatever local app is loaded.
const { ipcRenderer } = require('electron');

const arg = process.argv.find((a) => a.startsWith('--nexus-review-config='));
let config = {};
try {
  config = JSON.parse(decodeURIComponent(arg.slice(arg.indexOf('=') + 1)));
} catch {
  config = {};
}

function boot() {
  if (!document.documentElement || document.getElementById('nexus-review-host')) return;

  const agentName = config.agentName || 'Frontend Developer';
  const agentFirst = agentName.split(' ')[0] || agentName;
  const targetUrl = config.targetUrl || location.href;

  const host = document.createElement('div');
  host.id = 'nexus-review-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      .layer { position: absolute; inset: 0; pointer-events: auto; cursor: crosshair; background: rgba(8, 14, 22, 0.05); }
      .toolbar {
        position: absolute; top: 12px; left: 50%; transform: translateX(-50%);
        display: flex; align-items: center; gap: 10px; padding: 8px 9px 8px 12px;
        max-width: calc(100vw - 24px); border-radius: 14px;
        background: rgba(9, 16, 25, 0.95); border: 1px solid rgba(255, 255, 255, 0.14);
        box-shadow: 0 14px 36px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);
        color: #f2f6fa; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; pointer-events: auto;
        z-index: 6;
      }
      .brand { width: 28px; height: 28px; border-radius: 9px; background: linear-gradient(145deg, #ffb066, #ff7a59); display: grid; place-items: center; flex-shrink: 0; }
      .brand svg { width: 18px; height: 18px; }
      .ctx { display: flex; flex-direction: column; min-width: 0; max-width: 42vw; }
      .ctx strong { font-size: 12px; font-weight: 650; letter-spacing: -0.01em; white-space: nowrap; }
      .ctx span { font-size: 10px; color: #8fa5ba; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 42vw; }
      .tb-btn {
        height: 30px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.05); color: #d7e3ee; font: 600 11px 'Inter', 'Segoe UI', system-ui, sans-serif;
        cursor: pointer; white-space: nowrap; flex-shrink: 0;
      }
      .tb-btn:hover { background: rgba(255, 255, 255, 0.12); color: #fff; }
      .hint {
        position: absolute; top: 72px; left: 50%; transform: translateX(-50%); pointer-events: none;
        display: flex; align-items: center; gap: 7px; padding: 7px 13px; border-radius: 99px;
        background: rgba(9, 16, 25, 0.9); border: 1px solid rgba(255, 255, 255, 0.12);
        color: #e3edf6; font: 550 12px 'Inter', 'Segoe UI', system-ui, sans-serif; white-space: nowrap;
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.28); z-index: 5;
      }
      .hint kbd { font: 600 10px 'JetBrains Mono', Consolas, monospace; padding: 2px 5px; border-radius: 5px; background: rgba(255, 176, 102, 0.16); color: #ffd0a3; }
      .selection {
        position: absolute; display: none; pointer-events: none; border: 2px solid #ffb066; border-radius: 4px;
        background: rgba(255, 176, 102, 0.14); box-shadow: 0 0 0 9999px rgba(6, 12, 19, 0.26), 0 0 0 1px rgba(255, 255, 255, 0.35) inset;
        z-index: 4;
      }
      .selection-label {
        position: absolute; left: -2px; bottom: 100%; margin-bottom: 5px; padding: 3px 7px; border-radius: 6px;
        background: #ffb066; color: #1c1109; font: 700 10px 'JetBrains Mono', Consolas, monospace; white-space: nowrap;
      }
      .composer {
        position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%);
        width: min(590px, calc(100vw - 24px)); display: none; flex-direction: column; gap: 8px;
        padding: 11px 12px 11px; border-radius: 16px; background: rgba(9, 16, 25, 0.96);
        border: 1px solid rgba(255, 255, 255, 0.14); box-shadow: 0 18px 46px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08);
        color: #f2f6fa; font-family: 'Inter', 'Segoe UI', system-ui, sans-serif; pointer-events: auto; z-index: 6;
      }
      .sel-info { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 10.5px; color: #b9c9da; }
      .sel-dot { width: 7px; height: 7px; border-radius: 50%; background: #ffb066; box-shadow: 0 0 0 3px rgba(255, 176, 102, 0.18); flex-shrink: 0; }
      .sel-text { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sel-text code { font-family: 'JetBrains Mono', Consolas, monospace; font-size: 10px; color: #ffd0a3; background: rgba(255, 255, 255, 0.07); padding: 1px 5px; border-radius: 4px; }
      .link-btn { background: none; border: 0; padding: 0; color: #8fb3d9; font: 600 10.5px 'Inter', 'Segoe UI', system-ui, sans-serif; cursor: pointer; flex-shrink: 0; }
      .link-btn:hover { color: #fff; text-decoration: underline; }
      textarea {
        width: 100%; min-height: 62px; max-height: 160px; resize: vertical; padding: 9px 10px; border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.13); background: #0b1622; color: #eef4fa;
        font: 500 12.5px/1.5 'Inter', 'Segoe UI', system-ui, sans-serif; outline: none;
      }
      textarea::placeholder { color: #64798e; }
      textarea:focus { border-color: rgba(255, 176, 102, 0.65); box-shadow: 0 0 0 3px rgba(255, 176, 102, 0.11); }
      .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
      .status { font-size: 10px; color: #7c91a6; min-width: 0; line-height: 1.35; }
      .status.error { color: #fda4af; font-size: 10.5px; }
      .status.ok { color: #8ff0ca; font-size: 11.5px; font-weight: 550; }
      .btns { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
      .btn {
        height: 34px; padding: 0 12px; border-radius: 10px; border: 1px solid transparent; cursor: pointer;
        font: 600 11.5px 'Inter', 'Segoe UI', system-ui, sans-serif; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
      }
      .btn.ghost { background: rgba(255, 255, 255, 0.045); border-color: rgba(255, 255, 255, 0.11); color: #cfdbe7; }
      .btn.ghost:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }
      .btn.primary { background: linear-gradient(145deg, #ffb768, #ff7a59); color: #1b1008; box-shadow: 0 5px 16px rgba(255, 122, 89, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.35); }
      .btn.primary:hover:not(:disabled) { filter: brightness(1.07); }
      .btn:disabled { opacity: 0.4; cursor: not-allowed; box-shadow: none; }
      .success { display: flex; align-items: center; gap: 10px; }
      .success-icon { width: 30px; height: 30px; border-radius: 9px; background: rgba(52, 211, 153, 0.14); border: 1px solid rgba(52, 211, 153, 0.25); color: #8ff0ca; display: grid; place-items: center; flex-shrink: 0; }
      .success strong { display: block; font-size: 12px; font-weight: 650; color: #eff7fc; }
      .success small { display: block; font-size: 10.5px; color: #93a8bc; margin-top: 1px; }
    </style>
    <div class="layer" id="layer"></div>
    <div class="selection" id="selection"><span class="selection-label" id="selLabel"></span></div>
    <div class="toolbar">
      <span class="brand" aria-hidden="true">
        <svg viewBox="0 0 64 64" fill="none"><path d="M32 7 54 19.5v25L32 57 10 44.5v-25L32 7Z" stroke="#1b1008" stroke-width="5" stroke-linejoin="round"/><path d="M32 32 54 19.5M32 32 10 19.5M32 32v25" stroke="#1b1008" stroke-width="5" stroke-linejoin="round"/><circle cx="32" cy="32" r="5" fill="#0f766e"/></svg>
      </span>
      <div class="ctx"><strong>Nexus UI Review → ${escapeHtml(agentName)}</strong><span title="${escapeAttr(targetUrl)}">${escapeHtml(targetUrl)}</span></div>
      <button class="tb-btn" id="reloadBtn" type="button">Reload</button>
      <button class="tb-btn" id="closeBtn" type="button">Close</button>
    </div>
    <div class="hint" id="hint"><kbd>Drag</kbd> a box around the UI issue — or <kbd>Click</kbd> an element to mark it</div>
    <div class="composer" id="composer">
      <div class="sel-info">
        <span class="sel-dot"></span>
        <span class="sel-text" id="selText"></span>
        <button class="link-btn" id="clearBtn" type="button">Clear mark</button>
      </div>
      <textarea id="desc" maxlength="4000" placeholder="What is wrong here / what should it look like? Describe the issue for ${escapeAttr(agentFirst)}…"></textarea>
      <div class="row">
        <span class="status" id="status">${config.context ? 'Your chat note will be attached automatically.' : 'The annotated screenshot + selected element details are sent with this note.'}</span>
        <div class="btns">
          <button class="btn ghost" id="cancelBtn" type="button">Cancel</button>
          <button class="btn primary" id="sendBtn" type="button" disabled>Send to ${escapeHtml(agentFirst)}</button>
        </div>
      </div>
    </div>
  `;

  document.documentElement.appendChild(host);
  window.__nexusReviewHost = host;

  const $ = (id) => shadow.getElementById(id);
  const layer = $('layer');
  const selection = $('selection');
  const selLabel = $('selLabel');
  const composer = $('composer');
  const hint = $('hint');
  const desc = $('desc');
  const statusEl = $('status');
  const sendBtn = $('sendBtn');
  const selText = $('selText');

  let drag = null;
  let rect = null;
  let elementMeta = null;
  let selector = '';
  let sent = false;

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function escapeAttr(s) {
    return escapeHtml(s).replace(/\n/g, ' ');
  }

  function normRect(x1, y1, x2, y2) {
    const left = Math.max(0, Math.min(x1, x2));
    const top = Math.max(0, Math.min(y1, y2));
    const right = Math.min(window.innerWidth, Math.max(x1, x2));
    const bottom = Math.min(window.innerHeight, Math.max(y1, y2));
    return { x: left, y: top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }

  function showRect(r, label) {
    selection.style.display = 'block';
    selection.style.left = `${r.x}px`;
    selection.style.top = `${r.y}px`;
    selection.style.width = `${r.width}px`;
    selection.style.height = `${r.height}px`;
    selLabel.style.display = label ? 'block' : 'none';
    if (label) selLabel.textContent = label;
  }

  function elementAt(x, y) {
    const prev = layer.style.pointerEvents;
    layer.style.pointerEvents = 'none';
    let el = null;
    try {
      el = document.elementFromPoint(x, y);
    } catch {
      el = null;
    }
    layer.style.pointerEvents = prev || 'auto';
    if (el && el.closest && el.closest('#nexus-review-host')) return null;
    return el;
  }

  function cssSelector(el) {
    if (!el || !el.tagName) return '';
    if (el.id) return `${el.tagName.toLowerCase()}#${String(el.id).replace(/[^A-Za-z0-9_-]/g, '\\$&')}`;
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.nodeType === 1 && node !== document.body && node !== document.documentElement && depth < 6) {
      const tag = node.tagName.toLowerCase();
      const classes = typeof node.className === 'string'
        ? node.className.split(/\s+/).filter((c) => c && !/^(active|selected|open|hover|focus|show|hidden|ng-|css-|sc-)/i.test(c)).slice(0, 2)
        : [];
      let part = tag + classes.map((c) => `.${c.replace(/[^A-Za-z0-9_-]/g, '\\$&')}`).join('');
      const parent = node.parentElement;
      if (parent) {
        const same = Array.from(parent.children).filter((c) => c.tagName === node.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`;
      }
      parts.unshift(part);
      if (node.id) {
        parts[0] = `${tag}#${node.id}`;
        break;
      }
      node = parent;
      depth += 1;
    }
    return parts.join(' > ');
  }

  function describeElement(el) {
    if (!el || !el.tagName) return null;
    const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    return {
      tagName: el.tagName,
      id: el.id || '',
      className: typeof el.className === 'string' ? el.className.slice(0, 160) : '',
      role: el.getAttribute('role') || '',
      ariaLabel: el.getAttribute('aria-label') || '',
      textSnippet: text,
      outerHTML: el.outerHTML ? el.outerHTML.slice(0, 1200) : '',
    };
  }

  function updateSend() {
    sendBtn.disabled = sent || desc.value.trim().length < 3 || !rect;
  }

  function resetSelection() {
    drag = null;
    rect = null;
    elementMeta = null;
    selector = '';
    selection.style.display = 'none';
    composer.style.display = 'none';
    hint.style.display = 'flex';
    desc.value = '';
    sent = false;
    statusEl.textContent = config.context ? 'Your chat note will be attached automatically.' : 'The annotated screenshot + selected element details are sent with this note.';
    statusEl.className = 'status';
    sendBtn.disabled = true;
  }

  function finalizeSelection(r, clickPoint) {
    if (!r || r.width < 6 || r.height < 6) {
      resetSelection();
      return;
    }
    rect = { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    const cx = clickPoint ? clickPoint.x : rect.x + rect.width / 2;
    const cy = clickPoint ? clickPoint.y : rect.y + rect.height / 2;
    const el = elementAt(cx, cy) || elementAt(rect.x + rect.width / 2, rect.y + rect.height / 2);
    elementMeta = describeElement(el);
    selector = cssSelector(el);
    sent = false;
    showRect(rect, `Marked · ${rect.width}×${rect.height}`);
    hint.style.display = 'none';
    composer.style.display = 'flex';
    const tag = elementMeta ? `<${elementMeta.tagName.toLowerCase()}>` : 'region';
    selText.innerHTML = `Marked ${rect.width} × ${rect.height} px · <code>${escapeHtml(selector || tag)}</code> <button class="link-btn" id="pickAgain" type="button" style="margin-left:6px">re-pick</button>`;
    const again = shadow.getElementById('pickAgain');
    if (again) again.addEventListener('click', resetSelection);
    desc.focus();
    updateSend();
  }

  layer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || sent) return;
    e.preventDefault();
    try {
      layer.setPointerCapture(e.pointerId);
    } catch { /* ignore */ }
    drag = { startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false };
    rect = null;
    composer.style.display = 'none';
    hint.style.display = 'none';
    selection.style.display = 'none';
  });

  layer.addEventListener('pointermove', (e) => {
    if (!drag) return;
    e.preventDefault();
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (Math.abs(drag.x - drag.startX) > 4 || Math.abs(drag.y - drag.startY) > 4) drag.moved = true;
    const r = normRect(drag.startX, drag.startY, drag.x, drag.y);
    if (drag.moved) showRect(r, `${Math.round(r.width)} × ${Math.round(r.height)}`);
  });

  const finishPointer = (e) => {
    if (!drag) return;
    e.preventDefault();
    const d = drag;
    drag = null;
    try {
      layer.releasePointerCapture(e.pointerId);
    } catch { /* ignore */ }
    const r = normRect(d.startX, d.startY, d.x, d.y);
    if (d.moved && r.width >= 10 && r.height >= 10) {
      finalizeSelection(r, null);
      return;
    }
    // Simple click: mark the element under the pointer (with a little padding).
    const el = elementAt(e.clientX, e.clientY);
    if (!el) {
      resetSelection();
      return;
    }
    const b = el.getBoundingClientRect();
    const padded = {
      x: Math.max(0, Math.min(b.left, b.right) - 4),
      y: Math.max(0, Math.min(b.top, b.bottom) - 4),
      width: Math.max(0, Math.min(window.innerWidth, Math.max(b.left, b.right) + 4) - Math.max(0, Math.min(b.left, b.right) - 4)),
      height: Math.max(0, Math.min(window.innerHeight, Math.max(b.top, b.bottom) + 4) - Math.max(0, Math.min(b.top, b.bottom) - 4)),
    };
    finalizeSelection(padded, { x: e.clientX, y: e.clientY });
  };
  layer.addEventListener('pointerup', finishPointer);
  layer.addEventListener('pointercancel', () => { drag = null; });

  desc.addEventListener('input', updateSend);
  desc.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!sendBtn.disabled) sendBtn.click();
    }
  });

  $('cancelBtn').addEventListener('click', resetSelection);
  $('clearBtn').addEventListener('click', resetSelection);
  $('reloadBtn').addEventListener('click', () => {
    try {
      location.reload();
    } catch { /* ignore */ }
  });
  $('closeBtn').addEventListener('click', () => ipcRenderer.send('review:close'));

  sendBtn.addEventListener('click', async () => {
    if (!rect || desc.value.trim().length < 3 || sent) return;
    sent = true;
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending…';
    statusEl.className = 'status';
    statusEl.textContent = 'Capturing the annotated screenshot…';
    const payload = {
      description: desc.value.trim(),
      rect,
      selector,
      element: elementMeta,
      url: location.protocol === 'data:' ? targetUrl : location.href,
      title: document.title || '',
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
    let res = null;
    try {
      res = await ipcRenderer.invoke('review:send', payload);
    } catch (err) {
      res = { ok: false, error: err && err.message ? err.message : 'Could not send feedback.' };
    }
    if (res && res.ok) {
      composer.innerHTML = `
        <div class="success">
          <span class="success-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
          </span>
          <div style="flex:1;min-width:0">
            <strong>Feedback sent to ${escapeHtml(agentName)} ✓</strong>
            <small>Annotated screenshot + element details delivered. They are fixing it in Nexus now — reload this page after they finish to verify.</small>
          </div>
          <div class="btns">
            <button class="btn ghost" id="successReload" type="button">Reload page</button>
            <button class="btn primary" id="successClose" type="button">Close</button>
          </div>
        </div>`;
      const sr = shadow.getElementById('successReload');
      const sc = shadow.getElementById('successClose');
      if (sr) sr.addEventListener('click', () => location.reload());
      if (sc) sc.addEventListener('click', () => ipcRenderer.send('review:close'));
      layer.style.cursor = 'default';
    } else {
      sent = false;
      sendBtn.disabled = false;
      sendBtn.textContent = `Send to ${agentFirst}`;
      statusEl.className = 'status error';
      statusEl.textContent = (res && res.error) || 'Could not send feedback to Nexus.';
      updateSend();
    }
  });

  // Keep config context available for main if needed.
  if (config.context) {
    desc.value = '';
    desc.placeholder = `What is wrong here? (your note: "${config.context.slice(0, 80)}${config.context.length > 80 ? '…' : ''}")`;
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
