# Command Line Usage

Every command starts with `memo`. MEMO Tools provides the ones that compile and
validate a model, which is what CI runs. MEMO Architect adds the others: the
workbench, static viewers, `init`, `import`, `export`, `install`, `dhf`, `rules`,
`evaluate`, `pack`, `new` and more. `memo-architect` runs the same commands.

Run them from the project root—the directory containing
`model/methodology/project.sysml`, the project's native entrypoint.

## Discover what is available

```bash
memo --help
memo --list
```

`--list` (or `memo examples`) prints the examples bundled with the
installed ontology package and how to run each.

## Create a project

```bash
memo init my-device
```

`init` always creates a new, empty project; to look at a worked model, open an
example with `--example` instead. `init` creates `package.json`, `memo.package.yaml`, `memo.lock.yaml`,
`syside.toml`, the `model/` skeleton and `analysis/Samples`, then installs the
ontology. `--no-install` skips the install; `--toolchain.compiler sysml-toolkit` or
`syside` chooses the compiler. See [Start a New Project](new-project.md).

## Open a project

```bash
cd my-device
memo dev
```

| Option | Default | Meaning |
|---|---:|---|
| `-p, --port <port>` | `3000` | HTTP port for the workbench. |
| `--no-open` | off | Start the server without opening a browser. |
| `--keep-alive` | off | Keep running after the last browser tab closes. |
| `--experimental` | off | Switch on every feature marked experimental. No feature is marked so today. |
| `--read-only` | off | Open the working model read-only: everything can be browsed, nothing changed. It still reloads as files change. |
| `--at <ref>` | — | Open the model as it was at a commit, tag or branch, read-only. |
| `--release <record>` | — | Open the version a release record names, read-only. |

Architect requires a project. Running it with no command, `--example` or
`--list` prints help instead of starting an empty workbench.

## Read a project in the viewer

```bash
memo view
memo view --output review-book
```

The viewer is a book of the model for someone who reads it rather than edits
it: chapters from the project's viewpoints, a page per view with its diagram,
and every element written out in plain words. Without `--output` it exports the
project to a temporary folder and serves it; it shows the model as it was when
it started, so run it again after editing. With `--output` it writes the viewer
and the exported models to that folder and stops; exporting more projects into
the same folder adds them to its model list.

The books you save in Architect are in the viewer too, under **Books by the
project**, with the same chapters and views in the same order. The overview shows
the model check's errors, warnings and notes, and the sidebar shows the revision:
a code that changes only when the exported content does, and the Git commit, with
`+changes` when the files differ from it.

An element's address uses the ID you gave it (`#e-HZ-001`), so a link still opens
the same element after other elements are added, removed or renamed. An element without its
own ID uses one from `memo.identity.yaml`, which renaming it in SysML replaces.

If a model compiles to nothing, the command names the file and line, writes the
other models and ends with an error.

| Option | Default | Meaning |
|---|---:|---|
| `[projects...]` | the current folder | Project folders to export. |
| `-o, --output <dir>` | — | Write the viewer to this folder instead of serving it. |
| `-p, --port <port>` | `3000` | HTTP port. |
| `--no-open` | off | Start the server without opening a browser. |

The viewer is not `build`: `build` ships the Architect workbench itself with the
model in it.

## Choose how to open a project

```bash
memo open
memo open --mode read-only
```

`open` asks whether to open Architect to edit (`dev`), Architect read-only
(`dev --read-only`) or the viewer (`view`), then does exactly what that command
does. Without a terminal, in a script or a launch configuration, there is no
one to ask: pass `--mode dev`, `--mode read-only` or `--mode viewer`, or it
stops with an error. It takes the options of `dev`.

## Launch from a browser dashboard

```bash
memo dashboard
memo dashboard --port 4000 --no-open
```

`dashboard` starts a local web launcher for the current project. From one
browser page you can start, open, inspect logs for, and stop:

- **Architect (Dev)** — `memo dev`
- **Architect (Read-only)** — `memo dev --read-only`
- **Dedicated Viewer** — `memo view`
- **JupyterLab** — `memo jupyter`
- **A Git SHA, tag, or branch** — `memo dev --at <ref>`

It also runs model validation and builds static bundles (standalone Architect,
static Viewer, or a combined site with a landing page linking both). Stopping
the dashboard (`Ctrl-C`) stops every session it started.

| Option | Default | Meaning |
|---|---:|---|
| `-p, --port <port>` | `3000` | Dashboard HTTP port. |
| `--no-open` | off | Start the dashboard without opening a browser. |
| `--experimental` | off | Forward `--experimental` to launched Architect instances. |

## Open an example

```bash
memo --example standard-sysml-diagrams --read-only
```

Clone [GPCA](https://github.com/memoarchitect/memo-gpca-example) and [robotics](https://github.com/memoarchitect/memo-surgical-robotics-example) into a common parent directory. Run these commands from that directory or set `MEMO_EXAMPLES_ROOT` to its path. Start one example at a time.

| Command | Project folder |
|---|---|
| `memo --example gpca` | `memo-gpca-example/` |
| `memo --example surgical-robotics` | `memo-surgical-robotics-example/surgical-robotic-system/` |
| `memo --example robot-cell-family` | `memo-surgical-robotics-example/robot-cell-family/` |

Use **Books** in the workbench to read a linked book. Use `memo --list` to see bundled keys and locally available reference projects.

An example from an installed package opens in a disposable copy, so the
dependency is never modified. A writable local ontology checkout opens in
place; `--read-only` forces the disposable copy.

## Validate and compile

```bash
memo validate .
memo validate . --format junit --output validation.xml
memo compile .
```

`memo validate` runs the compiler (stage 1) and then MEMO's closure rules.
See [Validation and Closure](validation.md).

## Check a change in CI

```bash
memo check-change --base main
memo check-change --base main --fail-on breaking,errors,release --json
```

Measures the working tree against the commit it branched from on `--base`, as Architect's
Projects and Impact view does: what the change reaches, the interface contracts it breaks,
releases that need a new release, method steps it reopens, and the rule findings it adds or
clears. It exits 1 when something `--fail-on` names is found (breaking interface changes and
new errors by default; also `warnings` and `release`), so a pull request job can run it as is.
The job needs the git history back to the base (`fetch-depth: 0` on GitHub).

## Choose the compiler

```bash
memo config set compiler sysml-toolkit            # just for you
memo config set compiler syside --project     # for everyone on the project
memo config get
```

The project's setting wins over yours; yours applies where the project names
none. The **Compiler** control in the top bar does the same.

## Import, export and documents

```bash
memo import template elements --output element-template.csv
memo import csv requirements.csv --dry-run
memo export json --output model.json
memo export dot --output model.dot --viewpoint VP-LOG
memo export dhf --format docx          # every document: docx, pdf, html or md
memo export doc DOC-ICD-001 -f pdf    # one document by its id: docx, pdf, html or md
memo export dhf --release relPumpD -f md   # the design history of one release
memo export spectra --of assessmentScope     # draft SPECTRA tables of one scope or system: csv, json or sysml
memo import spectra tables.zip -o model/imported.sysml   # SPECTRA tables as a new SysML file
```

`import spectra` writes one new file, only when it compiles with the project, and never changes a file that is there.
`--dry-run` shows the result first. [Mapping to SPECTRA](https://memoarchitect.com/memo/ontology/spectra-mapping/) says
which MEMO element fills each column, and what does not come back.

See [Import Existing Data](importing-data.md) and [DHF Workbench](dhf-workbench.md).

## Other project commands

| Command | Purpose |
|---|---|
| `memo repl` | Start an interactive REPL against the compiled project model. |
| `memo site` | Build a combined static site containing both Architect and the dedicated Viewer with a landing page. |
| `memo config get \| set \| unset` | Read, set, or clear user or project configuration (`--project`). |
| `memo status get \| set` | Inspect or update element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`). |
| `memo element identities \| write` | Inspect stable element identities or write element updates programmatically. |
| `memo interfaces <a> <b>` | List every interface between two elements, of any kind or layer. |
| `memo migrate-packages [dir]` | Move a project from before 1.2 to the separate packages: imports, dependencies and [anatomy](../modeling/extensions/anatomy.md). |
| `memo install [source]` | Install locked MEMO content, or add a package as a dependency from npm, Sysand, git or a path. |
| `memo lock` / `upgrade [version]` | Re-lock the ontology, or move to one release of Architect, Tools and Ontology. |
| `memo convert` | Convert or migrate project files to the current MEMO layout. |
| `memo ontology show` | Show the resolved kinds, relationships and rules. |
| `memo ontology export owl \| xml \| sysand` | Export the resolved ontology as OWL, XML, or a Sysand package. |
| `memo import kpar \| csv \| csv-rel \| source \| spectra \| behavior-tree \| ea \| cameo \| sysand \| owl \| template \| diff` | Import external models, CSV tables, SPECTRA tables, behavior trees, Enterprise Architect / Cameo exports, Sysand packages, or OWL ontologies. |
| `memo export json \| dot \| dhf \| doc <id> \| spectra \| behavior-tree` | Export the compiled model, Graphviz DOT, DHF packets, individual documents, SPECTRA tables, or behavior trees. |
| `memo dhf init \| preview \| lint \| status \| snapshot \| diff \| redline \| draft` | Initialize, lint, preview, snapshot, diff, redline and draft documents. |
| `memo new requirement \| rule \| kind \| package \| plugin` | Scaffold an EARS requirement stub, consistency rule, ontology kind, package, or plugin. |
| `memo rules tailoring \| tailor` | Inspect or tailor consistency rule severities and applicability. |
| `memo plugin list \| run` | List installed Architect plugins or run a plugin command. |
| `memo evaluate` / `pack` / `publish` | Evaluate project rules, pack a distributable bundle, or publish a MEMO package. |
| `memo ids rebase` | Renumber a branch's ids that clash with the target branch's. |
| `memo migrate-layout` | Move diagram layouts from `.viewlayout` companions into the views. |
| `memo mcp` | Serve the model to AI coding tools (see [AI Coding Tools](mcp-cursor.md)). |
| `memo ask` / `generate` | Ask about the model, or draft SysML, with an LLM (see [Intelligence and AI](ai-features.md)). |

Every command has `--help`. For repository build, check, and release scripts, see [Scripts and Build Gates](../developers/scripts.md).

## Start only JupyterLab

```bash
memo jupyter
```

Starts JupyterLab for the project's `analysis` folder without the workbench,
prints the URL, and stops JupyterLab on Ctrl-C. `memo dev` already
starts Jupyter when you open **Jupyter Notebooks**. `-p, --port` fixes the
port; set `MEMO_JUPYTER_BIN` to use a `jupyter` that is not on `PATH`. See
[Analysis Tools](analysis-tools.md#jupyter-starts-for-you).

## Build a static viewer

```bash
memo build --output dist
memo build --output review-viewer --standalone
```

| Option | Default | Meaning |
|---|---:|---|
| `-o, --output <dir>` | `dist` | Output directory. |
| `--standalone` | off | Inline JavaScript and CSS into `index.html`. |
| `--experimental` | off | Switch on every feature marked experimental. |

Keep the source commit, the lock file and the build command with the review
record.

The build also writes `llms.txt` and `model.md` beside `index.html`: the same model as text,
for an AI agent that reads the build without an MCP client.
