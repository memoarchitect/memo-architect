# MEMO Architect 0.26: workbench guide

Architect is the visual workbench for a model stored in SysML v2 files.
The ontology supplies its types and rules; Tools supplies compilation and model services.
This guide describes the 0.26.1 release and its main workflows.
Check your configured package registry for availability before you install that version.

## Prepare a project

1. Check the [prerequisites](prerequisites.md).
2. Follow the [installation guide](installation.md).
3. If the project uses an earlier release, commit its source and locks.
4. Preview the upgrade.

   ```bash
   npx memo-architect upgrade 0.26.1 --dry-run
   ```

5. Apply the upgrade when the target version is available.

   ```bash
   npx memo-architect upgrade 0.26.1
   ```

6. Apply the [ontology migration](https://memoarchitect.com/memo/reference/migration-0.26/).
7. Validate the upgraded model.

   ```bash
   npx memo validate .
   ```

8. Start Architect from the project directory.

   ```bash
   npx memo-architect dev
   ```

The default address is `http://localhost:3000`.
Use `--port 4173 --no-open` to select another port without opening a browser.
The server watches source files and rebuilds the model after changes.

For a separate learning session, list the bundled examples with `memo-architect --list`.
Use `memo-architect --example gpca --read-only` to request a disposable example copy.
A local checkout example otherwise opens in place, where edits affect its source.

## Check the compiler and scope

The Compiler control selects SysIDE Pro or OpenSysML.
Use `memo compile --probe` to inspect provider availability and versions.
An explicit compiler selection does not silently fall back when it fails.
See [running a project](running.md) for configuration and personal overrides.

Choose the system you are working on before you assess coverage or add traces.
A system of systems has its own scope as well as constituent systems.
A `VirtualSystem` groups existing systems by reference and can root a workspace.
It does not move their definitions or own their parts.

## Navigate the model

The sidebar groups method layers as the ontology declares them.
Open a layer to see its pages, then use element links to inspect a particular record.
Personal preferences in `memo.user.yaml` retain folded groups and hidden layers.

| Area | Main question |
| --- | --- |
| Context and Operational | Who interacts with the system, and what happens in use? |
| Functional | What must the system do, and what passes between functions? |
| Logical | Which responsibilities and interfaces organize the design? |
| Implementation | Which software, hardware and UI elements implement it? |
| Realization | What is built, where does it execute, and what physically hosts it? |
| Assurance | Which requirements, risks, controls and evidence apply? |
| Views | Which authored diagrams or interface descriptions support a review? |
| Documents | Which project documents assemble the model information? |

See [layers](layers.md), [elements](elements.md) and [relationships](relationships.md) for the underlying model choices.

## Review architecture trees

Logical and Implementation open on nested read views.
Implementation separates the hardware and software trees.
Realization arranges hosting, deployment and build placements from the model's relationships.

1. Select the working system.
2. Open the relevant layer.
3. Use **Open to** to select a useful depth.
4. Select a box to inspect its details and cross-layer badges.
5. Open a line to inspect the relationships it represents.
6. Use **Show only** to narrow the drawing by kind or property value.

Filtering changes the view, not the model.
An exported diagram includes a legend and the active view restrictions.
**Mark changes since** compares the model against a Git reference.

| Change mark | Meaning |
| --- | --- |
| Added | The element is new. |
| Changed | The element's own text changed. |
| Affected | A changed relationship, definition or dependency reaches the element. |
| Holds a change | The element contains an added or changed element. |

Deleted relationships appear in the removed list with their endpoints.
They cannot remain drawn as current connections.
Read the findings as engineering evidence; a mark alone does not establish the severity of a change.

## Make a checked source change

An element page has **Attributes**, **Relations**, **Views** and **SysML** tabs.
Attributes follow the kind's declared types, including enumerations, Booleans and quantities.
The Relations tab lists allowed relationships in both directions.
The Views tab links to authored views that show the element.

1. Select the element or the layer's create action.
2. Enter the intended change.
3. Check the proposed owner or source destination.
4. Review **Your change** and the compiler result.
5. Save when the preview is accepted.
6. Review the rebuilt model and its findings.

The SysML tab supports an in-place **Edit here** path for editable project source.
Library elements remain read-only.
An attribute edit preserves unrelated declaration text.
A change to a used definition's inherited attribute can ask you to review the affected usages first.

If compilation fails, resolve that failure before you assess current rule results or attempt further writes.
A retained last-good model can show earlier information.

## Connect design layers

Use allocations and typed interfaces to state the design intent explicitly.

| Intent | Relationship or action |
| --- | --- |
| Assign a function to a logical part | Allocation |
| Describe what implements a logical component | `RealizedBy` |
| Describe the built unit containing software | `BuildsInto` |
| Place a deployment unit on a processing node | `DeploysTo` |
| Place software or a runtime environment on its execution host | `DeployedOn` |
| Place a processing node on a physical assembly | `HostedBy` |
| Replace an underspecified implementation connection | **Make precise** |

The next release renames the deployment relations and removes `HostedBy`. See
[Next release](../release-notes.md#next-release).

The Logical read view can propose connections from functional flows.
Review the evidence before you accept a proposal.
**Make precise** asks for the interface and port types, then writes the applicable ports and links.
Check the result and any reported partial-write problem.

0.26.0 makes AADL counterparts, cloud services and container deployment part of core architecture.
Messaging and ROS 2 remain optional middleware.
See [software](../modeling/layers/software.md), [deployment](../modeling/layers/deployment.md) and [middleware](../modeling/middleware/messaging.md).

## Close validation findings

A layer groups open items by the rules applicable to its method steps and subjects.
Each finding offers the action declared by its rule, or a link to open the element.
Actions include **Place under**, **Allocate to…**, **Realize by…**, **Make precise**, **Yes / No**, and **Create and link**.

1. Read the rule and the element it judges.
2. Decide what engineering fact is missing or incorrect.
3. Use the offered action or open the element.
4. Review the written source.
5. Check the finding after the model rebuilds.

Some gaps require more than one step or a change on the element page.
Use the [validation guide](validation.md) and `memo validate --explain-rule <rule-id>` for details.
Do not create unsupported traces to increase a completeness percentage.

## Create and organize project documents

Project documents live in `dhf/documents/`.
Reusable project templates live separately in `dhf/templates/`.
A template definition is not an existing project document.

1. Open **Documents**.
2. Select **+ New Document**.
3. Select a built-in template, a project template or a blank document.
4. If you need a reusable template, choose **Add new template**.
5. Review the resulting document and its model scope.

Built-in templates are grouped by medical-device workflow category.
The **MEMO templates** switch controls whether those templates appear in the creation wizard.
Its `memoTemplates` preference can be personal or project-wide.
Project templates retain category, standard, header, footer and logo metadata.
Uploaded branding assets reside in `assets/branding/`.

For a multi-system model, check the document's `systemId`.
`{{system.name}}` and `{{system.shortId}}` use that system context.
Do not assume a document describes every system in the project.

## Insert diagrams and interfaces

Use **Insert from Model** in the document toolbar or project template editor.
Select an existing view or part and choose the content to insert.

For a diagram, the query can request:

- `diagram`: picture only, the default;
- `description`: authored description only;
- `both`: picture and description;
- `full`: picture, description and an exposed elements table.

`caption` controls the title and caption; `height` sets the preview height.
Unknown options, invalid values and missing views produce errors in every mode.
Both `memo-query` blocks and inline `{{diagram:…}}` directives use the same checks.

**Views > Interfaces** describes a selected part's ports and connected parts.
Filter by port type or a connected part, then use **Create interface document**.
The created document contains separate blocks for overview, ports, port descriptions, connected parts, characteristics and gaps.
Use its Notes section for authored explanations.

The model supplies the generated content.
Port direction words come from the ontology's `MemoDirectionWords` metadata.
Resolve a generated gap by editing the model.
See the [DHF workbench reference](dhf-workbench.md) for complete query examples and template frontmatter.

## Export a review artifact

Review the live document before export.
Word export supports the template's logo, running header and footer with page fields.
PDF export needs an available Chromium browser.

```bash
npx memo-architect export doc DOC-ARCH-001 --format docx --output build/review
npx memo-architect export doc DOC-ARCH-001 --format pdf --output build/review
```

Replace the example identifier with the document's actual identifier.
To share the model as a static viewer:

```bash
npx memo-architect build --output review-site
```

Record the source commit, package locks, compiler version and validation results with the exported review material.
A generated document or static viewer still needs your project's review and approval process.

## Continue with a focused guide

| Task | Guide |
| --- | --- |
| Explore all workbench features | [Feature tour](features.md) |
| Author and inspect diagrams | [Viewpoints and diagrams](viewpoints-diagrams.md) |
| Work with documents and templates | [DHF workbench](dhf-workbench.md) |
| Connect AI coding tools | [MCP tools](mcp-cursor.md) |
| Automate validation and exports | [Tools 0.26 guide](https://memoarchitect.com/memo-tools/start/release-0.26/) |
| Review the release changes | [0.26.1 and 0.26.0 release notes](../release-notes.md#0261) |
