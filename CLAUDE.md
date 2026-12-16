# CLAUDE.md

Follow [AGENTS.md](AGENTS.md) for project instructions, development checks
and the public server action reference. Use the [documentation index](docs/README.md)
to distinguish current workflows from historical plans.

Before touching data, check [Upgrade and recovery](docs/UPGRADE.md).
Desktop and development databases use different migration histories.
Before changing projections, trace [Architecture](docs/ARCHITECTURE.md)
and the [V15 workbook contract](docs/MODEL_SPEC.md).

<!-- OPENWIKI:START -->

## OpenWiki

This repository uses OpenWiki for recurring code documentation. Start with `openwiki/quickstart.md`, then follow its links to architecture, workflows, domain concepts, operations, integrations, testing guidance, and source maps.

OpenWiki doc updates run locally via a scheduled Hermes cron job (not GitHub Actions). Docs are refreshed only when the repo has code changes since the last update. Do not hand-edit generated OpenWiki pages unless explicitly asked; prefer updating source code/docs and letting OpenWiki regenerate.

<!-- OPENWIKI:END -->
