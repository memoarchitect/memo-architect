# Release notes

Versioned under [semantic versioning](https://semver.org/). From 1.0 a breaking change raises the major number, an addition raises the minor and a correction raises the patch. Before 1.0 a breaking change to the ontology raised the minor number. Every release is tagged in the repository. The notes for all three packages are also on [memoarchitect.com/releases.html](https://memoarchitect.com/releases.html).

## 2.0.0

Uses MEMO Ontology and Tools 2.0.0 exactly, and installs them.

**Update a project with `memo upgrade`.** It brings a project from any 1.x version to 2.0, makes the changes the new ontology needs, and lists each one. Commit your project first. [Moving to 2.0](https://memoarchitect.com/memo/reference/stability/#moving-to-20) lists the names that changed. A project that imports `memo::*` and uses the common types needs no change.

**The pages and what they do are the same.** Nothing was removed from Architect.

### Changed

- **The ontology is organized as the MEMO V-model**: the five layers from operational to realization, the five disciplines, and one package for each. `import memo::*` still brings in all of it, now with clinical procedures and the extended risk records.
- **Architect always uses the ontology it comes with**, because its pages and documents build on it. That also holds when the `package.json` of a project lists another version. Architect then says which versions the project lists and which are in use, in the terminal and at the top of the app. Your own packages and extensions are read as before. A release opened from the history still uses the versions of that release.
- **Residual risk is checked** also when a `Risk` states its residual estimate itself. A project can have new findings from the three rules on residual risk.
- **Document templates** come from the package of their layer or discipline. The template ids are the same.
- **The clinical extension no longer brings in the anatomy structures.** `memo upgrade` adds the packages of the body systems to a project that uses them.
- **`memo upgrade`** moves each MEMO package to its own version and adds the folders of the new packages to a `syside.toml`. The packages share the first number only: see [Versions and releases](https://memoarchitect.com/memo/reference/versions/).

### Corrected

- **A new note, comment or rationale is saved again.** It was refused, because Architect also sent a short description, which these types do not have.

## 1.2.2

Uses MEMO Ontology and Tools 1.2.2 exactly.

### Corrected

- **A project with anatomy starts and opens pages as fast as others.** Architect 1.2.0 and 1.2.1 also loaded anatomy for words in comments and in quoted text, such as `Head` or `Trunk`. That could be 25,000 types, a start of a minute or more, and pages that stopped responding. Only the structures that the model names are loaded now.
- **Home, Clinical Procedures, Cybersecurity, Requirements and Risk** open quickly also in a project that uses thousands of types.

## 1.2.1

Uses MEMO Ontology and Tools 1.2.1 exactly. The anatomy is now one package per organ system.

### Changed

- **A project can install only the anatomy it uses**, for example `@memoarchitect/extension-anatomy-cardiovascular`. `@memoarchitect/extension-anatomy` brings in all of them, so a project that uses it does not have to change. See [Anatomy](modeling/extensions/anatomy.md).
- Every MEMO package is small enough for Sysand, so the anatomy, clinical and risk analysis packages can be installed from there too.

## 1.2.0

Uses MEMO Ontology and Tools 1.2.0 exactly. The methodology and each extension are now packages of their own.

**Update a project** with `memo upgrade`. It installs the packages the project uses, adds the imports it needs, and replaces generated anatomy with the anatomy package. If the update from 1.1 stops at `memo lock`, run `memo migrate-packages`, `npm install` and `memo lock`.

### Changed

- **`import memo::*` brings in the ontology only.** A file that uses methodology names also imports `memo_methodology::*`.
- **`memo install` and the Ontology page** add a package as a dependency of the project, in npm or in Sysand. They no longer copy or link it into a `memo_packages` folder. A package of the project's own in that folder keeps working. A package from a local path needs a `package.json`.
- **Removing a package** on the Ontology page removes the dependency. A folder of the project is never deleted.
- **`memo anatomy generate` is gone.** The anatomy package has every class.
- A new project lists the ontology and the methodology in `package.json`.

### Added

- `THIRD-PARTY-NOTICES.md` in the package names the work of others that MEMO Architect contains, with each license.

- **`group_by: component`** in a `memo-query` block with `display: grouped` lists ports and interfaces under the component that has them. `component` also works as a column. Two components with the same name are told apart by the part that holds them.

### Fixed

- The document preview shows the groups of a grouped table. It showed one plain table, while the exported document had the groups.
- **System pages** list the same parts in the tile, the count, the list and **Breakdown**. Parts written inside a part usage, parts composed elsewhere and parts that a part references were missing from some of them.
- A system that a group names, and a capability that a system realizes, are listed once.
- **The nested system explorer** shows one layer at a time: the logical parts, the hardware or the software. Hardware and software open on the system that realizes the logical part and no longer inside it. Every system is listed, a click in the tree opens that part in its place, and connectors between parts without ports are drawn.
- **Diagram colors:** connectors take the color that the legend or a style of the view gives them.
- **Flow diagrams:** steps at the same height no longer cover each other, a line that skips steps runs beside them, long performer names and lane titles fit, and an action that a step performs is not drawn as a loose step.
- **Screen views** draw the screen they are about. They drew the first capture in the model.
- A table cell shows the value that the model takes from another element.

## 1.1.0

Uses MEMO Ontology and Tools 1.1.0 exactly. Update from 1.0.0: that version accepts MEMO 1.1.0 but cannot read its document templates.

### Changed

- **Every command starts with `memo`.** `memo-architect dev` is now `memo dev`. `memo-architect` still works and runs the same commands. On a computer with a global install, run `npm install -g @memoarchitect/tools @memoarchitect/architect` once: `memo` comes with MEMO Tools.
- **Existing project templates can show more rows.** `kind:` in a `memo-query` block now reads a kind and every kind that specializes it, the kinds your own model declares included. Before, it read only elements of exactly that kind, so a table on `PhysicalPort` left out a `Usb2Port`. This corrects the missing rows. `memo-query` is a [draft feature](https://memoarchitect.com/memo/reference/stability/), so its behavior can change in a 1.x release. To leave kinds out of a table, name them in the new `except:`, such as `except: SOUPSoftwareModule`.
- **Breaking:** `memo dhf review-packet`, and `memo export dhf` in a project without documents, write no files and say how to start a document. They wrote documents that left out part of the model. `memo export dhf` writes every document that you started from a template, and `memo export doc <id>` writes one.
- The import of a BehaviorTree.CPP file names each part it cannot carry over, and refuses format 3, a `DOCTYPE` and a node that it cannot tell apart.
- This release depends on one exact version of MEMO, so `memo upgrade` writes exact versions into a project.

### Added

- `memo dhf lint` reports a template whose `disciplines:` or `document_kind:` names something the ontology does not declare. Such a document was missing from its page without a message.

### Fixed

- **Security:** a website open in the same browser could connect to a running Architect, read the model and change it. Every page that Architect starts on your computer now answers only its own page. `memo dhf preview` could also be opened from other computers; it now listens on this computer only. Architect no longer opens through a proxy with another host name; a port forwarded to `localhost` works.
- **AI edits:** the changes that an AI assistant proposes can be reviewed, applied and discarded again, on **Pending changes** beside the Model Assistant. No page showed them.
- **Bulk import** never writes over a file. The import of a spreadsheet writes a new file in `model/imports/`, and stops when the package name is taken. The import of an SBOM or a hardware BOM asks before it replaces an earlier one. An imported ID becomes a name in the MEMO spelling (`REQ-001` becomes `req001`) and the original is kept as `providedId`. A column that the kind does not have is named in a warning and left out, and the file imports the packages it needs.
- **Graph queries** in a `memo-query` block count elements: `COUNT(r)` counted two elements with one name as one. A kind, a relationship, an attribute, a variable or a column that nothing declares is an error; it gave an empty table. A comparison with a missing value selects nothing, so `r.status <> 'draft'` leaves out an element without a status. The live preview of a document and `memo dhf lint` accept graph queries; both refused them.
- **Standards:** a clause that a document cites and the clause library does not have is named, in `memo validate --standards`, in the standards tables of a document and in `memo dhf lint`. It disappeared without a message.
- **`memo dhf preview`** shows the documents, as `memo export dhf --format html` writes them. Every document read “Template not found”, and `--port` had no effect.
- **`dhf status`, `snapshot`, `diff`, `redline` and `draft`** read the kinds and relations that each document template reads, so they no longer ask for kinds that MEMO does not have. The count of untraced requirements, also shown in the console, over MCP and to the AI assistant, follows the relations of the model; it counted every requirement as untraced.
- **Regulated devices** are on the Documents page. They were on an older page that nothing linked to, which is gone.
- **Numbers over time.** **Record these numbers** on **Statistics** saves the number of elements, relationships and violations, and the completeness, in `memo.health.yaml`. Once the file is committed, the page shows the change since the last recorded commit on the main branch, and a line through the earlier ones. A dashboard with `{{widget:stats}}` shows them too.
- **What passes between two steps.** On a scenario's page, select a step and use **Passes on** to name what it hands to another step. The page also shows what a step receives. The model gets an output, an input and the flow between them.
- **Allocate several functions at once.** On an **Allocation** page, pick functions one by one or with **Pick all**, then a target. They are saved together, with one rebuild, and so are the components and parts of the Implementation and Realization layers. What cannot go there is named and stays picked.
- **Import** knows `status` and the other attributes that every element has. An imported `status` column was left out with a warning.
- A list in columns has no line above its first row, and the tabs of the risk and cybersecurity pages stay on one row at about 1200 px.
- Properties no longer offers to change the kind of an element, a save does not move the fields, and an edit that is refused is not sent again with the next one.
- Several quick edits to one element are all saved. The second edit could be refused until the page had the result of the first. A change made outside Architect still gives a warning.
- The export of a behavior tree writes port values and blackboard entries, and the import keeps every port. Both lost some.
- A hazard that is linked to a usage of the system of systems counts in the hazard step of the guide.
- A step in Operational reuses a performer that the model shares, and keeps the performer's kind.

## 1.0.0

The first stable release. It uses MEMO Ontology and Tools 1.0.0. The ontology has breaking changes: [Move a model to MEMO 1.0](https://memoarchitect.com/memo/reference/migration-1.0/) gives the steps, and [What stays the same in 1.x](https://memoarchitect.com/memo/reference/stability/) says what later releases can change.

### Changed

- **Apps & Tools** in the top bar is the one menu, with the pages grouped by what they are about. **All apps & guide** (`/apps`) describes each page.
- Every feature is on: Ontology, Import, Design Review, Statistics, Model Diff and Next step no longer need `--experimental`. A person can switch one off in **Settings › Features**.
- Clinical Procedures, Operational and Functional are separate pages with one design. A clinical procedure reads as a book, with its workflow, scenarios and steps.
- Requirements, risk, Human factors, Verification and validation, Context, Functions, Logical, Software and Hardware have their own pages beside **Guided Pathways**.
- SOUP and SBOM are separate pages. SOUP has the library, and the SOUP in each system with its requirements, defects, traceability, and risk and segregation.
- **Design History** is now **Releases**.
- Architect reads and writes the new relationship names `PackagedIn`, `DeployedOn` and `RunsOn`. The Deployment page offers the part that contains a processing node, in place of `HostedBy`.
- **Breaking:** The `opensysml` compiler provider is removed. Architect supports `sysml-toolkit` and `syside`.
- The heading of a box in a diagram uses the SysML notation, such as `«part» pump : InfusionPump`.
- Saving a document template no longer relaunches the app.

### Added

- **Verification & Validation** adds dedicated **Test workflows & scenarios** (`/verification/workflows`) and **Function → Test coverage** (`/verification/function-coverage`) views with `TestCategoryKind` (`software`, `hardware`, `firmware`, `system`, `cybersecurity`, `usability`, …) and `TestLevelKind` (`unit`, `integration`, `subassembly`, `system`) filters, live transitive `Test → Function → Requirement` resolution, and inline `ExercisesFunction` / `VerifiedBy` linking.
- **Per-system scoping & Focus Mode:** Logical, Software, Hardware, Interfaces (ICDs), UI Screens, SOUP, and DHF all scope cleanly by System of Systems and constituent system; Nested System Explorer adds full-screen **Focus Mode**; **Glossary & Acronyms** (`/glossary`) gets a dedicated page.
- **Hardware BOM JSON importer:** Import structured Hardware BOM JSON directly into SysML v2 alongside CycloneDX SBOM and CSV importers.
- **Cybersecurity** shows one system or the whole model: threats by STRIDE category, the attack surface worked out from the architecture, stored information and trust boundaries, and the triage of vulnerabilities. It reads vulnerabilities from CycloneDX and writes the decisions as OpenVEX. It also exports draft tables based on SPECTRA as CSV, JSON or SysML, and lists what the model does not state. `memo-architect export spectra` and `memo-architect import spectra` do the same from the command line, both ways.
- **Risk** brings the ISO 14971 libraries, the risk estimates, the hardware and software failure modes, the use-related risks and the clinical harms together, as sheets or in the explorer.
- **Nested System Explorer** opens a system as an internal block diagram and goes down through its logical, hardware and software parts.
- A nested system view, written in the model as `MemoNestedSystemView`, opens the same drawing from the view list and in books.
- A view can reuse a smaller view, or declare one in its body, and shows its parts too.
- An exported diagram keeps the colours of its ports. They came out black.
- **BOM** lists the hardware parts of a system, and **SBOM** imports a CycloneDX file.
- **Capabilities** and **Features** list what systems provide, and which systems realize it.
- Behavior trees and state machines are drawn from the logical layer, with the function each state or node invokes. A `MemoBehaviorTreeView` opens one tree from the view list.
- `memo-architect export behavior-tree` and `import behavior-tree` exchange a behavior tree with BehaviorTree.CPP. Both are a draft.
- The SOUP page shows the versions that each API call was checked against, and adds a version of a SOUP item.
- **Glossary** (`/glossary`) lists the terms and abbreviations of the model.
- A `memo-query` block accepts graph queries, and shows the result as a table, a graph or a chart. This is a draft.
- **Verification & Validation** has **Add test run**.
- `memo-architect status` reads and sets the lifecycle status of an element.
- **Settings › Colors** sets the color of a layer or an element kind. Diagrams have a legend.
- **Risk** and **Cybersecurity** each have a **Documents** part. It lists the documents of the chosen system that belong to that page, and the MEMO templates that no document was started from yet. A document that belongs to both, such as the threat model, shows on both pages.
- Documents number their sections, views and tables, and can include a glossary, abbreviations and standards.
- The document templates have a **Reports & Studies** group and a **Labeling & User Documentation** group.
- The `standard-sysml-diagrams` example has a sample of each kind of diagram.

### Fixed

- Lines in a diagram go around the boxes in their way, and names stay clear of lines and of each other.
- Opening a diagram no longer rewrites its saved layout.
- A count in an exported document keeps its `label:`, and a count of nothing reads 0.
- Documents write the values of an enumeration in plain words, in the preview and in the export: `information disclosure`, not `ThreatCategoryKind::informationDisclosure`.

## 0.30.4

- Offline viewers now show project and ontology source references without local checkout or installation paths. Moving a project to another directory keeps the same content revision. Re-export existing viewers to remove paths from older copies.

## 0.30.3

- This release uses MEMO Ontology and Tools 0.30.2.
- Architect checks new diagrams against their declared MEMO view definitions. Context diagrams select explicit boundary interactions.
- Explore shows functional decomposition and execution order separately. Flow previews start centered with the list collapsed.
- Block definition diagrams and functional trees support Tree, Nested and Table displays. They open one level deep by default.
- The offline viewer uses the Architect canvas. Contents shows each viewpoint’s audience and the chapters missing from the model.
- The viewer (`memo-architect view`) shows the books the project saved in Architect, page by page in the author's order.
- The viewer shows the real number of errors, warnings and notes from the model check. Before, it always said 0 errors and 0 warnings.
- A model that compiles to nothing fails `memo-architect view` and `memo-architect site` with the compiler's error. Before, an empty model was exported without a message.
- Links to elements and views in the viewer use their IDs, not their position, so they keep working when the model changes. Links saved from an earlier viewer open a page that says the element isn't there.
- The viewer names the revision and Git commit it was exported from.

## 0.30.2

- UI Screens opens as a reader, laid out like the Books: the software heads its screens, each screen is a chapter and its regions are numbered sections. A region's page shows the region cut out of the screen capture, with its summary and description; a region with no description says so.
- **Edit screen** opens the editor on the same screen and region. The **Regions** panel beside the canvas names and describes each region; text is saved when you leave a region, and **Done** returns to the reader.
- Adding a short description to an element is saved again. Before, the first one was written where the compiler refused it; clearing one now removes it.

## 0.30.1

- In a hosted or standalone Architect, such as the live example sites, the system cards, Explore and other links open their page again. Before, each click added the site's folder to the address and the page did not change.

## 0.30.0

- Start at Home and choose a system in System Explorer to browse its architecture, documents and related views.
- Open Books to see the books explicitly linked to a system. Switch between Tiles and Book to browse viewpoints as chapters and read views as sections.
- Open **Launcher** from the Tools menu to reach the launcher dashboard: the one that started this Architect, or a new one for the project.
- Uses MEMO Ontology and MEMO Tools 0.30.1. An attribute typed by an ISQ quantity, such as a duration, is offered with its unit again.
- The launcher lists the examples from MEMO in one scrolling row under **Examples from MEMO**; each opens in a disposable copy. `memo-architect --list` names every MEMO example once.
- The vehicle example is gone: the IBD example is MEMO's `infusion-system-ibd`.
- A connector's own routing type is kept when you leave the view right after changing it; an earlier, still-queued save no longer writes the old connectors back.
- Diagram editors show where data goes: trace data through the functions that take and give it, inspect a flow's payload on its connector, and move between layers.
- Hosted and standalone examples retain their book links. Shared tests use the selected compiler locally and SysML Toolkit in CI.

## 0.27.0

### Added

- `memo-architect view` opens a project in the viewer: a book of the model, with chapters from its viewpoints, a page per view with its diagram (each one can be maximized), and every element in plain words. `--output` writes it to a folder instead.
- `memo-architect dev --read-only` opens the working model read-only; it still reloads as files change, and the server refuses every change.
- `memo-architect open` asks whether to open Architect to edit, Architect read-only, or the viewer; `--mode` answers for a script.

### Changed

- The project commands (`init`, `import`, `export`, `dhf`, `rules`, `new`, `mcp`, `upgrade` and the rest) live in Architect (`src/commands/project/`), and so does the engine they and the workbench run on (`src/engine/`): the workbench's server and protocol, authoring, import and export, packaging, calculation evaluation, the design history file and its documents, plugins, the AI tools and the MCP server. MEMO Tools compiles and validates, and Architect builds on it. Every command keeps its name, options and help. The messages that came from MEMO Tools no longer name a program: a lock is updated with "the lock command", a missing project is scaffolded by "the `init` command", and a document's unrendered diagram reads "open the project in the workbench to view".
- `memo-architect evaluate`, `memo-architect pack` and `memo-architect publish` replace `memo evaluate`, `memo pack` and `memo publish`, with the same options. `memo-architect publish` and `memo-architect import kpar` name `memo-architect pack` in their help.
- `memo-architect validate` is `memo validate` with the same options; its `--standards` counts the clauses the project's documents cite (their front matter, or their template's) beside the model's `ConformsTo` claims. `memo validate --standards` now counts only the model's claims, so a clause only a document cites shows as unclaimed there. Every report Architect shows (`memo-architect export dhf`, a document's `memo-standards` block, the device DHF) counts both, as before.
- `check:budgets`, the gate on the server's runtime budgets, runs here (`scripts/runtime-budgets.mjs`).

## 0.26.2

### Added

- Dashboards and markdown previews export to Word, PDF, HTML or Markdown, with their diagrams drawn in, and **Create document** saves a dashboard as a document in the DHF Documents workbench.
- IBD: a **Bypass delegates** toggle draws connections straight to inner endpoints instead of through binding and delegate ports.
- IBD: parts and ports take their colours and line styles from a model's `ColorStyle` (through `@MemoStyle`), parts can show an image, and a legend explains the connector styles.
- IBD: a manually dragged port or part within 10px of making a connector straight snaps onto it.
- IBD: a connector that crosses a container boundary without a delegate port is flagged (rule AR-IBD-002, from the 0.26.2 ontology).

### Changed

- IBD connectors are solid by default; they are dashed only for `bind` or with flow animation on.
- IBD parts never overlap a sibling, dense containers wrap their parts, and routing avoids container header bars.

### Fixed

- IBD collapse and toggles, and the walkthrough overlay.

## 0.26.1

### Added

- The [0.26 workbench guide](users/release-0.26.md): setup, architecture editing, validation, interface documents, project templates and review exports.

### Fixed

- `memo-architect export dhf` resolves diagram references and interface sections, from MEMO Tools 0.26.1. In 0.26.0 the command-line export reported every view missing.
- A clean build marks the `memo-architect` CLI executable. The compiler writes no mode bits, so a project that links a local checkout got "Permission denied" from `npx memo-architect` after `pnpm clean && pnpm build`.

## 0.26.0

### Added

- Core AADL software and hardware types, cloud services and container deployment follow the 0.26.0 ontology. Messaging and ROS 2 use optional middleware packages.
- **Views > Interfaces** describes a part's ports, connected parts, characteristics and gaps, and creates an interface document with one query block per section.
- **Insert from Model** inserts diagram and interface references in documents and project templates. Diagram references support picture, description, both, or both with an exposed elements table. Missing views and invalid options are reported in every mode.
- The New Document wizard groups templates by category and provides a **MEMO templates** switch. Reusable project templates retain category, standard, header, footer and logo metadata.
- Project branding uploads are stored under `assets/branding/`. Word exports render cover and header logos, running headers and footers with page fields. Documents can select a system context with `systemId`.

### Changed

- **A downloaded diagram carries only the styles it uses.** Each element keeps only what would draw differently without it, so the arm's Realization is 31 KB with its legend, not 184 KB, and a document's diagram is no longer megabytes for a few boxes.
- **The Realization read view is drawn like the others**: each board holds what it hosts, each node what is deployed to it, each unit what is built into it, with the tag saying which, and Open to, Show only, Mark changes since and download work on it.
- **Change marks say how a box is touched.** Added and Changed are for a box whose own text changed; Affected is for one at the end of a changed link, a usage of a changed definition, or one the change reaches; Holds a change is for a box that holds an added or changed one. The page and the exported legend show a swatch for each mark drawn. The removed list names a deleted connection with its two ends, and only what this layer drew.
- **Saving a used definition asks only when its usages inherit the change**: an attribute its kind declares. A label, short description or doc saves at once. The question lists each user as a link to its page: a port with the part it is on, an interface definition once with its ends.
- **Saving an attribute on the element page changes that line and nothing else.** It used to rewrite the whole declaration: it dropped a subsetting (`:> component`), moved the attributes above the identity, wrote `attribute redefines`, and respelled units it was not asked to change. What Architect writes for links, use cases, workflows and steps also names each element as briefly as it resolves there, and no longer adds imports.
- **An element added from the Model Explorer is named from its label**, as everywhere else: "RTOS" is declared `part rtos`, not `part logicalcomponent_ab12c`. Any element created without a name of its own is named the same way, unique in its package.
- **Every assurance page creates and links its kinds**: Requirements, Safety and risk, Cybersecurity and V&V show a "Create in this layer" bar with the layer's kinds from the ontology, each opening the New element form. A kind the system cannot own (a hazard, a requirement) goes in the system's package and is scoped to the system with `ScopedTo`, so it shows in the system's scope.
- **An open item offers "Create and link"** when its rule asks for a relation (a control with no verification case, say): the New element form, offering the kinds that relation's other end accepts, and then the link. A rule about an attribute offers "Open the element".
- **"+ <kind>" opens one New element form everywhere**: the name and its SysML name (derived, editable, checked unique where it goes), the kind (its SysML construct from the ontology, so a requirement kind writes a `requirement`), where it goes (inside the system, or a package), the attributes the kind requires (which may be left blank), and "What will be written", the compiler-checked preview. Create writes it; a gap's "Create and link" links it as well. It replaces the guided layer's name prompt and the old part-only form.
- **The SysML tab shows an element's declaration with its lines, and "Edit here" changes it in place**: the change is previewed and saved only when the compiler accepts it; "Open in editor" opens the file. A library or dependency element is read-only, with its source. The Views tab lists the authored views that show the element, each opening in the editor.
- **The Relations tab lists an element's links by the type of item at the other end**, one card per stereotype (the ontology kind, so systems typed by the project's own definitions share one «System» card), the same block as the Properties panel. Each link shows the id the model shows (an authored provided id), the generated short id beside it when they differ, its name, and its relationship with the direction. One search narrows the links and lists elements to add by id, provided id or name, each with only the relationships the ontology allows; + opens a dialog with the item types as checkboxes and one search box that lists matching items as you type; types reached by a specifically typed relationship, or already linked, come first, and the rest wait under More types. A usage is offered only usages, never a definition.
- **An element's violations are a tab**, Violations, with a count on the tab, listing each rule it breaks, worst first, with the rule id, what the rule asks, and a way to the Relations tab when a link would fix it. They no longer sit in a banner above the tabs.
- **An element's page has tabs: Attributes, Relations, Views and SysML.** Attributes lists every attribute the element's kind declares and inherits, from the ontology, required or optional, each entered the way its type says: a pick list for an enumeration, Yes / No for a Boolean, a number and a unit for a quantity. A rule finding that reads an attribute shows on its field. A change shows "Your change", the SysML it would write and the compiler's verdict, and Save is offered only when the compiler accepts it.
- **A functional flow says what passes from one step to the next.** On the Functional flows page each arrow between two steps reads what it carries, or "order only". In the steps table, the row between two steps asks what passes: nothing, an item that exists, or a new item named there. Saving writes, beside the step order, a functional exchange (`flow planToDrive : FunctionalExchange from step1.commandOut to step2.commandIn`), the `out` and `in` parameters the two functions lack, and the new item as an `InterfaceItem`, every file in one checked change. Moving or removing a step clears what passed along the two arrows it touched.
- **Proposed connections say what passes.** On a read view each proposal is labelled by the items its exchanges carry. Steps that only follow one another are proposed too, under **Order only**, folded.
- **Start the function tree asks for the top function's name**, and the Functional page says when a system's functions are already allocated inside it but are not one tree yet, listing those first.
- **Mark what changed on a read view.** **Mark changes since** a git ref (HEAD by default, so uncommitted edits) tags each box that was added or changed, each box the change reaches ("Affected"), and each box holding one, and draws added or changed connectors in the change colour. What was removed is listed. The export carries the marks and says since what. The measurement is the Change page's.
- **Saving an attribute of a used definition asks first.** It names what uses the definition (usages, ports, interfaces, flows) and in how many files; every one inherits the change. Cancel leaves it unsaved.
- **Show only what matches, on a read view.** **Show only** narrows the drawing to the parts of one kind, or holding one value (Safety class: C, Complexity: high), with what holds them. The choices are read off the parts drawn; nothing is written.
- **An exported diagram carries a legend.** Below the drawing, the file names the element types drawn in their colours (or the view's own legend, when it names one), and a read view adds what its tags count and what the drawing is narrowed to. SVG, PNG and PDF all carry it.
- **Make a connection precise from the read view.** Select a part: its connections that no interface joins yet are listed with **Make precise**. Name the interface, pick its kind (what the ontology allows between a port on each part, most specific first) and, if you like, a part inside either side it reaches. Architect writes an `out` port on one part and an `in` port on the other (conjugated where the interface says so), the interface in the part that holds both, and a `bind` in each side whose inner part you picked. The connection stays. If a write fails, the page says what was written and what was not.
- **The Logical read view proposes the connections the functional flows call for.** Where a flow passes between functions allocated to two parts that nothing connects, the parts are listed under **Proposed connections** with the flows behind them; **Accept** writes a connector the ontology allows, in the part that holds both, naming them as that part does.
- **A read view adds parts where they belong and shows one part's connections.** Select a box: **+ <kind>** declares a new part inside it, of the kinds the ontology lets it hold within the layer, never loose at package level. **Show connections across levels** draws only that part, what it connects to and what holds each, until **Back to the whole layer**. The interconnection diagram's **Add part…** writes through the same path.
- **The read views say more and export.** Each box carries what another layer allocates to it, by kind (`System function 2`), and what it allocates to (`Realized by 1`); hover a badge for the names. **Open to** Level 1, 2 … All folds the drawing to a depth. Clicking a line lists the connections it stands for, each opening in the inspector.
- **A diagram shown read-only can be downloaded.** Read views, dashboards and documents have a download button beside the zoom controls that saves the drawing, as shown, as SVG.
- **Connector labels read as words on every diagram.** A connector with no name of its own reads as its relationship or item type's label ("Logical connector", "Logical exchange item"), and a line drawn for several connections names what they carry with the count ("Interface item · 2"), instead of "2 connections".
- **The Realization layer opens on a read view.** It shows what the chosen system is deployed and built as: each board holds the processing nodes it hosts, each node the units deployed to it, each unit the modules built into it, from the system's own parts outward. Its open items include a unit deployed nowhere, a module built into nothing and a node no board hosts. The deployment page is Realization's **Edit** page.
- **One colour per element type, everywhere.** Diagrams, the explorer, lists, dashboards, the ontology browser and the read views draw an element in its kind's colour from the ontology, and a layer in the ontology's layer colour. Architect no longer keeps palettes of its own. A view's legend still decides colour on that view.
- **One way to draw an element.** Diagram boxes, chips and lists show an element's name and its «stereotype» (the ontology kind it is) in the kind's colour, from one shared heading.
- **The Implementation layer opens on a read view too, one tree at a time.** A tab each for hardware and software shows what realizes the chosen system in that family, nested as the model owns it, with that tree's open items. **Place under** now moves a part that other relationships name: each of them is updated to the part's new place in the same change. A link between a box and one of its own parts is no longer drawn when ports are hidden. The Implementation **Edit** page is the former Implementation page.
- **The Logical layer opens on a read view.** The chosen system's logical parts are drawn nested as the model owns them, with no ports. Boxes start folded and open in place, and a link between parts inside folded boxes is drawn between the boxes you can see. Above the drawing, the layer's open items are listed by rule with its status (met, partly met, not met). A logical component that belongs to no system is listed there with **Place under**, which moves its declaration into the part you choose. The responsibilities and authored views are on the layer's **Edit** page.
- **One sidebar replaces the ☰ drawer, the Layer dropdown and the Method layers rail.** It lists Home and the method map, then the method's layers grouped as the method groups them (Architecture, Assurance), with the open layer's pages under it, then the extensions the model uses (each opens the Model Explorer on that extension's kinds), then Views, Model, Advanced and Settings. A group folds when its heading is clicked; right-click a layer to hide it, and the group shows how many are hidden. Folded groups and hidden layers are kept per person in `memo.user.yaml` (`foldedGroups`, `hiddenLayers`). The **☰** button shows or hides the sidebar; on a narrow window it opens over the page.
- On a method page the breadcrumb reads Method map › axis › layer › page, and the Functional page is in the address (`?page=allocation`), so a bookmark or Back returns to it.
- **Functional pages match the approved design.** A function shows in tabs: Definition, Flows, Allocation, Requirements, Realization and Traceability. Allocation previews the one relationship it writes. Flows list the functions in no flow and show the selected step's details. A **Coverage** tab shows, per function, whether it is allocated, has a purpose, is in a flow, satisfies a requirement and is realized.
- **A system's functions are the trees given to it**, by allocating the top function to the system or naming it the system's functional root; Architect never allocates on its own. Giving a system a tree is one allocation a person makes.
- The Functional **System** picker lists systems and systems of systems only.

### Fixed

- Choosing an enumeration value whose literal is a SysML keyword wrote it unquoted, which does not compile.
- A new scenario with no steps, and the diagram made for it, draw no "Unallocated" lane and report no floating action.
- Saving a reordered functional flow keeps its indentation.
- The welcome tour no longer returns on every load when it was left open.
- `/method/functional` opens the Functional layer; a layer can be named plainly in the address.

## 0.24.0

### Changed

- **Guided Pathways**, **Custom Dashboards** and **AI Tools** are on for everyone; they no longer need `--experimental`. A person can switch any of them off in Settings › Features (`featuresOff` in `memo.user.yaml`).
- **The MCP server and the Model Assistant validate with the project's full rule set**, the one `memo validate` and Architect run. The assistant uses the MCP read tools, checks a proposed relationship's end kinds before showing it, and `memo_trace` follows links upstream as well as downstream.
- **AI coding tools are connected from Architect.** Settings › Jupyter and AI tools has a switch for Claude Code, Cursor and VS Code, and one that lets them propose edits. A new model is connected to all three, read-only. The entries name no path on your machine, so they can be committed.
- **An AI coding tool proposes; you apply.** The MCP server's write tool, which wrote straight to the source, is replaced by the Model Assistant's proposal tools. Proposals wait under AI Tools › Pending changes until you apply or discard them.
- **Jupyter and AI coding tools are managed in Settings › Jupyter and AI tools:** JupyterLab's status with Open, Start, Restart and Stop; the `jupyter` program to run, found in common Python install places or chosen for this machine; and a Check per AI coding tool that runs its entry and reports the Architect version it gets. Links in AI answers follow the running Architect.
- **More for the assistant and AI coding tools to read:** the method guide per layer (`memo_guide`), allocation, interfaces, what an uncommitted change reaches (`memo_change_impact`), and validation narrowed to one element. An AI coding tool can scope its session to one system. Elements in answers are links into Architect.
- **The Model Assistant answers as it writes**, and with Anthropic it caches the conversation between messages, so later questions in a chat cost less and start sooner. It also keeps the model's own reasoning between tool calls, and allows longer answers.
- **AI coding tools get a prompt for each step of the method** (the step's objective, criteria and how to check it) and can read the ontology, the guide, the systems and any element as resources.
- **AI tools read the model's views** (`memo_views`) and **propose what a hand-curated view shows** (`propose_update_view`), applied like any other proposal; a view that fills itself is refused.
- **`memo-architect check-change --base <ref>`** judges a change for CI: what it reaches, breaking interface changes, releases needing a new release and the rule findings it adds; it fails on breaking changes and new errors by default (`--fail-on`).
- **`memo-architect build` also writes the model as text for AI agents:** `llms.txt`, an index, and `model.md`, every element by kind with its documentation, attributes, relationships and findings.
- Settings › Jupyter and AI tools opens the model in VS Code or Cursor, and copies the command that starts Claude Code in it.
- The default Anthropic model is `claude-opus-5-5`. The Model Assistant no longer recompiles the project for each message, and a viewer built with `memo-architect build` reports the project's full rule set and hides AI Tools, which need a running server.
- **The Functional layer is redesigned** for engineers who do not model. Tabs: Overview (progress and next steps), Functional tree (ids and allocation on every row; a function's purpose, children, allocation, realization, uses and requirements), Functional flows (each flow drawn as a strip of steps) and Allocation (pick or drag a function onto a target, or a matrix with coverage).
- **A system with no function tree** offers the trees already allocated to it and the trees no system has, or a new tree. Choosing one links the system to it; nothing is copied.
- **Allocation follows the ontology.** A system function is allocated to a system (through its usage), a system of systems or a logical component, as the method and the ontology's relationship rules allow; a component function to a software or hardware component.
- Saved choices and links name elements by short id, so they survive a rename or a package move.
- A saved system that the model no longer has falls back to the whole model instead of a stuck "Loading selected system".

## 0.23.0

### Breaking

- Follows the ontology: `SystemUseCase` and `SystemWorkflow` are now `OperationalUseCase` and `OperationalWorkflow`, and a workflow has no entry or completion condition.
- **Guided Pathways** replaces the Guide page and the Method panel, and `/guide` opens its method map. It is an experimental feature: it shows with `--experimental` or when a person turns on Guided Pathways.

### Added

- **Pathways.** A method map of every layer for the chosen system or the whole model, with bookmarkable rows. Each layer opens a guided workbench scoped to the system: context, clinical and operational use cases, workflows and scenarios, function trees and flows, logical responsibilities, implementation and deployment.
- The Context workbench adds and links actors, external systems, locations and environments from small icons in its header, and groups its links by type; every group collapses.
- A use case page, workflows shown as groups, and a scenario page that draws the scenario alone, with its steps, performers and the functions behind them.
- Style a port's name and a connector's label (colour, size, weight), and turn any label, a part's title included, to read bottom to top.
- Show, hide and drag a connector's label; a moved label stays put when the connector is rerouted.
- **Reset to default** in the Style section clears every style choice on the selection.
- Text colour, size and direction now also apply to boxes on general and decomposition views.

## 0.22.0

### Breaking

- Follows the ontology: the concern definitions' `name` and `description` attributes are gone.

### Added

- Connect two ports on an interconnection view by dragging between them; add a part, a port and connect two parts from the view; deleting a connector deletes its relationship.
- Large boards open faster: layout and routing are planned in a worker, and a saved view reopens without being arranged or routed again.

## 0.20.0

### Breaking

- Follows the ontology: `minValue`, `maxValue` and `signalRange` are gone and `bitRateBps` is a quantity.

### Added

- **Walk through an action flow** one step at a time, choosing the way on at a decision. Each
  step lists its checks, and **Fails** shows where the flow stops. Space plays it, **Copy link**
  shares the exact step and branches, and **Record** saves a video of the tab.
- **Smooth layout changes.** Folding, regrouping lanes and filtering move boxes to their new
  places on action flows, state machines and interconnection views. Opening a composite with
  nested steps leaves the rest of the flow where it is.
- **Search a diagram** with `/`, and a **card beside a clicked box** lists what it is connected
  to. The ▣ control turns the card off.
- **Lane options.** **Group** in the toolbar shows how many groups each choice makes, draws them
  as lanes or boxes, and can nest allocation and stage. The choice is kept in the address.
- **Where used** on an item, port or interface definition, with a **Versions** tab when the
  model has releases.
- **Breaking-change verdicts** on Model Diff and Impact, with who is affected. The Interfaces
  page shows what each interface carries.

### Fixed

- Confirming a UI region, or accepting a detected one, now shows at once that it is saving, and
  a failed save is a visible error.
- Opening a composite with steps shown nested no longer fails with a duplicate id.
- A flow's colour comes from its declared `flowKind`, not from its item's name. A flow that
  declares none is drawn as data.
- The action flow legend stays closed once closed.

## 0.19.0

### Added

- **Favorites and recents on Home.** Star a view, a viewpoint or an element, or choose
  **Add to favorites** on a folder or package in the Model Explorer. Home lists your
  favorites, and the views and elements you opened last, each by its id and title. They are
  kept in `memo.user.yaml`, which is not committed, and are available to any dashboard as
  `{{widget:favorites}}`, `{{widget:recent-views}}` and `{{widget:recent-elements}}`.
- **Download a traceability table** as a spreadsheet or a Word document, with the rows,
  filters and order the list shows.
- **Traceability matrices are listed by system.** The panel lists them under the system each
  traces, with no package level; matrices tied to no system are under Whole model. New on a
  system's heading starts a matrix for that system.
- **A new traceability matrix starts from the system.** System comes first in the builder, and
  the quick traces the chosen system holds nothing for are listed apart and cannot be chosen.

### Fixed

- **Internal block diagram quality.**
  - A part showing its parts no longer has its title and type covered by the first child. Its
    header is one line, as tall as the room the layout leaves for it.
  - A part's type is shown in full up to the card's width, not cut after a few letters.
  - Two parts linked from a port on one's right wall to a port on the other's left wall are
    placed side by side. They used to be stacked, which sent the link round the outside of its
    own parent. This holds while the board stays a readable width; a large board is not
    unrolled into one strip to achieve it.
  - A port that is only bound to its parent's port faces the same way as that port. The order
    of a `bind` no longer flips it.
  - Interfaces, connections and bindings are drawn without an arrowhead; only a flow has a
    direction. A typed interface is labelled by its definition, not by the word "interface".
  - A connector's label is drawn above the parts, and linked neighbours are spaced so the
    label fits between them. Inside a container the label used to be hidden under it.
  - The diagram frame shows its type in full beside the name.
  - A connection labelled in its `@MemoIdentity` shows that label, so a cable reads "Control Cable". An untyped connection with no label prints nothing, not "connect".

- **Saving a traceability matrix held the screen.** A matrix saved to a new file was written
  twice, a package first and the matrix after, which cost an extra compile and an extra model
  rebuild, and the dialog stayed open until the model was rebuilt. It is written once, the
  dialog closes at once, and the bar says it is saving until the matrix is listed.

- **The Model Explorer lists by kind, always.** Assurance listed its elements under each system
  first and an Unassigned group last, and the system of systems' workspace pulled what no system
  holds into Unassigned. Both are gone. In Architecture, a switch beside the collapse button
  shows all elements, only those allocated to a system, or only those allocated to none.
- **A trace with nothing to match asked you to choose types.** When the chosen rows or columns
  match no element (no system requirements in the model, say), the trace screen still said to
  choose element types and Build. It now says which axis matched nothing, and in which system.
- **Quick traces built on the previous trace's columns.** Choosing a second quick trace whose
  rows or columns are a query (the requirement types) built it before the new query was
  answered, with the first trace's columns: Risk → Software requirement listed the links to
  hardware requirements. An axis is now counting until the answer is to its own query.
- **A type folder's menu** in the Model Explorer is the type's menu. It opened the package
  menu, naming the folder's internal id as a package.

## 0.18.0

### Added

- **Author from table mode.** In the table mode of a block diagram, an operational
  flow or a functional flow, a row can take a new element under it, and a trace or an
  allocation where the ontology allows one. Each row lists its allocations and traces.
- **Flow steps go in order.** Adding a step to a flow asks where it goes: after a
  step, first, or not ordered. A step that the flow does not order yet has Place on
  its row.
- **A Modeling section** in the user guide, with a page per layer.

### Changed

- **A trace is what the ontology declares** with `isTrace`.
- **The mixed-kinds warning compares ontology kinds**, so a diagram of parts with
  their own definitions no longer warns. Only tree, containment and table layouts
  are held to one tree of one kind.

## 0.17.x

### Changed

- **Block diagrams have one toolbar**, placed at the side or the top. The
  general view's strip has a level dropdown and a single Expand / Collapse all
  toggle; Graph mode is gone from block diagrams.
- **Architect warns when a block diagram mixes element kinds**, which usually
  means a view selects too much.
- **The Model Explorer** puts the element-type folder above the package folder,
  shows display names, and groups use cases by declared level. The Use Cases page
  groups the same way.
- **Variants show as rows on one flow**, with chips to switch between them and
  preview each.
- **IBD editing** frames the resize handles of a selected part, keeps saved
  routes, and ties connector ends to their ports.

## 0.16.x

### Added

- **Traceability Matrix rebuilt.** Pick rows and columns (an ontology type, a
  saved query, or a quick trace such as *Requirement → Test case*), build, and
  save the matrix into its package as a view. Table and list displays, a gap
  filter, a panel of saved matrices, and link editing (**Edit trace**).
- **Interfaces page.** Pick two parts and see every interface between them;
  save the result as a markdown page. `memo-architect interfaces <a> <b>` does the
  same from a terminal.
- **IBD editing.** Parts and ports move without overlapping, connectors are
  routed at right angles and rerouted as parts move, per-connector routing type,
  auto-route, part and port spacing, and Undo for every automatic change. The
  layout is saved in the view's own source.
- **Jupyter starts for you.** Opening Analysis Notebooks starts JupyterLab for
  the project and stops it when Architect exits; `memo-architect jupyter` runs it
  alone.
- **Documents draw their diagrams.** The Word, HTML and PDF downloads, and
  `memo-architect export dhf`, include the document's views.
- **UI Screens** detect, label and accept screen regions, with a traceability
  popup per region.
- **Settings › Methodology** shows and chooses the extensions and layers a model
  uses; **Settings › Features** switches experimental features on per person.
- `memo-architect --list` lists the bundled examples.

### Changed

- **Navigation regrouped** into Home, Views, Model, Advanced and Settings, opened
  from ☰. Every page, element and matrix has its own URL.
- **Rules are grouped by layer**, with a switch for each group and rule. Rules and
  Methodology open from Settings › Model.
- **The Properties panel** shows only when something is selected.
- **A context view's `subjectElement`** is its system of interest; context
  spokes keep the bends you give them.
- **Views can select declared relationship types** (`verifiedBy`,
  `derivesFrom`, `realizes`).
- **Architect hands out no ids of its own**: it shows the `displayId` and id
  family the compiled model gives each element.
- The Guide and Custom Dashboards are experimental and off unless switched on.

### Removed

- The compliance wizard.

## 0.15.0 (experimental release)

This release adds support for the OpenSysML compiler alongside SysIDE. The OpenSysML path is new and has had less use. The next version will be more stable.

### Breaking

- **`memo-architect templates` is removed.** In Architect "template" means a DHF document template; project starters are gone (see the tools notes), so start a project with `init` or `init --example <id>`.
- **Project commands live in `memo-architect`.** `init` and the other project commands that were under `memo` are now `memo-architect` commands. A retired `memo` command exits with an error naming its replacement.

### Added

- **Choose the compiler in Architect.** The Compiler control sets the project's compiler and, separately, your own ("just for me"). `memo-architect config set|get|unset` does the same from a terminal.
- **Rule editor: obligation and the typed trace.** The Rules view shows each rule's obligation (required, recommended or best practice) and each `EnforcesClause` trace, filters by obligation, and no longer calls a rule with no clause a gap. The new-rule form takes an obligation (the severity follows it unless you choose one) and shows each chosen clause as the typed trace it writes.
