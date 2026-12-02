const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('karmanjahniDesktop', {
  isDesktop: true,
  platform: process.platform,
  appVersion: '2.1.0',
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  openDataDir: () => ipcRenderer.invoke('open-data-dir'),
});
