// Electron shell: migrates/seeds the user's SQLite DB, runs the Next.js standalone
// server as an ELECTRON_RUN_AS_NODE child on a free localhost port, and shows it.
import { app, BrowserWindow, dialog, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { migrate } from './migrate.mjs';

const DEV_URL = process.env.DCPM_DEV_URL;
const READY_TIMEOUT_MS = 60_000;

const rootDir = path.join(import.meta.dirname, '..');
const serverDir = app.isPackaged
  ? path.join(process.resourcesPath, 'server')
  : path.join(rootDir, '.next', 'standalone');
const seedScript = app.isPackaged
  ? path.join(serverDir, 'dcpm-seed', 'seed.cjs')
  : path.join(rootDir, 'dist-electron', 'seed.cjs');
const migrationsDir = path.join(serverDir, 'prisma', 'migrations');

let mainWindow = null;
let serverProcess = null;
let logStream = null;
let quitting = false;

function log(line) {
  if (logStream) logStream.write(`[main ${new Date().toISOString()}] ${line}\n`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// Children run Electron's bundled Node. The IPC channel lets the child notice
// the parent dying (disconnect) so a crashed shell never leaves an orphan server.
function runNode(script, { cwd, env, ipcGuard = false }) {
  const args = ipcGuard
    ? ['-e', "process.on('disconnect',()=>process.exit(0));import(process.env.DCPM_ENTRY)"]
    : [script];
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env, ELECTRON_RUN_AS_NODE: '1', DCPM_ENTRY: pathToFileURL(script).href },
    stdio: ipcGuard ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  child.stdout.pipe(logStream, { end: false });
  child.stderr.pipe(logStream, { end: false });
  return child;
}

function runSeed(databaseUrl) {
  return new Promise((resolve, reject) => {
    log(`seeding via ${seedScript}`);
    const child = runNode(seedScript, { cwd: serverDir, env: { DATABASE_URL: databaseUrl } });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`seed exited with code ${code}`))));
  });
}

async function waitForServer(url, child) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let exited = null;
  child.once('exit', (code, signal) => (exited = `code ${code}, signal ${signal}`));
  while (Date.now() < deadline) {
    if (exited) throw new Error(`server exited before becoming ready (${exited})`);
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (res.status === 200) return;
    } catch {
      // not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`server did not answer 200 within ${READY_TIMEOUT_MS / 1000}s`);
}

function stopServer() {
  if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null) {
    serverProcess.kill();
  }
}

async function startBackend(userData, logPath) {
  const dbPath = path.join(userData, 'data.db');
  const databaseUrl = `file:${dbPath}`;
  const isNewDb = !fs.existsSync(dbPath);

  migrate(dbPath, migrationsDir, log);
  if (isNewDb) {
    try {
      await runSeed(databaseUrl);
    } catch (err) {
      // Remove the half-initialised DB so the next launch migrates and seeds again.
      for (const f of [dbPath, `${dbPath}-journal`, `${dbPath}-wal`, `${dbPath}-shm`]) fs.rmSync(f, { force: true });
      throw err;
    }
  }

  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  log(`starting server on ${url}`);
  serverProcess = runNode(path.join(serverDir, 'server.js'), {
    cwd: serverDir,
    ipcGuard: true,
    env: {
      PORT: String(port),
      HOSTNAME: '127.0.0.1',
      DATABASE_URL: databaseUrl,
      NODE_ENV: 'production',
    },
  });
  serverProcess.on('exit', (code, signal) => {
    log(`server exited (code ${code}, signal ${signal})`);
    if (!quitting) {
      dialog.showErrorBox('DC Power Modeler', `The local server stopped unexpectedly.\n\nLog: ${logPath}`);
      app.quit();
    }
  });
  await waitForServer(`${url}/`, serverProcess);
  return { url, dbPath };
}

function createWindow(url, dbPath) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    show: false,
    title: 'DC Power Modeler',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  const origin = new URL(url).origin;
  const openExternal = (target) => {
    if (/^https?:|^mailto:/.test(target)) shell.openExternal(target);
  };
  mainWindow.webContents.setWindowOpenHandler(({ url: target }) => {
    if (new URL(target).origin !== origin) openExternal(target);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, target) => {
    if (new URL(target).origin !== origin) {
      event.preventDefault();
      openExternal(target);
    }
  });
  mainWindow.webContents.once('did-finish-load', () => {
    process.stdout.write(`DCPM_READY ${url} ${dbPath}\n`);
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => (mainWindow = null));
  mainWindow.loadURL(url);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.on('before-quit', () => {
    quitting = true;
    stopServer();
  });
  app.on('window-all-closed', () => app.quit());
  process.on('exit', stopServer);

  app.whenReady().then(async () => {
    if (DEV_URL) {
      createWindow(DEV_URL, '(dev server database)');
      return;
    }
    const userData = app.getPath('userData');
    const logDir = path.join(userData, 'logs');
    fs.mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, 'server.log');
    logStream = fs.createWriteStream(logPath, { flags: 'a' });
    log(`launch v${app.getVersion()} serverDir=${serverDir}`);
    try {
      const { url, dbPath } = await startBackend(userData, logPath);
      createWindow(url, dbPath);
    } catch (err) {
      log(`startup failed: ${err.stack || err}`);
      quitting = true;
      stopServer();
      dialog.showErrorBox('DC Power Modeler failed to start', `${err.message}\n\nServer log: ${logPath}`);
      app.quit();
    }
  });
}
