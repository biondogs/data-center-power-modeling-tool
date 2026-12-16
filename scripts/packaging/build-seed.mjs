// Bundles prisma/seed.ts into dist-electron/seed.cjs for the desktop app's first-run seed.
// @prisma/client stays external; it resolves from the standalone server's node_modules.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const root = process.cwd();
const outDir = path.join(root, 'dist-electron');
fs.rmSync(outDir, { recursive: true, force: true });

await build({
  entryPoints: [path.join(root, 'prisma', 'seed.ts')],
  outfile: path.join(outDir, 'seed.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['@prisma/client', '.prisma/client'],
  alias: { '@': root },
  logLevel: 'info',
});

const fixtures = path.join(root, 'lib', 'engine', '__fixtures__');
if (fs.existsSync(fixtures)) {
  for (const f of fs.readdirSync(fixtures).filter((f) => f.endsWith('.json'))) {
    fs.copyFileSync(path.join(fixtures, f), path.join(outDir, f));
    console.log(`  fixture ${f}`);
  }
}
