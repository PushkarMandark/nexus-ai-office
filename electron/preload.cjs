const { contextBridge, ipcRenderer } = require('electron');

// Minimal, explicit bridge between the sandboxed UI and Electron's main process.
contextBridge.exposeInMainWorld('nexus', {
  isElectron: true,
  platform: process.platform,
  minimize: () => ipcRenderer.send('window:minimize'),
  toggleMaximize: () => ipcRenderer.send('window:maximize'),
  close: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  onMaximizedChange: (callback) => {
    const listener = (_event, value) => callback(Boolean(value));
    ipcRenderer.on('window:maximized', listener);
    return () => ipcRenderer.removeListener('window:maximized', listener);
  },
  pickFolder: (startPath) => ipcRenderer.invoke('dialog:pickFolder', startPath || ''),
  openFolder: (folder) => ipcRenderer.invoke('shell:openFolder', folder),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  getInfo: () => ipcRenderer.invoke('app:info'),
  signIn: (providerId) => ipcRenderer.invoke('tools:signIn', providerId),
  onToolsChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('tools:changed', listener);
    return () => ipcRenderer.removeListener('tools:changed', listener);
  },
  openReview: (options) => ipcRenderer.invoke('review:open', options),
});
