const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');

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

function ensureDesktopJwtSecret(dataDir, configuredSecret) {
  const configured = configuredSecret?.trim();
  if (configured && configured.length >= 32) return configured;
  if (configured) throw new Error('JWT_SECRET está definido, mas é curto demais (mínimo 32 caracteres).');

  const secretPath = path.join(dataDir, '.jwt-secret');
  if (fs.existsSync(secretPath)) {
    const existing = fs.readFileSync(secretPath, 'utf8').trim();
    if (existing.length >= 32) return existing;
    throw new Error(`Arquivo de segredo JWT inválido em ${secretPath}.`);
  }

  fs.mkdirSync(dataDir, { recursive: true });
  const secret = randomBytes(48).toString('base64url');
  const temporaryPath = `${secretPath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, `${secret}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  fs.renameSync(temporaryPath, secretPath);
  return secret;
}

function startApi() {
  const apiRoot = runtimePath('api');
  const serverEntry = path.join(apiRoot, 'dist', 'server.js');

  const webRoot = runtimePath('web');

  const dataDir = app.getPath('userData');
  const dbPath = path.join(dataDir, 'comanda.db');
  const logPath = path.join(dataDir, 'api.log');
  const logStream = fs.createWriteStream(logPath, { flags: 'a' });
  const logLine = (chunk) => {
    const text = String(chunk);
    logStream.write(text.endsWith('\n') ? text : `${text}\n`);
    console.log(`[api] ${text.trim()}`);
  };

  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    PORT: String(PORT),
    HOST,
    DB_PATH: dbPath,
    WEB_DIR: webRoot,
    LOG_LEVEL: 'info',
    JWT_SECRET: ensureDesktopJwtSecret(dataDir, process.env.JWT_SECRET),
  };

  apiProcess = spawn(process.execPath, [serverEntry], {
    cwd: apiRoot,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  apiProcess.stdout.on('data', logLine);
  apiProcess.stderr.on('data', logLine);
  apiProcess.on('error', (error) => {
    logLine(`falha ao iniciar o processo da API: ${error.message}`);
  });
  apiProcess.on('exit', (code, signal) => {
    logLine(`processo da API encerrou (código ${code}, sinal ${signal ?? '—'}). Log: ${logPath}`);
    if (!app.isQuitting) {
      dialog.showErrorBox(
        'Comanda — API local',
        `A API local encerrou (código ${code}).\n\nLog completo: ${logPath}`,
      );
    }
  });
  return { logPath };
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
  const rendererLog = path.join(app.getPath('userData'), 'renderer.log');
  mainWindow.webContents.on('console-message', (_event, level, message) => {
    try { fs.appendFileSync(rendererLog, `[renderer:${level}] ${message}\n`); } catch { /* log best-effort */ }
  });
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    try { fs.appendFileSync(rendererLog, `[renderer-gone] ${JSON.stringify(details)}\n`); } catch { /* log best-effort */ }
  });
  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    try { fs.appendFileSync(rendererLog, `[load-failed] ${errorCode} ${errorDescription} ${validatedURL}\n`); } catch { /* log best-effort */ }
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
    const { logPath } = startApi();
    try {
      await waitForServer();
    } catch (error) {
      dialog.showErrorBox(
        'Comanda — API local',
        `Não foi possível iniciar a API local: ${error.message}\n\nLog: ${logPath}`,
      );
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
