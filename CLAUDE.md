# CLAUDE.md

## Project

SyncBridge's Node.js SDK (MIT, public): the npm packages module developers
use - `@syncbridge/common`, `runtime`, `syncbuild` (`spm`), `testing`,
`plugin-api` - in `packages/<name>`. Moved out of the private platform
repository (syncbridge-io/syncbridge, at
`~/dev/syncbridge/syncbridge`, beside this one) at 2.0.0, with a fresh history.

The platform consumes these packages from npm: the engine
(`syncbridge-engine`) and the cloud services there depend on them. Work
touching both is done by the same Claude session (named `syncbridge`):
the SDK change here, released first; the platform then takes the new
version. Until it is released, the platform and
[syncbridge-extensions](https://github.com/syncbridge-io/syncbridge-extensions) take
this repository's local builds.

## How to work here

- **Language**: talk to the user in Turkish; code, comments, commits and
  docs in English.
- **Commits**: Conventional Commits - `feat`, `fix`, `refactor`, `chore`,
  `dev`, `test`, `docs`, `style`, `perf`, with a scope when it helps
  (`feat(common): ...`). They decide the versions. No `Co-Authored-By`
  line. Ask before pushing; push with `--follow-tags`.
- **Public code**: everything here is read by module developers. Keep the
  READMEs right, and never commit secrets, internal addresses or notes
  about the private platform.
- **pnpm** installs and publishes. Siblings take each other by
  `workspace:` with an explicit range (`workspace:^2.32.0`); rman resolves
  it when it publishes.
- **Checks** before a commit: `pnpm test` (type check, then mocha),
  `pnpm run lint`, `pnpm run check`.
- **Builds** for the platform and the extensions: `pnpm run build`
  (plain tsc leaves `build/package.json` stale).
- A handoff note between sessions goes to `.claude/local/handoff.md`
  (git-ignored); a new session reads it first.
- A peer dependency on a sibling (`@syncbridge/common`): on its new major,
  move the dependents' ranges by hand first (`version.dependentRanges:
  keep`).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
