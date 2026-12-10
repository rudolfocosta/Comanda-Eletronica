const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('comandaDesktop', {
  platform: process.platform,
  version: '0.1.0',
});
