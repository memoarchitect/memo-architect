# CLI Reference

Two CLIs ship with the MEMO toolchain:

- **`memo-architect`** — project scaffolding, interactive workbench, static viewer, DHF generation, imports/exports, MCP server, and release tooling.
- **`memo`** (from `@memoarchitect/tools`) — headless SysML v2 compilation, closure validation, and CI checks.

Run both from your project root (the directory containing `model/methodology/project.sysml`). Every command supports `--help`.

---

## Project Setup & Configuration

| Command | Purpose |
|---|---|
| `memo-architect init <dir>` | Scaffold a new 1.0 SoS + per-system project (`--no-install`, `--toolchain.compiler`). |
| `memo-architect config get \| set \| unset` | View or set user/project settings (`--project`), such as `compiler` (`sysml-toolkit` / `syside`) or `syside.python`. |
| `memo-architect install [source]` | Install locked MEMO content or add an extension package from npm, git, or a local path. |
| `memo-architect lock` / `upgrade [version]` | Re-lock ontology/extension pins or upgrade Architect, Tools, and Ontology together. |
| `memo-architect convert` | Migrate project files to the current MEMO layout. |
| `memo-architect --list` / `examples` | List bundled and local reference examples. |

## Running the Workbench & Viewers

| Command | Purpose |
|---|---|
| `memo-architect dev` | Start the interactive workbench (`-p/--port`, `--no-open`, `--keep-alive`, `--read-only`, `--at <ref>`, `--release <record>`). |
| `memo-architect view [projects...]` | Export and serve (or write via `-o/--output`) the dedicated read-only Viewer. |
| `memo-architect open` | Choose interactively (or via `--mode dev\|read-only\|viewer`) how to open the project. |
| `memo-architect dashboard` | Start a local web launcher to manage Architect, Viewer, Jupyter, and Git-ref sessions. |
| `memo-architect jupyter` | Start JupyterLab for the project's `analysis/` folder (`-p/--port`). |
| `memo-architect repl` | Start an interactive query REPL against the compiled model. |
| `memo-architect build -o <dir>` | Build a static Architect bundle (`--standalone` inlines JS/CSS; writes `llms.txt` and `model.md`). |
| `memo-architect site` | Build a combined static site containing both Architect and the dedicated Viewer. |

## Validation, CI & Rules

| Command | Purpose |
|---|---|
| `memo validate .` | Compile and run closure/regulatory rules (`--format junit --output validation.xml`). |
| `memo compile .` | Run Stage 1 + Stage 2 compilation and check diagnostics. |
| `memo-architect check-change --base main` | PR impact gate: reports broken interfaces, reopened steps, affected releases, and new errors (`--fail-on breaking,errors,release --json`). |
| `memo-architect evaluate` | Evaluate model rules and constraints. |
| `memo-architect rules tailoring \| tailor` | Inspect or tailor rule severities and layer applicability. |

## DHF, Status & Model Operations

| Command | Purpose |
|---|---|
| `memo-architect dhf init \| preview \| lint \| status \| snapshot \| diff \| redline \| draft \| review-packet` | Full Design History File lifecycle from CLI. |
| `memo-architect status get \| set` | Read or update element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`). |
| `memo-architect element identities \| write` | Inspect stable element identities or write element updates. |
| `memo-architect interfaces <a> <b>` | Query every interface between two parts across any layer. |
| `memo-architect anatomy generate` | Generate anatomy packages from project selectors. |
| `memo-architect new requirement \| rule \| kind \| package \| plugin` | Scaffold EARS requirements, rules, ontology kinds, packages, or plugins. |
| `memo-architect ids rebase` | Renumber colliding IDs across Git branches. |
| `memo-architect migrate-layout` | Migrate legacy `.viewlayout` sidecars into native SysML views. |
| `memo-architect ontology show` | Display resolved kinds, relationships, and rules. |
| `memo-architect plugin list \| run` | List or execute installed Architect plugins. |
| `memo-architect pack` / `publish` | Pack or publish a MEMO package. |
| `memo-architect mcp` | Start the MCP server for AI coding assistants. |
| `memo-architect ask` / `generate` | Query the model or draft SysML v2 with an LLM. |

See [Import & Export](import-export.md) for all data-exchange commands, and [Scripts & Build Gates](../developers/scripts.md) for repository build scripts.
