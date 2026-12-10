const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const net = require('node:net');

const PORT = Number(process.env.COMANDA_PORT ?? 8787);
const HOST = '127.0.0.1';
let apiProcess = null;
let mainWindow = null;

function waitForServer(timeoutMs = 20000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get({ host: HOST, port: PORT, path: '/health', timeout: 1000 }, (res) => {
        res.resume();
        if (res.statusCode === 200) resolve();
        else retry();
      });
      req.on('error', retry);
      req.on('timeout', () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) reject(new Error('A API local não respondeu a tempo.'));
      else setTimeout(attempt, 350);
    };
    attempt();
  });
}

function runtimePath(...segments) {
  const packaged = path.join(process.resourcesPath, ...segments);
  const dev = path.join(__dirname, 'runtime', ...segments);
  return app.isPackaged ? packaged : dev;
}

function startApi() {
  const apiRoot = runtimePath('api');

  const webRoot = runtimePath('web');

  const dbPath = path.join(app.getPath('userData'), 'comanda.db');
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    PORT: String(PORT),
    HOST,
    DB_PATH: dbPath,
    WEB_DIR: webRoot,
    LOG_LEVEL: 'warn',
    JWT_SECRET: process.env.JWT_SECRET ?? randomBytes(48).toString('base64url'),
  };

  apiProcess = spawn(process.execPath, [path.join(apiRoot, 'server.js')], {
    cwd: apiRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  apiProcess.stdout.on('data', (data) => console.log(`[api] ${String(data).trim()}`));
  apiProcess.stderr.on('data', (data) => console.error(`[api] ${String(data).trim()}`));
  apiProcess.on('exit', (code) => {
    if (code !== 0 && !app.isQuitting) dialog.showErrorBox('Comanda', `A API local encerrou (código ${code}). Reinicie o aplicativo.`);
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#faf9f6',
    title: 'Comanda',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadURL(`http://${HOST}:${PORT}/`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    startApi();
    try {
      await waitForServer();
    } catch (error) {
      dialog.showErrorBox('Comanda', `Não foi possível iniciar a API local: ${error.message}`);
      app.quit();
      return;
    }
    createWindow();
  });

  app.on('before-quit', () => {
    app.isQuitting = true;
    if (apiProcess && !apiProcess.killed) apiProcess.kill();
  });

  app.on('window-all-closed', () => app.quit());
}
