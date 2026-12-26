# Viewpoints and Diagrams

MEMO follows ISO/IEC/IEEE 42010: a **viewpoint** defines the concerns, audience,
allowed model content, and presentation choices for a review; a **view** is an
authored representation that conforms to one or more viewpoints. The
relationship is many-to-many: a view can be reused across viewpoints, and a
viewpoint can govern many views.

Both are modeled in SysML v2 and supplied by the selected ontology and
methodology packages; a project can add its own. For what each kind of diagram
shows and how to read it, see [Views and diagrams](../modeling/views/index.md).
This page is about working with views in Architect.

## Read a book

Open **Books** from the tool switcher. It opens on the tree of systems and their books; the switch beside the title shows them as tiles, a table or an explorer. In a multi-system project, choose the system of systems or one constituent system first. Choose **Whole system** or a subsystem when the selector is available. A project with one system can open directly on its shelf.

The panel at the left of Books lists the books with their viewpoints and views. It starts minimized; select it to open it. Clinical Procedures has the same panel for its procedures, workflows and scenarios, Operational for its use cases, workflows and scenarios, Functional for its flows and scenarios, and Systems for its systems, subsystems and components. **View Explorer** in the tool switcher lists every view of the model.

1. Select a book by title. **Tiles** groups its viewpoints by discipline or layer.
2. Open a tile to read the chapter. Each section is one linked view. **Contents** lets you search chapter and view titles.
3. Switch between **Book** and **Tiles** in the header. Use **Focus on reading** to hide navigation and press it again to restore it. **All books** returns to the same shelf.
4. Use **Edit view** for the source diagram. A change to that view appears everywhere it is reused. Use **Edit book** for the selection of chapters and sections.

In **Book**, choose **Whole book**, **Chapter** or **View** and open **Export**. Choose Word, HTML, Markdown or PDF. For PDF, save from the print dialog. Check any warning about diagrams that could not be drawn.

![The Robot Cell Architecture reader with the logical viewpoint, section text and constituent diagram](../images/screenshots/book-reader.png)

## Create a book

On the intended shelf, choose **+ New book**. Enter a title, expand a viewpoint and select at least one view. You can start from a discipline or an existing book. Review the selected views before saving, especially when starting from another system's book.

The glossary and references in a book supplement the shared model glossary and references. Use the model entries for terms common to all teams and the book entries for local context. Whole-book export includes both when populated.

## How links work

Architect saves each book in a shared `dashboards/viewpoint-book-*.md` file. Commit it with the model. The first heading names the book. The `viewpoint-book` line records the system root ID, optional subsystem ID, viewpoint IDs in `chapters` and explicit view IDs under each viewpoint in `sections`. A model without a system root can have a model-wide book.

A SysML `viewpointDefinition` makes a view eligible for a chapter. Selecting the view in the book includes it. A new view, a matching title or a diagram that mentions the system does not enroll it. Empty chapters are hidden. If a section is missing, check the selected scope, role and viewpoint binding, then inspect **Edit book**. Keep IDs stable when renaming a label.

## View identity

The ID is the stable identity used by source, routing, persistence, and review
references. The title is the readable label. A view URL therefore ends in its
authored ID, for example:

```text
/diagrams/afd/VIEW-BHV-003
```

“Unassigned Views” can appear temporarily while editing, but validation reports
`VW-003` as an error when a view has no `viewpointDefinition` binding.
Architect does not infer a “Document Views” viewpoint from presentation kind.

## Showing the viewpoints for your role

The **Role** control in the top bar lists the stakeholders the model's
viewpoints are written for — each viewpoint's `memoStakeholders`, for example
`ref :>> memoStakeholders = (safetyEngineer);`. Choosing one lists only the
viewpoints that name that role, plus any viewpoint that names no stakeholder
and the viewpoint a kept one is nested in. **All roles** lists everything.

The choice is yours alone: Architect saves it in `memo.user.yaml` at the model
root and adds that file to the model's `.gitignore` the first time it writes it.
Delete the file to go back to all roles.

## Ontology source

A viewpoint usage defines its id, label, purpose, stakeholders, framed concerns
and presentation:

```sysml
viewpoint logicalViewpoint : MemoViewpoint {
    @MemoIdentity { :>> providedId = "VP-LOG"; :>> label = "LogicalViewpoint"; }
    attribute :>> purpose = "Describe the system's logical decomposition.";
    ref :>> memoStakeholders = (systemArchitect);
    attribute :>> presentationKind = (PresentationKind::blockDiagram);
}
```

To reuse the same view, bind the inherited feature more than once:

```sysml
ref :>> viewpointDefinition = logicalViewpoint;
ref :>> viewpointDefinition = softwareViewpoint;
```

Architect lists the same stable view under both viewpoints; it does not clone
the view. An optional `group` attribute on a view creates labeled sections
inside each viewpoint, which keeps a large view catalog navigable while the
grouping remains ontology-authored metadata.

A view binds to that viewpoint and owns a separate stable ID:

```sysml
view gpcaActionFlowView : MemoFunctionalFlowView {
    @MemoIdentity { :>> providedId = "VIEW-BHV-003"; :>> label = "GPCA_InfusionDeliveryActionFlowView"; }
    ref :>> viewpointDefinition = functionalViewpoint;
    expose memo_examples_gpca_pump_gpca_behavior_actions::infusionDeliveryFlow;
    expose memo_examples_gpca_pump_gpca_behavior_actions::infusionDeliveryFlow::**;
}
```

The id, not the SysML name, is the URL identity. `expose` and an optional
`selectionQuery` decide what the view shows.

## Presentation types

All authored views resolve to one of the eight SysML v2 view kinds. Each has
its own page in [Views and diagrams](../modeling/views/index.md):

| View kind | Typical presentation |
|---|---|
| [General](../modeling/views/general.md) | structure, decomposition, packages, requirement and risk graphs |
| [Interconnection](../modeling/views/interconnection.md) | parts, ports, connectors and flows |
| [Action flow](../modeling/views/action-flow.md) | activity, operative flow, function flow |
| [State transition](../modeling/views/state-transition.md) | state machines and transitions |
| [Sequence](../modeling/views/sequence.md) | ordered interactions and messages |
| [Grid](../modeling/views/grid.md) | matrices and tabular analysis |
| [Browser](../modeling/views/browser.md) | document-backed or hierarchical model browsing |
| Geometry | screen layouts |

Short codes such as `bdd`, `ibd` and `ffd` identify diagrams in links.
Use the [declared view definition](../modeling/views/index.md#diagram-families-and-presentation)
to choose the family when authoring a model.

## Editing an internal block diagram

In an interconnection (IBD) view:

- Drag a part by its title to move it. Its inner parts, their ports and the
  connectors attached to them move with it. A part dropped on top of another
  lands at the nearest free place beside it.
- Drag a port to slide it along its part's walls and round its corners. Dragged
  onto or past another port, it takes the nearest free place, so ports never
  overlap.
- Connectors are routed with right-angled (Manhattan) routes, and are routed
  again whenever a part or port they touch moves. They keep clear of parts and
  ports they do not connect.
- **Routing type** on the toolbar changes how connectors are drawn: Manhattan
  (the default), orthogonal, straight, elbow, rounded, curved or arc. With
  **Routing mode** set to Manual, connectors keep the bends you draw; moving a
  part asks before replacing them, and Undo restores them.
- Click a connector, and Shift-, Ctrl- or Cmd-click more, to give just those
  connectors their own routing type, or set them back to **As diagram**.
- **Auto-route** reroutes the selected connectors (all of them when none is
  selected) automatically.
- Drag a part's side to change its width or height, or a corner to change
  both. A part cannot be resized over its neighbours.
- **Part spacing** − / + removes or adds space between parts: the selected parts,
  their neighbours and their contents, or the whole diagram when nothing is
  selected. Containers grow to fit, and what lies beyond them moves along.
  **Port spacing** does the same for the ports on the selected parts' walls,
  growing a part whose wall runs out of room. Use them after an automatic
  layout to open it up.
- Every automatic change (auto-route, port placement, spacing, and **Reset this
  view to its default layout**) is a single step that Undo reverses.

The layout is saved inside the view's own source, so it travels with the model.
The `infusion-system-ibd` example is a dense IBD to try this on: run
`memo-architect --example infusion-system-ibd`.

## Behaviour navigation

Composite state and activity views support folding and drill-down without
changing the model. Activity views also offer inline or nested steps. Operative
flows, function flows, and sequence views remain separate authored views of a
scenario; they are not renderer modes of one diagram.

## Export

Build a distributable viewer with Architect:

```bash
memo-architect build --output dist
memo-architect build --output review-viewer --standalone
```

Export model data or Graphviz through MEMO Tools:

```bash
memo-architect export json --output model.json
memo-architect export dot --output model.dot --viewpoint VP-LOG
```

## Add a view

Choose the view definition for the review question. Give the view a
`providedId` and `label` with `@MemoIdentity`, bind `viewpointDefinition` to
a viewpoint, and `expose` what the view shows. For an existing diagram,
replace the generic `MemoDiagramView` declaration with the specific type,
remove the old `diagramType` string and keep its stable ID. Review the selection
query and run `memo validate` to check the relationships.

Restarting Architect is not required for project source changes; the project
watcher rebuilds the model and refreshes the view.
