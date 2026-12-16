# DC Power Modeler desktop guide

Choose a package for the destination computer. The app runs locally without
a separate Node.js installation, Docker, Excel, or a database server.
**The Windows portable executable skips installation; it does not carry your
scenarios with it.** To move your work, copy the database separately.

## Install or run

Replace `<version>` with the release number.

| Computer | File | What to do |
| --- | --- | --- |
| Apple silicon Mac | `DC Power Modeler-<version>-arm64.dmg` | Open the disk image, drag the app to Applications, then eject the image. |
| Intel Mac | `DC Power Modeler-<version>-x64.dmg` | Follow the same steps using the Intel image. |
| Windows x64 | `DC Power Modeler Setup <version>.exe` | Follow the installer and choose an installation folder. |
| Windows x64 without installation | `DC Power Modeler-<version>-portable.exe` | Run the executable from a local folder. |

These builds are unsigned. Only run a package from a trusted source. If your
organization requires signed software, ask your administrator for an approved build.

On first launch, the app creates a local database with the V15 Baseline and
V15 + Planned scenarios. Later launches apply pending desktop migrations
without reseeding an existing database. The app starts its own server on a
free loopback port and opens a window. You don't need to browse to port 3000.

## Back up, upgrade, or move between computers

Both Windows editions use the same data folder for the same Windows account.
Use Finder's **Go to Folder** or paste the Windows path into File Explorer:

| System | Data folder |
| --- | --- |
| macOS | `~/Library/Application Support/DC Power Modeler/` |
| Windows | `%APPDATA%\DC Power Modeler\` |

1. Quit the app on both computers before copying anything. Save a dated
   backup of the source `data.db` and any adjacent `data.db-wal`,
   `data.db-shm`, or `data.db-journal` files together.
2. For an upgrade on the same computer, install the new app or replace the
   portable executable. Leave the database in place. Keep the backup until
   you've opened and checked your scenarios.
3. For a move or restore, use the same desktop version or a newer one.
   Launch it once to create the destination folder, then quit. Move any
   destination `data.db` and its companion files to a separate backup folder
   before copying in the source set. **This replaces the destination data;
   it does not merge two collections of scenarios.**
4. Reopen DC Power Modeler. Check a scenario you edited, its sites and
   deployment quantities before retiring the source copy.

Use a desktop database, not the development `prisma/dev.db`. The desktop
migration runner tracks applied migrations in `_app_migrations`. If startup
fails, check `logs/server.log` in the data folder for the failing step.
Keep the database and backup intact while troubleshooting.

## Build release packages from source

From the repository root on the macOS build machine, install dependencies
with `npm ci` and choose one command:

| Command | Output under `release/` |
| --- | --- |
| `npm run dist:mac` | Apple silicon and Intel disk images and ZIP archives |
| `npm run dist:win` | Windows x64 NSIS installer and portable executable |
| `npm run dist` | Both sets of packages |

Each command runs `npm run build:standalone` first. The build uses a
temporary database, stages the standalone server, static assets, migrations
and seed fixture, then packages the database engine for the target OS.
Distribute the finished packages, not the unpacked build directories.

Before release, launch each target on a clean test account. Confirm the
seeded dashboard opens, save an edit, quit and reopen to verify persistence.
Check that the server exits with the window. A successful build alone does
not establish that the package launches on the target system.
