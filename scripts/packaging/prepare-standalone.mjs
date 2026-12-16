// Completes .next/standalone after `next build` so it can run on its own inside the
// desktop app: static assets, public/, migrations and every Prisma query engine.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const standalone = path.join(root, '.next', 'standalone');

function fail(msg) {
  console.error(`prepare-standalone: ${msg}`);
  process.exit(1);
}

function copyDir(from, to) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
  console.log(`  ${path.relative(root, from)} -> ${path.relative(root, to)}`);
}

if (!fs.existsSync(path.join(standalone, 'server.js'))) {
  fail('.next/standalone/server.js missing - run `next build` with output: "standalone" first');
}

copyDir(path.join(root, '.next', 'static'), path.join(standalone, '.next', 'static'));
if (fs.existsSync(path.join(root, 'public'))) copyDir(path.join(root, 'public'), path.join(standalone, 'public'));
copyDir(path.join(root, 'prisma', 'migrations'), path.join(standalone, 'prisma', 'migrations'));

// Next's tracing only picks up the engine for the build host; ship all generated ones.
copyDir(path.join(root, 'node_modules', '.prisma', 'client'), path.join(standalone, 'node_modules', '.prisma', 'client'));
copyDir(path.join(root, 'node_modules', '@prisma', 'client'), path.join(standalone, 'node_modules', '@prisma', 'client'));

// Never ship developer databases or env files.
for (const entry of fs.readdirSync(standalone, { recursive: true })) {
  const rel = String(entry);
  if (rel.includes('node_modules')) continue;
  const base = path.basename(rel);
  if (/\.db(-journal)?$/.test(base) || /^\.env(\..*)?$/.test(base)) {
    fs.rmSync(path.join(standalone, rel), { force: true });
    console.log(`  removed ${rel}`);
  }
}

const engines = fs.readdirSync(path.join(standalone, 'node_modules', '.prisma', 'client')).filter((f) => f.includes('query_engine'));
for (const required of ['libquery_engine-darwin-arm64.dylib.node', 'libquery_engine-darwin.dylib.node', 'query_engine-windows.dll.node']) {
  if (!engines.includes(required)) fail(`missing Prisma engine ${required} (check generator binaryTargets, rerun prisma generate)`);
}
console.log(`prepare-standalone: ok (engines: ${engines.join(', ')})`);
