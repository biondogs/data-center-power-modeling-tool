---
type: Documentation
title: Quickstart
description: Entry point for the Data Center Power Modeling Tool OpenWiki. Covers setup, navigation, core concepts, and links to documentation sections.
resource: /README.md
tags: [quickstart, overview, setup, navigation]
---

# Quickstart

The **Data Center Power Modeling Tool** is a Next.js web application for modeling hardware deployments, power consumption, cooling overhead, and capital costs across multiple data center sites over quarterly time horizons. Users create isolated planning **scenarios**, add hardware **line items** (GPUs, CPUs, storage, networking), and run the engine to produce quarterly projections of IT power, facility power, utility costs, and capacity utilization.

## Setup

```bash
npm install
npx prisma migrate dev
npx prisma db seed
npm run dev
```

The app runs at `http://localhost:3000`. Environment variables are loaded from `.env` (see `docs/INSTALL.md` for Docker setup and `PORTABILITY.md` for desktop builds).

## Architecture at a Glance

| Layer | Tech |
|---|---|
| Framework | Next.js 16 (App Router, standalone output) |
| Frontend | React 19, shadcn/ui, Tailwind CSS v4, Recharts 3 |
| Forms | React Hook Form + Zod 4 |
| Data fetching | TanStack Query (React Query) |
| Database | SQLite via Prisma 6 |
| Testing | Vitest 4 |
| Deployment | Electron desktop installers (macOS/Windows, `PORTABILITY.md`) / Docker |

## Navigation

- **[`Architecture`](architecture/overview.md)** — App routing, V15 engine modules, ScenarioView decomposition, data flow diagram, Electron packaging.
- **[`Data Model`](data-model.md)** — Prisma schema (8 models incl. quarterly profiles/rates and activity masks), entity relationships, business concepts, engine calculation formulas.

## Core Concepts

**Scenario** — A sandboxed planning exercise. Each scenario has its own sites, line items, and assumptions. Scenarios are independent; changes never leak across them.

**Site** — A data center location within a scenario (e.g., BayView, Mt.Wash). Sites store power capacity limits (IT, electrical, cooling, rack space), baseline legacy loads, and electricity rates.

**Line Item** — A hardware deployment row: links a catalog item to a site with a start quarter and an inclusive end quarter (both optional), and a quantity that may be fractional. The engine projects per-quarter power, capex, and capacity from these.

**Quarterly granularity** — All time references use `YYYYQ#` format. Projections are computed per quarter from `horizonStart` to `horizonEnd`. Sites may store per-quarter capacity profiles and electricity rates; when absent, the engine derives them (rates escalate each Q3 by the inflation assumption).

## Existing Documentation

The repository ships with detailed documentation in `docs/`:

- `docs/ARCHITECTURE.md` — System architecture deep dive
- `docs/MODEL_SPEC.md` — V15 workbook calculation contract
- `docs/DEVELOPER_GUIDE.md` — Development workflows
- `docs/USER_GUIDE.md` — End-user guide
- `docs/INSTALL.md` — Setup and deployment
- `docs/UPGRADE.md` — Upgrade and recovery (V15 migration rules)
- `PORTABILITY.md` — Desktop installers and data transfer

## Backlog

- **Test coverage** — Key suites exist (`lib/engine/*.test.ts`, `lib/actions.*.test.ts`, `prisma/upgrade.test.ts`, `components/scenario/model.test.ts`) but are not tracked as structured documentation.
- **Docker/deployment** — `Dockerfile`, `docker-compose.yml`, `entrypoint.sh`, `PORTABILITY.md`, and the Electron packaging scripts exist but deployment steps are not yet wiki-ified. Source: `docs/INSTALL.md`, `electron-builder.yml`.