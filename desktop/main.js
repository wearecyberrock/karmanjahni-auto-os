/**
 * Karmanjahni Auto OS — Electron Desktop Main Process
 *
 * Runs the full FastAPI + SQLite + Real Hermes AI backend locally on 127.0.0.1
 * (zero monthly server fees; CEO FOB/margins & Hermes OAuth keys never leave the office PC)
 * and pairs with the 24/7 Cloudflare Public Website via two-way Push/Pull sync.
 */

const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

let mainWindow = null;
let backendProc = null;
let activePort = 8765;
let isQuitting = false;

const CLOUDFLARE_LIVE_URL = 'https://karmanjahni.poweredbyagentsar.workers.dev';

function getPaths() {
  const packaged = app.isPackaged;
  const rootDir = packaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const backendDir = path.join(rootDir, 'backend');
  const userDataDir = app.getPath('userData');
  const dbPath = path.join(userDataDir, 'karmanjahni_os.db');
  const uploadsDir = path.join(userDataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  return { rootDir, backendDir, userDataDir, dbPath, uploadsDir };
}

function findPythonBinary(backendDir) {
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(backendDir, '.venv', 'Scripts', 'python.exe'),
          'python',
          'py',
        ]
      : [
          path.join(backendDir, '.venv', 'bin', 'python3'),
          path.join(backendDir, '.venv', 'bin', 'python'),
          'python3',
          'python',
        ];

  for (const c of candidates) {
    if (c.includes(path.sep)) {
      if (fs.existsSync(c)) return c;
    } else {
      return c;
    }
  }
  return process.platform === 'win32' ? 'python' : 'python3';
}

function findFreePort(preferred = 8765) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => {
      const srv2 = net.createServer();
      srv2.unref();
      srv2.listen(0, '127.0.0.1', () => {
        const { port } = srv2.address();
        srv2.close(() => resolve(port));
      });
    });
    srv.listen(preferred, '127.0.0.1', () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function waitForBackendHealth(port, timeoutMs = 25000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve(true);
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - startedAt > timeoutMs) {
        return reject(new Error(`Local Hermes backend did not respond on 127.0.0.1:${port} within ${timeoutMs}ms.`));
      }
      setTimeout(attempt, 350);
    };
    attempt();
  });
}

function startLocalBackend(port) {
  const { backendDir, dbPath, uploadsDir } = getPaths();
  const pythonBin = findPythonBinary(backendDir);
  const env = {
    ...process.env,
    PYTHONUNBUFFERED: '1',
    DATABASE_URL: `sqlite:///${dbPath.replace(/\\/g, '/')}`,
    UPLOADS_DIR: uploadsDir,
    CORS_ORIGINS: `http://127.0.0.1:${port},http://localhost:${port}`,
  };

  backendProc = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(port)],
    {
      cwd: backendDir,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );

  backendProc.stdout.on('data', (chunk) => {
    process.stdout.write(`[karmanjahni-backend] ${chunk}`);
  });
  backendProc.stderr.on('data', (chunk) => {
    process.stderr.write(`[karmanjahni-backend] ${chunk}`);
  });
  backendProc.on('exit', (code) => {
    if (!isQuitting && code !== 0) {
      console.error(`Backend exited unexpectedly with code ${code}`);
    }
    backendProc = null;
  });
}

function stopLocalBackend() {
  if (!backendProc) return;
  try {
    backendProc.kill('SIGTERM');
  } catch { /* ignore */ }
  backendProc = null;
}

function buildAppMenu() {
  const { userDataDir } = getPaths();
  const template = [
    {
      label: 'Karmanjahni',
      submenu: [
        {
          label: 'Open Live Cloudflare Public Website',
          click: () => shell.openExternal(CLOUDFLARE_LIVE_URL),
        },
        {
          label: 'Open Local Database & Photos Folder',
          click: () => shell.openPath(userDataDir),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Quit Karmanjahni Auto OS' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: 'Karmanjahni Auto OS — Kingston Dealership & Full Hermes',
    backgroundColor: '#FAF6EE',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open WhatsApp, OAuth logins (Google Antigravity / OpenAI Codex / Claude), and Cloudflare site in OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      if (!url.startsWith(`http://127.0.0.1:${activePort}`)) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  await mainWindow.loadFile(path.join(__dirname, 'splash.html'));

  try {
    activePort = await findFreePort(8765);
    startLocalBackend(activePort);
    await waitForBackendHealth(activePort);
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.loadURL(`http://127.0.0.1:${activePort}`);
    }
  } catch (err) {
    dialog.showErrorBox(
      'Karmanjahni Local Backend Error',
      `${err.message}\n\nMake sure Python 3.11+ and backend dependencies are installed (run desktop/scripts/prepare-runtime.sh or .ps1).`
    );
  }
}

ipcMain.handle('open-external', (_evt, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    return shell.openExternal(url);
  }
  return false;
});

ipcMain.handle('open-data-dir', () => {
  const { userDataDir } = getPaths();
  return shell.openPath(userDataDir);
});

app.whenReady().then(() => {
  buildAppMenu();
  createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopLocalBackend();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopLocalBackend();
  if (process.platform !== 'darwin') app.quit();
});
