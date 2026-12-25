<p align="center">
  <strong>MEMO Architect</strong><br>
  <em>Architecture-centric, System-as-Code MBSE workbench &amp; DHF engine for regulated medical devices</em>
</p>

<p align="center">
  Put your real system architecture at the center of safety and compliance. Federate PLM BOMs,
  CycloneDX SBOMs, ALM/CSV requirements, bench telemetry, and Jupyter analyses in Git &mdash;
  review live diagrams and ISO 42010 books in the browser, and export audit-ready Word/PDF DHF documents.
  <strong>It&rsquo;s a compiler for your assurance stack.</strong>
</p>

<p align="center">
  <code>memo-architect 1.0.0</code> &middot; MIT &middot; System-as-Code MBSE &middot;
  ISO 14971 &middot; IEC 62304 &middot; IEC 62366 &middot; FDA Cybersecurity &middot; ISO/IEC/IEEE 42010
</p>

<p align="center">
  <a href="https://memoarchitect.com/">Product website</a> &middot;
  <a href="https://memoarchitect.com/memo-architect/features-capabilities/">Features &amp; Capabilities</a> &middot;
  <a href="https://memoarchitect.com/memo-architect/">Documentation</a> &middot;
  <a href="https://github.com/memoarchitect/memo-architect">GitHub repository</a> &middot;
  <a href="https://www.npmjs.com/package/@memoarchitect/architect">npm package</a> &middot;
  <a href="https://memoarchitect.com/blog/">Blog</a> &middot;
  <a href="https://memoarchitect.com/community/">Community</a>
</p>

---

> **1.0.0 Stable Release (SemVer).** Installs matching `@memoarchitect/ontology@1.0.0` and `@memoarchitect/tools@1.0.0` automatically — one install gives you the complete stack.

## MEMO on the web

| URL | What it shows |
|---|---|
| [memoarchitect.com](https://memoarchitect.com/) | The MEMO website: the products, the install commands and the release notes |
| [memoarchitect.com/memo](https://memoarchitect.com/memo/) | The ontology and tools documentation |
| [memoarchitect.com/memo-architect](https://memoarchitect.com/memo-architect/) | The MEMO Architect documentation |
| [memoarchitect.com/memo-gpca-example](https://memoarchitect.com/memo-gpca-example/) | The live GPCA infusion pump model in a read-only Architect |
| [memoarchitect.com/memo-surgical-robotics-example](https://memoarchitect.com/memo-surgical-robotics-example/) | The live surgical robot and robot cell models in a read-only Architect |

## Adopt only what you need

| Package | Capability | Repository |
|---|---|---|
| [`@memoarchitect/ontology`](https://www.npmjs.com/package/@memoarchitect/ontology) | Portable SysML v2 ontology, rules, viewpoints, and templates | [Docs](https://memoarchitect.com/memo/) · [Repository](https://github.com/memoarchitect/memo) |
| [`@memoarchitect/tools`](https://www.npmjs.com/package/@memoarchitect/tools) | SysML v2 compilation, semantic model, rule validation, and `memo` CLI | [Docs](https://memoarchitect.com/memo/) · [Repository](https://github.com/memoarchitect/memo/tree/main/packages/tools) |
| [`@memoarchitect/architect`](https://www.npmjs.com/package/@memoarchitect/architect) | Interactive workbench, diagram viewer, and `memo-architect` CLI | [Docs](https://memoarchitect.com/memo-architect/) · [Repository](https://github.com/memoarchitect/memo-architect) |

`VERSION` is the sole release-version source for this repository. Run
`pnpm version:sync` after changing it; CI validates pull requests with
`sysml-toolkit` and publishes new versions to npm automatically when merged to
`main`.

Architect reuses the parser, semantic model, validation, document, and project
operations from Memo Tools. The React application provides presentation and user
interaction; it does not maintain a second engineering model.

## Current repository relationship

- Architect pins exact npm releases of `@memoarchitect/tools` and
  `@memoarchitect/ontology`.
- This repository contains no Tools or Ontology git submodules.
- A standalone Architect clone builds and tests entirely from npm dependencies.

## Capabilities

- **Architecture-centric & per-system workspaces:** Scope Logical, Software, Hardware, Interfaces (ICDs), UI Screens, SOUP, and DHF cleanly by System of Systems and constituent system.
- **Nested System Explorer & Focus Mode:** Drill infinitely from top-level SoS down to boards and modules; click directly into child blocks full-screen during live design reviews.
- **V&V Test Workflows & Transitive Coverage:** Categorize tests by `TestCategoryKind` (software, hardware, firmware, system, cybersecurity, usability, …) and `TestLevelKind` (unit, integration, system), link tests directly to functions (`ExercisesFunction`), and resolve transitive `Test → Function → Requirement` coverage.
- **Federated data importers:** Import CSV spreadsheets, CycloneDX SBOM JSON, Hardware BOM JSON, SPECTRA, and XMI models with dry-run previews — no rip-and-replace.
- **Audit-ready DHF Workbench:** Assemble ISO 13485 / ISO 14971 DHF packets per system and export live Word (`.docx`), PDF, HTML, and Markdown documents directly from the model.
- **Interactive Books, Diagrams & DSM:** Render BDD, IBD, action-flow, sequence, state, behavior tree, DSM, and curated ISO/IEC/IEEE 42010 books (`memo-architect view` for shareable read-only export).
- **CI Change Impact, Jupyter & MCP:** Run `memo-architect check-change --base main` in pull requests, launch JupyterLab against live model data, and connect AI coding tools over Model Context Protocol (`memo-architect mcp`).
- Run the same validation and export operations through the CLI or the workbench.

### Jupyter analysis

Projects created with `memo-architect init` include seven notebooks under
`analysis/Samples/`: overview and quality reports, architecture hotspots,
change-impact exploration, charts, an SVG ownership graph, and an inventory
table with CSV export. Open **Apps & Tools › Jupyter Notebooks** in Architect: it starts
JupyterLab for the project itself (on a free port, protected by a token) and stops it when
Architect exits. `memo-architect jupyter` starts only JupyterLab. JupyterLab must be
installed (`pip install jupyterlab`); set `MEMO_JUPYTER_BIN` if `jupyter` is not on `PATH`.

The model notebooks follow the project's compiler setting.

## Explore and read

Start in **Nested System Explorer** to inspect one system. Open **Books** to choose a book linked to that system. **Tiles** presents the available viewpoints. **Book** opens a searchable reader with one section per selected view. See [reading, editing and exporting books](docs/src/users/viewpoints-diagrams.md).

## Opening a project

From any MEMO project directory:

```bash
memo-architect dashboard        # Local browser launcher for Dev, Read-only, Viewer, JupyterLab, and Git SHAs
memo-architect dev              # Interactive workbench with live reload
memo-architect dev --read-only  # Live workbench, read-only
memo-architect dev --at v1.2.0  # Read-only workbench at a Git SHA, tag, or branch
memo-architect view             # Dedicated book viewer (chapters, pages, diagrams)
memo-architect open             # Terminal menu to choose dev, read-only, or viewer
memo-architect jupyter          # JupyterLab for the project's analysis/ notebooks
memo-architect build --output dist --standalone  # Static read-only Architect bundle
```

## Examples and reference models

Minimal diagram examples ship inside `@memoarchitect/ontology` (for example
`standard-sysml-diagrams`). List what is bundled and open one with:

```bash
memo-architect examples
memo-architect --example standard-sysml-diagrams
```

Full end-to-end reference models live in their own repositories rather than
being embedded in `@memoarchitect/ontology`:

| Reference model | Repository |
|---|---|
| GPCA infusion pump | [`memoarchitect/memo-gpca-example`](https://github.com/memoarchitect/memo-gpca-example) |
| Surgical robotics | [`memoarchitect/memo-surgical-robotics-example`](https://github.com/memoarchitect/memo-surgical-robotics-example) |

Clone a reference model repository and run `memo-architect dashboard` (or
`dev` / `view`) inside it, or set `MEMO_EXAMPLES_ROOT` to the parent folder
containing the clone.

From an Architect development checkout, use the package script, which runs the
locally built CLI:

```bash
pnpm architect examples
pnpm architect --example standard-sysml-diagrams --keep-alive
```

`--keep-alive` keeps the development server running if the browser temporarily
disconnects, such as when a tab is backgrounded or the computer sleeps. Without
it, the server waits 10 seconds for a client to reconnect before shutting down.

Where a bundled example is opened from depends on where the ontology resolves:

- **A local checkout** (a sibling clone or workspace link) is served **in
  place**, so edits are real and can be committed. The path is printed on
  startup.
- **An installed package** under `node_modules` is copied to a disposable
  directory first and the copy is discarded on exit, so a dependency is never
  modified.

Pass `--read-only` to force the disposable copy even from a checkout, and
`--port` to choose a port.

Every view is addressable, so any page can be bookmarked or shared while the
app is running — `/dashboard`, `/ontology`, `/dhf`, `/statistics`,
`/catalog/<family>/<shortId>` for an element, `/diagrams/<type>/<id>` for a
diagram. Back and Forward work as expected.

## Repository layout

```text
package.json                   @memoarchitect/architect — the sole package in this repo
packages/web/                  internal React workbench source
src/                           Architect CLI, launcher dashboard, and engine commands
viewer/                        dedicated companion book viewer (`memo-architect view`); modules in viewer/src/,
                               built into one offline page, dist-viewer/index.html, with
                               Architect's read-only canvas (packages/web/src/viewer-canvas) for views
docs/                          Zensical documentation source (`docs/src/`) and architecture notes
```

## Development quick start

Requires Node.js 26 or later (see `engines` in `package.json`) and pnpm 9 or later.

```bash
git clone https://github.com/memoarchitect/memo-architect.git
cd memo-architect
corepack enable
pnpm install
pnpm run build
pnpm run test
```

Local tests use `MEMO_TEST_COMPILER`, then `MEMO_TOOLCHAIN_COMPILER`, then
SysIDE. To match CI, set `MEMO_TEST_COMPILER=sysml-toolkit` and
point `MEMO_SYSML_TOOLKIT_WASM` at the extracted WASM package directory.
Shared tests run with the selected compiler.

Run Architect commands from a project checkout:

```bash
pnpm architect -- dashboard
pnpm architect -- dev
pnpm architect -- view
pnpm architect -- build --output dist --standalone
```

## Documentation

The Zensical documentation is published at **[memoarchitect.com/memo-architect](https://memoarchitect.com/memo-architect/)**:

- [Documentation home](https://memoarchitect.com/memo-architect/)
- [Installation](https://memoarchitect.com/memo-architect/users/installation/) · [Running a project](https://memoarchitect.com/memo-architect/users/running/) · [Command line usage](https://memoarchitect.com/memo-architect/users/cli-usage/)
- [Feature tour](https://memoarchitect.com/memo-architect/users/features/) · [Workbench UI](https://memoarchitect.com/memo-architect/users/ui-usage/) · [Viewpoints and diagrams](https://memoarchitect.com/memo-architect/users/viewpoints-diagrams/)
- [Layers and their questions](https://memoarchitect.com/memo-architect/users/layers/) · [Choosing elements](https://memoarchitect.com/memo-architect/users/elements/) · [Connecting elements](https://memoarchitect.com/memo-architect/users/relationships/)
- [Worked GPCA example](https://memoarchitect.com/memo-architect/users/gpca-example/)
- [How Architect works](https://memoarchitect.com/memo-architect/concepts/architect/) · [Release notes](https://memoarchitect.com/memo-architect/release-notes/)
- [Contributing](https://memoarchitect.com/memo-architect/developers/development/contributing/) · [Product website](https://memoarchitect.com/memo-architect.html)

## License

MIT © 2026 memoarchitect

See [documentation development and rollback](PUBLISHING.md).
