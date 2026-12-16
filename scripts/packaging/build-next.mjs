// `next build` for packaging. Statically prerendered pages query the database at build
// time, so point DATABASE_URL at an empty, fully migrated throwaway DB: the build never
// depends on (or bakes in) a developer's local database.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { migrate } = require('../../electron/migrate.cjs');

const root = process.cwd();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dcpm-build-'));
const dbPath = path.join(tmpDir, 'build.db');
try {
  migrate(dbPath, path.join(root, 'prisma', 'migrations'));
  const result = spawnSync('npx', ['next', 'build'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, DATABASE_URL: `file:${dbPath}` },
  });
  process.exitCode = result.status ?? 1;
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
