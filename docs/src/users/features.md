# Feature Tour

MEMO Architect is a set of views over one SysML v2 source model. This tour
explains what each feature is for, where to find it, and where to read more.
Diagrams, tables, documents and notebooks never create a separate copy of the
engineering model.

!!! note "This page describes the next release"
    The published 0.30 packages differ in page names, relationship names and some features.
    [Next release](../release-notes.md#next-release) says what changes.

## Finding your way

Open **Apps & Tools** in the top bar to change pages. **All apps & guide** in that menu describes each page.

| Task | Where to start |
|---|---|
| Explore a system and its constituents | **Home** or **Nested System Explorer** |
| Read a curated set of views | **Books** |
| Inspect elements and relationships | **Model Explorer** |
| Check a document or trace | **Documents** or **Traceability** |
| Combine live diagrams and commentary | **Dashboards** |

Every page has its own URL, so you can bookmark or share any view, element or
matrix.

## The menu

| Group | Pages |
|---|---|
| Explore | Home, Books, Guided Pathways, View Explorer, Model Explorer, Nested System Explorer |
| Behavioral | Context, Clinical Procedures, Operational, Functional, Functions, Capabilities, Features |
| Structural | Systems, Logical, Interfaces |
| Software | Software, UI Screens, SOUP, Cybersecurity, SBOM |
| Hardware | Hardware, BOM |
| Assurance | Requirements, Safety and risk, Human factors, Verification and validation |
| Review | Traceability, Design Review, Suspect Links, Rules, Model Diff, Design Structure Matrix, Statistics |
| Artifacts | Documents, Releases, Jupyter Notebooks |
| Tools & workspace | Variability, Projects and Impact, AI Tools, Launcher, Import, Ontology, Settings |

The method the project uses can name its layers differently, and a layer it adds has its own entry.

## Feature availability

Every feature is on for everyone. A person who does not use one can switch it off in
**Settings › Features**; the choice is saved in
their `memo.user.yaml` as `featuresOff`, and a project can make that the team's default with
`preferences: featuresOff: [...]` in `memo.package.yaml`.

Content that Import or AI Tools writes carries no design-control provenance. Review it
before you commit it.

**Next step** puts one question at the top of Guided Pathways for the chosen system,
with the one control that answers it and a line showing which layer is being built.
It builds the model top down, one layer at a time:

1. **Context:** who uses the system, where, and what it is intended for.
2. **Clinical Procedures:** the care team or setting, its clinical use cases, their workflows,
   paths and steps, and who performs each step.
3. **Operational flows:** the same with the system, each use case serving a clinical one.
4. **Functional flows and tree:** the parent function, the function each system step
   calls, and the functional flows.
5. **Logical architecture:** the components, and every function allocated to one.
6. **Software and hardware:** what realizes each component, the requirements and what
   satisfies them, and the software safety class.
7. **Realization:** deployment onto processing nodes.
8. **Risk and verification:** the risk file hazard by hazard, in ISO 14971 order, then
   cybersecurity and verification.

A layer's rule findings are asked with that layer, never before it. **Skip** sets a
question aside for that element; skipping every question of a layer moves on to the
next one.

## Home

### Systems

Choose **Systems** to open the system overview. Pick a system to review its own architecture, assurance or documents. **View references** lists diagrams for the selected scope. In **Hardware**, use the diagram selector when several internal block diagrams are available.

In **Behavior**, choose **Context diagram** to review boundary interactions,
**Functional tree** for decomposition, or **Functional flows** for execution
order. The flow list starts collapsed. Expand it to select a different diagram.

### Nested System Explorer

**Nested System Explorer** opens a system as an internal block diagram and goes down into its
parts, one level at a time. Show all layers, or only the logical, hardware or software parts.
The inspector beside the diagram describes the part you select.

To keep such a drawing in a viewpoint or a book, write it in the model as a
[nested system view](../modeling/views/interconnection.md#nested-system-view).

### Dashboards

Open **Dashboards** (at `/dashboards`) to work with live diagrams and commentary. See [Custom Dashboards](dashboards.md).

## Views

### Viewpoints and diagrams

**Purpose:** review one concern without putting the whole model on one canvas.

Open **Books**, select the system and book, then choose a viewpoint tile. Switch to **Book** for the write-up and diagram. The renderer follows the view's kind: general (BDD, requirements, risk chain),
interconnection (IBD), action flow, state transition, sequence, grid and
browser. The **Role** control narrows the list to the viewpoints written for
your role.

Press **/** on a diagram to find a box on it, and click a box for a card of what
it is connected to. An action flow can be walked through step by step.

A table shown for the whole model or the system of systems can be filtered by system: choose one in the list
above the table to see what it uses, or **Not used by a system** for the rest. SOUP counts as used when
software of the system depends on it, and a version when a release of the system contains it.

**Apps & Tools › SOUP** has two parts. **SOUP library** lists every SOUP item of the project with its versions. **SOUP in a
system** shows, for the system you choose, its SOUP with their requirements, defects, traceability, and risk and
segregation, and the design history documents about them. **SBOM** imports a CycloneDX file and lists the entries of a system.
A project names the columns of the SOUP library by attribute, in `memo.package.yaml`:

```yaml
preferences:
  soupColumns: [supplier, licenseExpression]
```

A view can also select its elements by relation, so that it follows the model without being edited. Write one or
more `memo-query` selections in its `selectionQuery`, separated by a line `---`:

```sysml
attribute :>> selectionExpression = "kind: Library\ntraverse: incoming allocatedTo";
```

Packages the systems share, such as a catalog, are listed under the system of systems, however few systems use
them, when the project names them:

```yaml
sharedPackages:
  - library_catalog            # with all it publicly imports
```

See [Views and diagrams](../modeling/views/index.md) for what each diagram
shows, and [Viewpoints and Diagrams](viewpoints-diagrams.md) for how to add and
edit views.

### Use Cases

**Purpose:** review operational intent from use cases through scenarios.

**Apps & Tools › Clinical Procedures** describes the clinical work without the system: each
procedure or clinical use case reads as a book, with its workflow, scenarios and steps.
**Operational** does the same for the use cases a system serves. Select a scenario to review it as
a flow; variants appear as rows you can switch between.

- What is the actor trying to accomplish?
- Which normal, alternate and failure scenarios are represented?
- Which requirements and risks does each scenario exercise?

See the [Operational layer](../modeling/layers/operational.md).

### Requirements

**Purpose:** find requirements, and what is missing from them.

**Apps & Tools › Requirements** lists the needs and requirements of a system as a table, tiles or a
tree. Tabs separate them by type, such as user needs, system, software, hardware, SOUP and
instructions for use. Filters show those with no test, or not allocated.

### Safety and risk

**Purpose:** work through the ISO 14971 risk file of a system.

**Apps & Tools › Safety and risk** has the shared libraries of hazards, hazardous situations, harms and controls, the
risk estimates, the hardware and software failure modes, the use-related risks and the clinical
harms. Read each as a sheet or in the explorer. See the [Risk layer](../modeling/layers/risk.md).

### Cybersecurity

**Purpose:** find what can be attacked, and record what was decided about it.

The page shows one system or the whole model: threats by STRIDE category, the attack surface worked
out from the architecture, stored information and trust boundaries, and the triage of
vulnerabilities. It reads vulnerabilities from CycloneDX, writes the decisions as OpenVEX, and
exports draft tables based on SPECTRA. See the [Cybersecurity layer](../modeling/layers/cybersecurity.md).

### UI Screens

**Purpose:** connect the user interface to the model, and read it as a manual.

UI Screens opens as a reader, laid out like the Books: the software (under its
system, when the model has several) heads its screens, each screen is a chapter
and the regions it holds are its sections, numbered 2, 2.1, 2.1.1. A screen's page
shows the whole capture with its regions numbered on it; a region's page shows
the region cut out of the capture, with its summary and description. A region
with no description says so. The screen and region are in the address, so a page
can be linked.

**Edit screen** opens the editor on the same screen and region. Load screen
captures, draw or detect regions, label each as a UI element and accept it into
the model. A region shows **Saving…** until the rebuilt model brings it back. The
**Regions** panel beside the canvas lists the screen's regions with their name,
summary and description; text is saved when you leave a region. **Done** returns
to the reader. Each region links to its traceability. See
[Human factors](../modeling/layers/human-factors.md).

### Interfaces

**Purpose:** list the interfaces across a part's boundary, or between two parts, and keep them as an
interface control document.

Choose a part on a page of its own that goes down the model as you would: the layer, a system, the
parts it holds filed by type (as in the Model Explorer), then what each decomposes into. Parts no system
holds are under **Uncategorized**, filed by type too. Click a part to mark it, then **Confirm**; **Cancel**
(or Esc) goes back with nothing changed. Search finds a part by name, kind or short id; a long list is
grouped by package.
Leave **With** empty to see every port of the part, or choose a second part to see only the ports that
connect the two. **Port type** keeps the ports of the types you tick, from the port types the chosen part
holds (before a part is chosen, every port type the model uses), shown as a tree of what specializes what
(ticking a type includes the types under it). Choosing another part drops ticked types it does not hold. A port of anything nested in a part
counts as the part's when an interface leaves the part through it.

The section describes the part the way an architect explains one: an overview (what it is for, what it is,
how many ports of which types, and the parts it connects to, within its subsystem and across its boundary), a table
of its ports grouped by type, each port described under its type (what it carries and to whom, in the words the
ontology gives the port's type: "It publishes …"), the parts it connects to, its characteristics with what the
ontology says each means, and the gaps the model still has.

With a part chosen, the page also answers two questions about its hardware:

- **Hardware ports by type** counts the ports on the part and on the parts in it, by the technology their
  type says: analog, digital, discrete, pulse or power, and under those USB, Ethernet and so on. A
  connector counts once, not once for each pin, and a port bound to one inside counts once. Choose a
  number to list its ports. **Type not stated** holds the ports typed only as a physical port.
- **Links and speed** lists the links with what each runs at (the link's `bitRateBps`) and the most it can
  run at, which is the slower of its two ports (`maximumBitRateBps`). When only one port states a
  maximum it says "or less". A link faster than its ports allow is marked.

With a second part chosen, **Speed from … to …** gives the speed of every path of digital links between the two,
through the devices on the way. The slowest link sets the speed of its path and is in bold: Ethernet, then a serial line, then
Ethernet runs at the serial line's speed. Each link says whether its speed is stated on it or is the most its
ports allow. A path goes through a device only where the model joins the two ports, with a flow or a binding
([how to state it](https://memoarchitect.com/memo/modeling/hardware/#find-the-speed-between-two-points)). Where it does not, the page
names the device. If a link on the path states no speed and neither do its ports, the page names that link and the speed is not known.

**Create interface document** keeps the question as a document with one generated block per section
(Overview, Ports, Port descriptions, Connected parts, Characteristics, Gaps in the model) and room for your own text; reorder or
delete sections, or pick them per block with `sections:`. Export it to Word, PDF, HTML or Markdown from the page, or run
`memo-architect export doc <id> -f docx|pdf`. **Copy as memo-query** puts the same section in any other
document (see [DHF Workbench](dhf-workbench.md#interfaces-in-a-document)). From a terminal,
`memo-architect interfaces <a> <b>` lists them as text.

## Model

### Model Explorer

**Purpose:** browse the model as typed engineering content instead of raw files.

**Apps & Tools › Model Explorer** opens on one domain, **Architecture** or **Assurance**,
with a system filter. The explorer groups elements by kind (requirements by
requirement type, use cases by declared level) and, if you switch it on, by
package. Search by name or id, select an element, and follow its relationships
in the Properties panel. An item, port or interface definition has a **Where used**
section: its producers, consumers, flows and, when the model has releases, its
versions.

See [Choosing Elements](elements.md), [Connecting Elements](relationships.md)
and [Layers](../modeling/layers/index.md).

### Traceability

**Purpose:** show and close coverage gaps.

Choose rows and columns (or a quick trace such as *Requirement → Test case*),
build the matrix, filter to missing links, and save it into the model as a view.
With **Edit trace** on, clicking a cell writes or removes a typed relationship.
See [Analysis Tools](analysis-tools.md#1b-traceability).

### Documents and the DHF workbench

**Purpose:** produce reviewable engineering documents from model content.

**Apps & Tools › Documents** lists the DHF documents and their readiness.
Documents pull requirements, risks, architecture and verification evidence
into controlled review artifacts, with the document's diagrams drawn in.
Download as HTML, PDF or Word.

Generated documents are reviewed and approved through your organization's
quality process. See [DHF Workbench](dhf-workbench.md).

**Releases** lists the documents and the SOUP of each release of a system.
See [Releases](design-history.md).

## Review and analysis

| Page | Purpose | Read more |
|---|---|---|
| Variability | Features, variation points, variants and release selections | [Features and Design Options](variability.md) |
| Projects and Impact | Change projects and the elements they affect | — |
| Suspect Links | Links whose imported record changed revision | [Analysis Tools](analysis-tools.md#1c-suspect-links) |
| Design Structure Matrix | Dependencies and coupled clusters | [Analysis Tools](analysis-tools.md#1-design-structure-matrix-dsm) |
| Jupyter Notebooks | Live JupyterLab on the project's `analysis` folder | [Analysis Tools](analysis-tools.md#jupyter-notebooks) |

### Jupyter notebooks

Architect starts JupyterLab for you when you open **Jupyter Notebooks**, and
stops it when Architect exits. Every project created by `memo-architect init`
includes `analysis/Samples/README.md` and seven model-independent notebooks:

| Notebook | Analysis |
|---|---|
| Model overview | Semantic composition and diagnostic summary |
| Architecture hotspots | Busy containers and deep ownership paths |
| Model quality | Diagnostics, unnamed elements, repeated names and empty definitions |
| Change-impact explorer | Structural neighborhood of a selected element |
| Model charts | Semantic bar chart and diagnostic donut chart |
| Ownership graph | SVG graph of model ownership relationships |
| Model inventory table | HTML inventory with filters and CSV export |

The samples read the model through `analysis/memo_model.py`, compiled by the
project's compiler (or your own default where the project names none; set it
with the **Compiler** control or `memo-architect config set compiler`).

## Validation and problems

**Purpose:** keep completeness and consistency gaps visible during review.

**Problems** in the top bar combines validation violations, completeness and
analysis findings. Open it and select a finding to go to the affected
element.

A clean display means the configured rules passed—not that the design is safe
or complete. Rule coverage and human review remain necessary. See
[Validation and Closure](validation.md).

## Suggested first session

1. Open **Rules** to find a coverage gap.
2. Find the relevant element in the **Model Explorer**.
3. Review it in a focused **Viewpoint**.
4. Follow related behavior in **Operational**.
5. Inspect findings in **Problems**.
6. Build a **Traceability** matrix for the gap you found.
7. Generate or review the relevant artifact in **Documents**.

For a guided example, continue with [First Workbench Session](first-session.md)
or the [Worked GPCA Example](gpca-example.md).
