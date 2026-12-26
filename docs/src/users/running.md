# Running a Project

MEMO keeps the model in ordinary project files. Run the CLI for repeatable
operations and Architect when you need interactive exploration.

## Start Architect

From a model project:

```bash
memo-architect dev
```

The default address is `http://localhost:3000`. To select a port or avoid
opening a browser:

```bash
memo-architect dev --port 4173 --no-open
```

To look at an earlier state of the model without checking it out, open it
read-only at a commit, tag or branch:

```bash
memo-architect dev --at v1.2.0
```

To browse the working model without being able to change it, for a review
or a demonstration, open it read-only. It still reloads as the files change:

```bash
memo-architect dev --read-only
```

Open **Books** inside Architect to read the books linked to the selected system. For the separate generated viewer, run the command below or
let `memo-architect open` ask which of the three you want (see
[Command Line Usage](cli-usage.md#choose-how-to-open-a-project)):

```bash
memo-architect view
```

To launch and switch between Dev, Read-only, Viewer, JupyterLab, and pinned
Git commits from one browser page, start the launcher dashboard (see
[Command Line Usage](cli-usage.md#launch-from-a-browser-dashboard)):

```bash
memo-architect dashboard
```

The server watches project SysML files. After saving a change, confirm that the
model reloads and review any new validation findings.

## Validate without the UI

```bash
memo validate .
```

For automation:

```bash
memo validate . --format junit --output validation.xml
memo validate . --format json --output validation.json
```

## Build a static review

```bash
memo-architect build --output review-site
```

Use a static build for a bounded review snapshot. Keep the source commit,
resolved dependency lock, and build command with the review record.

Static builds include system navigation, shared books, shared viewpoint articles and the model glossary and references. Review those files before distribution. Personal pages in `dashboards/user/` stay local. In a static book use **Open view** to inspect a diagram. Return to the live project to edit the selection or diagram and rebuild to distribute changes.

## Run an example

Where the example opens from depends on how the ontology resolves. An **installed
package** under `node_modules` is copied to a disposable directory, so edits never touch
the dependency. A **local checkout** is served **in place**, so edits are real — the path
is printed on startup. Pass `--read-only` to force the disposable copy either way:

```bash
memo-architect --example gpca
memo-architect --example standard-sysml-diagrams
memo-architect --example gpca --read-only
```

`memo-architect --list` prints every bundled example. The examples are the
quickest way to learn the workbench before opening your own project.
