// Runs `next dev` on a fixed port and opens Electron against it (DCPM_DEV_URL).
// Uses the dev database from DATABASE_URL (.env), not the packaged userData DB.
import { spawn } from 'node:child_process';

const port = process.env.DCPM_DEV_PORT || '3210';
const url = `http://127.0.0.1:${port}`;
const bin = (name) => (process.platform === 'win32' ? `${name}.cmd` : name);

const next = spawn(bin('npx'), ['next', 'dev', '-p', port, '-H', '127.0.0.1'], { stdio: 'inherit', shell: process.platform === 'win32' });

async function waitForServer() {
  for (let i = 0; i < 240; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // still compiling / not listening
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`next dev did not come up on ${url}`);
}

await waitForServer();
const electron = spawn(bin('npx'), ['electron', '.'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, DCPM_DEV_URL: url },
});
const shutdown = (code) => {
  next.kill();
  process.exit(code ?? 0);
};
electron.on('exit', shutdown);
process.on('SIGINT', () => shutdown(130));
