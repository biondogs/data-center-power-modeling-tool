# DC Power Modeler documentation

| Task | Guide |
| --- | --- |
| Choose a desktop package, transfer data or build installers | [Desktop and portability](../PORTABILITY.md) |
| Run from source or assess Docker limitations | [Installation](INSTALL.md) |
| Protect data, apply migrations or restore a backup | [Upgrade and recovery](UPGRADE.md) |
| Plan deployments, compare scenarios or export reports | [User guide](USER_GUIDE.md) |
| Trace stored inputs to quarterly results | [Architecture](ARCHITECTURE.md) |
| Change and test the application | [Developer guide](DEVELOPER_GUIDE.md) |
| Look up public actions and repository conventions | [Agent guide](../AGENTS.md) |
| Audit V15 workbook cells, exceptions and fixture extraction | [Model specification](MODEL_SPEC.md) |

The model specification describes the workbook. Its **Proposed data model**
is design context, not the installed schema. Check [schema.prisma](../prisma/schema.prisma)
and [migrations](../prisma/migrations/) for storage. [OpenWiki](../openwiki/quickstart.md)
is generated separately and may lag these guides.

## Historical records

These records preserve earlier decisions and findings. Do not use them as
setup instructions, a list of shipped features or evidence of current QA.

- [Implementation plan](implementation-plan.md)
- [Improvement plan](IMPROVEMENT_PLAN.md)
- [Real-time updates and export plan](superpowers/plans/2026-03-19-realtime-and-export.md)
- [Security audit](SECURITY_AUDIT.md)
