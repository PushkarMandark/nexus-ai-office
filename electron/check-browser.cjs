/**
 * Lets the included Chromium stand in when neither Chrome nor Edge is installed: an invisible page that
 * tools/nexus-ui.mjs steers over the DevTools port. Started by the nexus-browser script beside this file.
 */
const { app, BrowserWindow } = require('electron');

app.setActivationPolicy?.('prohibited'); // no Dock icon
app.whenReady().then(() => {
  const win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { offscreen: true, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadURL('about:blank');
});
app.on('window-all-closed', () => app.quit());
