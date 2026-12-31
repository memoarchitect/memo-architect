# CLI Reference

Every command starts with `memo`:

- **MEMO Tools** (`@memoarchitect/tools`) provides `memo` with the commands that check a model: `compile`, `validate`, `toolchain`, `prune` and `ship-library`. CI needs nothing more.
- **MEMO Architect** (`@memoarchitect/architect`) adds all other commands: project setup, the workbench, the viewer, documents, imports and exports, the MCP server and release tooling. Without it, `memo` says how to install it.

`memo-architect` runs the same commands, so existing scripts keep working.

Run the commands from your project root (the directory containing `model/methodology/project.sysml`). Every command supports `--help`.

---

## Project Setup & Configuration

| Command | Purpose |
|---|---|
| `memo init <dir>` | Scaffold a new 1.0 SoS + per-system project (`--no-install`, `--toolchain.compiler`). |
| `memo config get \| set \| unset` | View or set user/project settings (`--project`), such as `compiler` (`sysml-toolkit` / `syside`) or `syside.python`. |
| `memo install [source]` | Install locked MEMO content, or add a package as a dependency from npm, Sysand, git or a local path. |
| `memo lock` / `upgrade [version]` | Re-lock ontology/extension pins or upgrade Architect, Tools, and Ontology together. |
| `memo convert` | Migrate project files to the current MEMO layout. |
| `memo --list` / `examples` | List bundled and local reference examples. |

## Running the Workbench & Viewers

| Command | Purpose |
|---|---|
| `memo dev` | Start the interactive workbench (`-p/--port`, `--no-open`, `--keep-alive`, `--read-only`, `--at <ref>`, `--release <record>`). |
| `memo view [projects...]` | Export and serve (or write via `-o/--output`) the dedicated read-only Viewer. |
| `memo open` | Choose interactively (or via `--mode dev\|read-only\|viewer`) how to open the project. |
| `memo dashboard` | Start a local web launcher to manage Architect, Viewer, Jupyter, and Git-ref sessions. |
| `memo jupyter` | Start JupyterLab for the project's `analysis/` folder (`-p/--port`). |
| `memo repl` | Start an interactive query REPL against the compiled model. |
| `memo build -o <dir>` | Build a static Architect bundle (`--standalone` inlines JS/CSS; writes `llms.txt` and `model.md`). |
| `memo site` | Build a combined static site containing both Architect and the dedicated Viewer. |

## Validation, CI & Rules

| Command | Purpose |
|---|---|
| `memo validate .` | Compile and run closure/regulatory rules (`--format junit --output validation.xml`). |
| `memo compile .` | Run Stage 1 + Stage 2 compilation and check diagnostics. |
| `memo check-change --base main` | PR impact gate: reports broken interfaces, reopened steps, affected releases, and new errors (`--fail-on breaking,errors,release --json`). |
| `memo evaluate` | Evaluate model rules and constraints. |
| `memo rules tailoring \| tailor` | Inspect or tailor rule severities and layer applicability. |

## DHF, Status & Model Operations

| Command | Purpose |
|---|---|
| `memo dhf init \| preview \| lint \| status \| snapshot \| diff \| redline \| draft` | Work with the Design History File from the command line. |
| `memo status get \| set` | Read or update element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`). |
| `memo element identities \| write` | Inspect stable element identities or write element updates. |
| `memo interfaces <a> <b>` | Query every interface between two parts across any layer. |
| `memo migrate [dir]` | Change a project made with an older MEMO to fit the installed version. `memo upgrade` runs it. `--dry-run` lists the changes only. |
| `memo new requirement \| rule \| kind \| package \| plugin` | Scaffold EARS requirements, rules, ontology kinds, packages, or plugins. |
| `memo ids rebase` | Renumber colliding IDs across Git branches. |
| `memo migrate-layout` | Migrate legacy `.viewlayout` sidecars into native SysML views. |
| `memo ontology show` | Display resolved kinds, relationships, and rules. |
| `memo plugin list \| run` | List or execute installed Architect plugins. |
| `memo pack` / `publish` | Pack or publish a MEMO package. |
| `memo mcp` | Start the MCP server for AI coding assistants. |
| `memo ask` / `generate` | Query the model or draft SysML v2 with an LLM. |

See [Importing Data](import/index.md), [Exporting Data](export.md), and [Scripts & Build Gates](../developers/scripts.md).
