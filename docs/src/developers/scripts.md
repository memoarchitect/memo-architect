# Scripts & Build Gates

Every script shipped in the `memo-architect` repository is a cross-platform Node (`.mjs`) or Python (`.py`) script that runs on macOS, Linux, and Windows without shell-specific dependencies.

## Package Scripts (`pnpm run …`)

Run these from the `memo-architect/` repository root:

### Setup & Development

| Script | Command | Purpose |
|---|---|---|
| `setup` | `pnpm install && pnpm run build && pdm install` | Full first-time local setup: installs Node dependencies, builds all bundles and CLI, and creates the Python docs environment. |
| `dev` | `pnpm run example:dev` | Launches Architect against the local GPCA example project. |
| `example:dev` | `node scripts/run-gpca-example.mjs` | Copies the GPCA example into a disposable temp directory and starts `memo dev`. |
| `dev:web` | `vite --config packages/web/vite.config.ts` | Starts the Vite frontend dev server with HMR. |
| `architect` | `node lib/bin/memo-architect.js` | Runs the locally built `memo-architect` CLI directly. |

### Build & Packaging

| Script | Command | Purpose |
|---|---|---|
| `build` | `generate:notation` → `check:cache` → `build:client` → `check:bundle` → `build:client:standalone` → `build:viewer` → `build:cli` | Full production build and static guard pipeline. |
| `generate:notation` | `node scripts/generate-notation-registry.mjs` | Generates `packages/web/src/diagram/notation-bnf.generated.ts` from the vendored SysML v2 graphical BNF. |
| `build:client` | `vite build --config packages/web/vite.config.ts` | Builds the web workbench bundle into `dist/`. |
| `build:client:standalone` | `vite build --config packages/web/vite.standalone.config.ts` | Builds the single-file inlined standalone workbench into `dist-standalone/`. |
| `build:viewer` | `vite build` (canvas + viewer) | Builds the dedicated read-only Viewer bundle into `dist-viewer/`. |
| `build:cli` | `tsc -p tsconfig.architect.json && node scripts/make-bin-executable.mjs` | Compiles the Node CLI/server into `lib/` and sets executable bits on `bin` targets. |
| `prepack` | `pnpm run clean && pnpm run build` | Lifecycle hook that guarantees a clean full build before `npm pack`. |
| `clean` | `rm -rf dist dist-standalone lib` | Removes generated build artifacts. |

### Checks, Tests & Performance

| Script | Command | Purpose |
|---|---|---|
| `test` | `pnpm run test:web && pnpm run test:cli` | Runs both the web unit suite and the CLI/server Vitest suite. |
| `test:web` | `cd packages/web && vitest run` | Runs frontend React and library unit tests. |
| `test:cli` | `vitest run --config vitest.cli.config.ts` | Runs CLI, engine, MCP, and dev-server tests. |
| `test:coverage` | `cd packages/web && vitest run --coverage` | Runs the web test suite with coverage reporting. |
| `test:browser` | `playwright test` | Runs end-to-end Playwright browser tests. |
| `type-check` | `tsc --noEmit` (web + CLI) | Type-checks both TypeScript projects without emitting files. |
| `check:cache` | `node scripts/check-no-ontology-cache.mjs` | Fails if any web store persists server-owned ontology or model state in `localStorage`. |
| `check:bundle` | `node scripts/check-no-bare-imports.mjs` | Fails if any built JS chunk in `dist/assets/` contains an unresolved bare module specifier. |
| `check:budgets` | `node scripts/runtime-budgets.mjs` | Measures cold bootstrap and incremental rebuild latencies against CI runtime budgets. |

### Documentation & Versioning

| Script | Command | Purpose |
|---|---|---|
| `docs:serve` | `pdm run docs-serve` | Serves this Zensical documentation site locally with live reload. |
| `docs:build` | `pdm run docs-build` | Builds the documentation site strictly (`python -m zensical build --clean --strict`) into `docs/dist/` and adds the visit counter to its pages. |
| `version:sync` | `node scripts/sync-version.mjs` | Synchronizes the semantic version from `VERSION` into `package.json`, `pyproject.toml`, `README.md`, and docs. |
| `version:check` | `node scripts/sync-version.mjs --check` | Verifies all version markers match `VERSION` without modifying files (used in CI). |

---

## Repository Scripts (`scripts/`)

| Script | Usage | What it does |
|---|---|---|
| `scripts/generate-notation-registry.mjs` | `node scripts/generate-notation-registry.mjs` | Reads `SysML-graphical-bnf.kgbnf` from `@memoarchitect/tools` and verifies/generates the graphical BNF production constants used by the diagram renderer. |
| `scripts/check-no-ontology-cache.mjs` | `node scripts/check-no-ontology-cache.mjs` | Scans `packages/web/src/store/` to ensure Zustand `persist()` or browser storage never caches server-owned ontology or model state. |
| `scripts/check-no-bare-imports.mjs` | `node scripts/check-no-bare-imports.mjs` | Inspects every JS chunk in `dist/assets/` after `build:client` so no unresolved bare import (e.g., `import "web-worker"`) can ship to browsers. |
| `scripts/make-bin-executable.mjs` | `node scripts/make-bin-executable.mjs` | Sets `0755` executable mode bits on every `bin` entry in `package.json` after `tsc` compiles `lib/`. |
| `scripts/pack-standalone.mjs` | `node scripts/pack-standalone.mjs` | Builds Architect against published npm dependencies, packs the tarball locally, fetches exact dependency tarballs, and verifies the standalone install bundle. |
| `scripts/run-gpca-example.mjs` | `node scripts/run-gpca-example.mjs` | Locates `memo-gpca-example` (via `MEMO_EXAMPLES_ROOT`, sibling checkout, or bundled ontology), copies it to a temp directory, and launches `memo dev`. |
| `scripts/runtime-budgets.mjs` | `node scripts/runtime-budgets.mjs [--report]` | Benchmarks `coldBootstrap` and `incrementalProjectRebuild` on GPCA. Exits non-zero if a budget ceiling is exceeded; pass `--report` to print timings without failing. |
| `scripts/sync-version.mjs` | `node scripts/sync-version.mjs [--check]` | Propagates the version in `VERSION` across `package.json`, `pyproject.toml`, `README.md`, `docs/src/index.md`, and `docs/src/getting-started/installation.md`. |
| `scripts/tag-version-on-change.mjs` | `node scripts/tag-version-on-change.mjs [before-sha]` | CI helper that creates the `v<VERSION>` Git tag when `VERSION` changes relative to `[before-sha]`. |
| `scripts/check_docs.py` | `pdm run python scripts/check_docs.py docs/dist memo-architect` | HTML link and anchor checker run against the built Zensical site (`docs/dist/`) to catch broken internal links, missing assets, or invalid fragment anchors. |
| `scripts/add_visit_counter.py` | `python scripts/add_visit_counter.py docs/dist` | Adds the visit counter to every page of the built documentation, once per page. `docs:build` and the documentation workflow run it. |

See [CLI Reference](../cli/commands.md) for the user-facing `memo-architect` CLI commands.
