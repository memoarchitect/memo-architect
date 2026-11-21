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

## What appears in Architect

Open **Sidebar › Views › Viewpoints**. The left explorer shows one
authoritative hierarchy:

```text
Viewpoint title                         VP-LOG
  View title                           VIEW-BHV-003
  View title                           VIEW-LOG-001
```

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
view gpcaActionFlowView : MemoDiagramView {
    @MemoIdentity { :>> providedId = "VIEW-BHV-003"; :>> label = "GPCA_InfusionDeliveryActionFlowView"; }
    attribute :>> diagramType = "afd";
    ref :>> viewpointDefinition = logicalViewpoint;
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
| Geometry | reserved by the model; renderer support is deferred |

Diagram codes such as `bdd`, `ibd`, `ucd`, `context`, `afd`, `ofd`, `ffd`,
`stm` and `seq` select a familiar diagram within those kinds. To read an IBD,
see [Interconnection views](../modeling/views/interconnection.md).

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
`examples/vehicle-ibd` in the Architect repository is a dense IBD to try this
on: run `pnpm example:vehicle`.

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

Create a `MemoDiagramView` (or a `MemoView`) in a SysML source file, give it a
`providedId` and `label` with `@MemoIdentity`, set its `diagramType`, bind
`viewpointDefinition` to at least one viewpoint, and `expose` what it shows.
Restarting Architect is not required for project source changes; the project
watcher rebuilds the model and refreshes the view.
