// electron-builder afterPack hook: copies the Next.js standalone server (incl. its
// node_modules and .next dirs, which extraResources filters out) plus the bundled
// seed into <resources>/server, keeping only the Prisma engines for the target OS.
const fs = require('node:fs');
const path = require('node:path');

const ENGINE_FOR = {
  darwin: /^libquery_engine-darwin.*\.dylib\.node$/,
  win32: /^query_engine-windows\.dll\.node$/,
};

exports.default = async function afterPack(context) {
  const root = context.packager.projectDir;
  const platform = context.electronPlatformName;
  const resources =
    platform === 'darwin'
      ? path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources')
      : path.join(context.appOutDir, 'resources');
  const serverDir = path.join(resources, 'server');

  fs.rmSync(serverDir, { recursive: true, force: true });
  fs.cpSync(path.join(root, '.next', 'standalone'), serverDir, { recursive: true, verbatimSymlinks: true });
  fs.cpSync(path.join(root, 'dist-electron'), path.join(serverDir, 'dcpm-seed'), { recursive: true });

  const keep = ENGINE_FOR[platform];
  const engineDir = path.join(serverDir, 'node_modules', '.prisma', 'client');
  for (const f of fs.readdirSync(engineDir)) {
    if (f.includes('query_engine') && !keep.test(f)) fs.rmSync(path.join(engineDir, f));
  }
  const engines = fs.readdirSync(engineDir).filter((f) => f.includes('query_engine'));
  if (engines.length === 0) throw new Error(`afterPack: no Prisma engine for ${platform} in ${engineDir}`);
  console.log(`  • afterPack copied server -> ${serverDir} (engines: ${engines.join(', ')})`);
};
