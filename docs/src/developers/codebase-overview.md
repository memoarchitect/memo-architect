# Codebase Overview

MEMO Architect is everything a person does with a MEMO model: the React
workbench, the viewer, the project server, authoring, import and export,
packaging, the design history file and the AI tools, and the `memo-architect`
command. What a model *is* (compiling it with the selected SysML compiler,
MEMO's semantic model, the rules and the standards report) lives in
`@memoarchitect/tools`, so the workbench can never become a second source of
truth about whether a model is valid.

## Where Architect sits

![Where Architect sits](../images/modeling/dev-stack.svg)

Dependency direction is strict — `@memoarchitect/ontology ← @memoarchitect/tools ← @memoarchitect/architect` — and
lower packages never import from higher ones. The legacy standalone `memo-tools`
repository is archived; `@memoarchitect/tools` now lives inside
`memo/packages/tools/` alongside `@memoarchitect/ontology`, and Architect pins
both exact versions.

## Repository layout

| Path | Purpose |
|---|---|
| `packages/web/src/views/` | Diagram canvas, layout engine, and model views |
| `packages/web/src/components/` | Reusable UI components |
| `packages/web/src/store/` | Zustand state and the WebSocket client |
| `packages/web/src/dhf/`, `analysis/`, `diagram/` | DHF review, analysis, and diagram feature areas |
| `src/bin/memo-architect.ts` | The `memo-architect` bin entry |
| `src/commands/` | `dev`, `view`, `open`, `build`, `config` and the other workbench commands |
| `src/commands/project/` | The project commands (`init`, `import`, `export`, `dhf`, `rules`, `new`, `mcp`, `upgrade`, `validate`, `evaluate`, `pack`, `publish`, …): options, wiring and output, over the engine |
| `src/engine/` | The engine the commands and the workbench run on: the project server and its protocol (`server/`, `protocol/`), authoring, import and export, packaging, `dhf/`, `analysis/`, plugins, `llm/` and `mcp/`. `index.ts` re-exports MEMO Tools beside it; `browser/` is what the web app reads |
| `dist/` | Prebuilt web assets bundled into the published package |
| `lib/` | Compiled CLI output |

## How the runtime fits together

`memo dev` calls `startProjectServer` (`src/engine/commands/dev.ts`),
which compiles and validates through MEMO Tools, as `memo` does, and points it
at the web client:

![How the runtime fits together](../images/modeling/dev-runtime.svg)

- The server compiles and validates the project and pushes model state over a
  WebSocket protocol whose messages are `src/engine/protocol/messages.ts`.
- The frontend derives diagrams and views with the pure functions in
  `@engine/browser` (`src/engine/browser/index.ts`), which re-exports
  `@memoarchitect/tools/browser` beside Architect's own.
- Edits flow back as operations; the `.sysml` files remain the source of
  truth.

## The import boundary

The web app imports **only** `@engine/browser` — never `src/engine/index.ts`
or the root export of `@memoarchitect/tools`, which contain `node:*` code that
must not reach the Vite bundle. Keep it that way: if a function you need is
Node-only, the feature belongs on the server side in `src/engine/`, exposed
through the protocol.

## Packaging

The published `@memoarchitect/architect` package contains the compiled CLI
(`lib/`) and the prebuilt web app (`dist/`) — the UI is served as static
assets, so installing the package requires no frontend toolchain.
`@memoarchitect/tools` owns the `memo` bin; this package owns `memo-architect`.
Neither provides the other's bin: npm refuses to install two packages globally
that provide the same command. `memo` finds the Architect installed beside it and
runs the file that `memo.commandLine` in this `package.json` names, which is the
one `memo-architect` runs. MEMO Tools does not depend on this package.

## Key technologies

| Concern | Choice |
|---|---|
| Language | TypeScript, ESM, Node.js ≥ 26 |
| UI | React + Vite |
| State | Zustand, synchronized over WebSocket |
| Parsing (in Tools) | Langium with a SysML v2 grammar |
| Testing | Vitest (unit and E2E) |
| Styling | Vanilla CSS |

## Local development

1. `pnpm install` at the repository root.
2. `pnpm run build` to compile the client and CLI.
3. `pnpm run example:dev` to open the workbench on the GPCA example, or run
   `memo dev` in any MEMO project.
4. `pnpm run test` for the Vitest suite.

For contribution guidelines, see
[Contributing](development/contributing.md).
