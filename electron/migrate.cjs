'use strict';
// Applies prisma/migrations/*/migration.sql in lexical order, each exactly once,
// tracking applied names in _app_migrations. Uses Node's built-in SQLite.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function listMigrations(migrationsDir) {
  return fs
    .readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(migrationsDir, d.name, 'migration.sql')))
    .map((d) => d.name)
    .sort();
}

function migrate(dbPath, migrationsDir, log = () => {}) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  // Foreign keys off while migrating, like the sqlite3 CLI: Prisma's table-redefinition
  // migrations rely on DROP TABLE not cascading.
  const db = new DatabaseSync(dbPath, { enableForeignKeyConstraints: false });
  const applied = [];
  try {
    db.exec('CREATE TABLE IF NOT EXISTS _app_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    const done = new Set(db.prepare('SELECT name FROM _app_migrations').all().map((r) => r.name));
    const record = db.prepare('INSERT INTO _app_migrations (name, applied_at) VALUES (?, ?)');
    for (const name of listMigrations(migrationsDir)) {
      if (done.has(name)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, name, 'migration.sql'), 'utf8');
      db.exec('BEGIN');
      try {
        db.exec(sql);
        record.run(name, new Date().toISOString());
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw new Error(`Migration ${name} failed: ${err.message}`);
      }
      applied.push(name);
      log(`applied migration ${name}`);
    }
  } finally {
    db.close();
  }
  return applied;
}

module.exports = { migrate, listMigrations };

if (require.main === module) {
  const [dbPath, migrationsDir] = process.argv.slice(2);
  if (!dbPath || !migrationsDir) {
    console.error('usage: migrate.cjs <dbPath> <migrationsDir>');
    process.exit(2);
  }
  const applied = migrate(path.resolve(dbPath), path.resolve(migrationsDir), console.log);
  console.log(`${applied.length} migration(s) applied`);
}
