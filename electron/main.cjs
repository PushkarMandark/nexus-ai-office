const { app, BrowserWindow, Menu, dialog, ipcMain, screen, session, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { installMissing, prepareTools, signIn } = require('./tools.cjs');

/** Looking for new versions is an optional part, which a build may leave out. */
let updater = null;
if (fs.existsSync(path.join(__dirname, 'updater.cjs'))) updater = require('./updater.cjs');

const APP_ROOT = path.resolve(__dirname, '..');
const IS_DEV = !app.isPackaged && (process.argv.includes('--dev') || !fs.existsSync(path.join(APP_ROOT, 'dist', 'index.html')));
const APP_NAME = 'Nexus AI Office';

app.setName(APP_NAME);

/** macOS ignores the window icon; the Dock has its own, drawn with the margin Apple's icons have. */
function setDockIcon() {
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(path.join(APP_ROOT, 'build', 'icon-mac.png'));
}

let mainWindow = null;
let server = null;
let serverUrl = null;
let closing = false;
let windowStateFile = null;
const reviewConfigs = new Map();
let reviewSessionConfigured = false;

function isSafeExternal(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function readWindowState() {
  try {
    const raw = JSON.parse(fs.readFileSync(windowStateFile, 'utf8'));
    if (!raw || typeof raw.width !== 'number' || typeof raw.height !== 'number') return null;
    const displays = screen.getAllDisplays();
    const visible = displays.some((d) => {
      const a = d.workArea;
      return raw.x < a.x + a.width - 80 && raw.x + raw.width > a.x + 80 && raw.y < a.y + a.height - 80 && raw.y + raw.height > a.y + 80;
    });
    return visible ? raw : null;
  } catch {
    return null;
  }
}

let saveStateTimer = null;
function scheduleWindowStateSave() {
  if (!mainWindow || mainWindow.isDestroyed() || !windowStateFile) return;
  clearTimeout(saveStateTimer);
  saveStateTimer = setTimeout(() => {
    try {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      const maximized = mainWindow.isMaximized();
      const bounds = maximized ? (mainWindow.__normalBounds || mainWindow.getNormalBounds()) : mainWindow.getBounds();
      fs.mkdirSync(path.dirname(windowStateFile), { recursive: true });
      fs.writeFileSync(windowStateFile, JSON.stringify({ ...bounds, maximized }, null, 2), 'utf8');
    } catch {
      /* non-fatal */
    }
  }, 350);
}

function createWindow() {
  const state = readWindowState();
  const options = {
    width: 1500,
    height: 940,
    minWidth: 1120,
    minHeight: 700,
    show: false,
    frame: false,
    backgroundColor: '#070d14',
    title: APP_NAME,
    icon: path.join(APP_ROOT, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
    },
  };
  if (state) {
    options.x = state.x;
    options.y = state.y;
    options.width = Math.max(state.width, options.minWidth);
    options.height = Math.max(state.height, options.minHeight);
  }

  mainWindow = new BrowserWindow(options);
  if (state?.maximized) {
    mainWindow.once('ready-to-show', () => mainWindow.maximize());
  }

  mainWindow.on('resize', scheduleWindowStateSave);
  mainWindow.on('move', scheduleWindowStateSave);
  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized', true);
    scheduleWindowStateSave();
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized', false);
    scheduleWindowStateSave();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (process.argv.includes('--devtools')) mainWindow?.webContents.openDevTools({ mode: 'detach' });
  });

  // Open external links in the user's default browser, never inside the app shell.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!serverUrl || !url.startsWith(serverUrl)) {
      event.preventDefault();
      if (isSafeExternal(url)) shell.openExternal(url);
    }
  });

  // Dev convenience: F12 toggles DevTools; Ctrl+R reloads (F5 too).
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    } else if (IS_DEV && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) {
      mainWindow.webContents.reload();
      event.preventDefault();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, description, url) => {
    if (code === -3) return; // aborted navigation is harmless
    console.error(`[nexus] page failed to load (${code} ${description}) ${url}`);
  });

  mainWindow.loadURL(serverUrl);
}

function registerIpc() {
  ipcMain.on('window:minimize', () => mainWindow?.minimize());
  ipcMain.on('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('window:close', () => mainWindow?.close());
  ipcMain.handle('window:isMaximized', () => Boolean(mainWindow?.isMaximized()));

  ipcMain.handle('dialog:pickFolder', async (_event, startPath) => {
    const props = ['openDirectory', 'createDirectory'];
    const opts = { title: 'Choose a workspace folder for your Nexus project', buttonLabel: 'Use this folder', properties: props };
    if (startPath && typeof startPath === 'string' && fs.existsSync(startPath)) opts.defaultPath = startPath;
    const result = await dialog.showOpenDialog(mainWindow, opts);
    if (result.canceled || !result.filePaths?.length) return null;
    return result.filePaths[0];
  });

  ipcMain.handle('shell:openFolder', async (_event, folder) => {
    if (typeof folder !== 'string' || !folder) return { ok: false, error: 'No folder provided.' };
    try {
      if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) {
        return { ok: false, error: 'That folder no longer exists on disk.' };
      }
    } catch {
      return { ok: false, error: 'Could not access that folder.' };
    }
    const error = await shell.openPath(folder);
    return { ok: !error, error: error || null };
  });

  ipcMain.handle('shell:openExternal', async (_event, url) => {
    if (!isSafeExternal(url)) return { ok: false };
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('tools:signIn', (_event, id) => signIn(String(id)));

  ipcMain.handle('app:info', () => ({
    name: APP_NAME,
    version: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,
    dev: IS_DEV,
    electron: process.versions.electron,
  }));

  ipcMain.handle('review:open', async (_event, options) => {
    const opts = options && typeof options === 'object' ? options : {};
    let url;
    try {
      url = new URL(String(opts.url || ''));
    } catch {
      return { ok: false, error: 'Enter a valid local URL, for example http://localhost:5173.' };
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { ok: false, error: 'Visual review only supports http:// or https:// URLs.' };
    }
    const projectId = String(opts.projectId || '');
    const agentId = String(opts.agentId || 'frontend');
    if (!/^[A-Za-z0-9_-]+$/.test(projectId)) return { ok: false, error: 'No active project for visual review.' };
    const agentName = String(opts.agentName || 'Frontend Developer').slice(0, 80);
    const context = String(opts.context || '').slice(0, 2000);

    if (!reviewSessionConfigured) {
      reviewSessionConfigured = true;
      try {
        // The review overlay is injected into the local app; strip CSP only in this dedicated partition
        // so Shadow DOM styles are never blocked by the reviewed page.
        const reviewSession = session.fromPartition('nexus-review');
        reviewSession.webRequest.onHeadersReceived((details, callback) => {
          const headers = { ...(details.responseHeaders || {}) };
          for (const key of Object.keys(headers)) {
            if (/^content-security-policy/i.test(key)) delete headers[key];
          }
          callback({ responseHeaders: headers });
        });
      } catch (err) {
        console.warn('[nexus] review session setup:', err.message);
      }
    }

    const config = {
      projectId,
      agentId,
      agentName,
      context,
      targetUrl: url.toString(),
      apiBase: serverUrl,
    };
    const win = new BrowserWindow({
      width: 1320,
      height: 900,
      minWidth: 880,
      minHeight: 600,
      parent: mainWindow || undefined,
      show: false,
      backgroundColor: '#0b121b',
      title: `Nexus UI Review — ${agentName}`,
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, 'review-preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        partition: 'nexus-review',
        additionalArguments: [`--nexus-review-config=${encodeURIComponent(JSON.stringify(config))}`],
      },
    });
    reviewConfigs.set(win.id, config);
    win.once('ready-to-show', () => win.show());
    win.on('closed', () => reviewConfigs.delete(win.id));
    win.webContents.setWindowOpenHandler(({ url: newUrl }) => {
      if (isSafeExternal(newUrl)) shell.openExternal(newUrl);
      return { action: 'deny' };
    });
    win.webContents.on('did-fail-load', (_e, errorCode, errorDescription, failedUrl, isMainFrame) => {
      if (errorCode === -3 || isMainFrame === false) return; // aborted navigation / subresource
      const message = `Could not reach ${failedUrl || url.toString()} (${errorDescription || 'connection failed'}). Make sure the app dev server is running, then press Reload.`;
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Nexus UI Review — cannot reach app</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b121b;color:#e8f1f9;font-family:'Segoe UI',system-ui,sans-serif}.card{max-width:560px;padding:28px 30px;border-radius:18px;background:#101d2a;border:1px solid rgba(255,255,255,.12);box-shadow:0 24px 70px rgba(0,0,0,.4)}h1{margin:0 0 8px;font-size:20px}p{margin:0;color:#9fb3c6;line-height:1.6;font-size:13px}code{color:#ffd0a3;font-family:Consolas,monospace}</style></head><body><div class="card"><h1>Couldn’t open your local app</h1><p>${message.replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]))}</p></div></body></html>`;
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`).catch(() => {});
    });
    win.loadURL(url.toString()).catch(() => {});
    return { ok: true };
  });

  ipcMain.on('review:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && reviewConfigs.has(win.id)) win.close();
  });

  ipcMain.handle('review:send', async (event, payload) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return { ok: false, error: 'Review window is no longer open.' };
    const config = reviewConfigs.get(win.id);
    if (!config || !serverUrl) return { ok: false, error: 'This review window is not connected to Nexus.' };
    const body = payload && typeof payload === 'object' ? payload : {};

    // Capture the annotated viewport (overlay rectangle + marked page) as evidence for the agent.
    let screenshotDataUrl = null;
    try {
      await new Promise((resolve) => setTimeout(resolve, 140));
      let image = await win.webContents.capturePage();
      try {
        const size = image.getSize();
        if (size.width > 1400) image = image.resize({ width: 1400, quality: 'best' });
      } catch {
        /* use full-size image */
      }
      const png = image.toPNG();
      if (png && png.length) screenshotDataUrl = `data:image/png;base64,${png.toString('base64')}`;
    } catch (err) {
      console.warn('[nexus] review capture failed:', err.message);
    }

    try {
      const res = await fetch(`${serverUrl}/api/projects/${encodeURIComponent(config.projectId)}/frontend-feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...body,
          agentId: config.agentId,
          context: config.context || body.context || '',
          screenshotDataUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, error: data.error || `Feedback failed with status ${res.status}.` };
      return { ok: true, feedbackId: data.feedbackId || null, screenshot: data.screenshot || null };
    } catch (err) {
      return { ok: false, error: `Could not reach Nexus: ${err.message}` };
    }
  });
}

async function boot() {
  windowStateFile = path.join(app.getPath('userData'), 'window-state.json');
  // On a Mac copy, paste and quit are menu commands: without a menu their keys do nothing.
  Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  if (updater && ((await updater.offerMove()) || (await updater.updateAtStart()))) {
    app.exit(0);
    return;
  }
  await prepareTools();
  installMissing(() => mainWindow?.webContents.send('tools:changed'));
  registerIpc();

  const { startNexusServer } = await import('../server/app.mjs');
  server = await startNexusServer({
    dev: IS_DEV,
    port: 0,
    host: '127.0.0.1',
    // Packaged app: keep registry + workspace under the per-user app data folder.
    // Dev: use the project's ./data folder so it is easy to inspect.
    storageDir: app.isPackaged ? app.getPath('userData') : undefined,
    mode: 'electron',
    version: app.getVersion(),
  });
  serverUrl = server.url;
  console.log(`[nexus] ${IS_DEV ? 'dev' : 'production'} server ready at ${serverUrl}`);
  createWindow();
}

const checkBrowser = process.argv.includes('--nexus-check-browser');
const gotLock = !checkBrowser && app.requestSingleInstanceLock();
if (checkBrowser) {
  require('./check-browser.cjs');
} else if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    setDockIcon();
    return boot();
  }).catch((err) => {
    console.error('[nexus] Failed to start:', err);
    dialog.showErrorBox('Nexus could not start', String(err?.stack || err));
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && serverUrl) createWindow();
  });

  app.on('window-all-closed', async () => {
    if (closing || !serverUrl) return; // without a server only the update window was open
    closing = true;
    const s = server;
    server = null;
    try {
      if (s) await s.close();
    } catch {
      /* ignore */
    }
    app.quit();
  });

  // Quitting waits for the agents and whatever they started: left alone they keep running, and keep their memory.
  app.on('before-quit', (event) => {
    closing = true;
    const s = server;
    server = null;
    if (!s) return;
    event.preventDefault();
    mainWindow?.hide();
    const limit = new Promise((resolve) => setTimeout(resolve, 8000));
    Promise.race([s.close(), limit]).catch(() => {}).finally(() => app.quit());
  });
}
