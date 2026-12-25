# Define a Custom View or New Basic Diagram Type

There are two levels of view extensibility in MEMO:

1. **Project-level (SysML v2 only):** specialize an existing MEMO `view def` to create a domain-specific view using one of the 8 built-in diagram presentations.
2. **Platform-level (Architect + Ontology):** add a brand-new **basic diagram type / view kind** (alongside `general`, `interconnection`, `actionflow`, `statetransition`, `sequence`, `grid`, `browser`, and `geometry`) with its own template, notation, layout, or renderer.

---

## Part 1: Add a New Basic Diagram Type (View Kind)

Adding a new basic diagram type (for example, a Timing Diagram, Fault Tree, or Behavior Tree canvas) touches five clean boundaries from ontology up to the renderer:

| Step | Where | What to Add |
|---|---|---|
| **1. Ontology `view def`** | `memo/src/viewpoints/definitions/memo_viewpoint_definitions.sysml` | Declare `view def Memo<Name>View :> MemoDiagramView` with its diagram family, `viewKind`, allowed element kinds, and allowed relationship types. |
| **2. Model Builder (`DiagramDTO`)** | `memo/packages/tools/` | Add the new `ViewKind` / `DiagramType` member and map the new `view def` into `diagram.viewKind` and `diagram.diagramType` during Stage 2 compilation. |
| **3. Template & Profile** | `memo-architect/packages/web/src/diagram/templates.ts` & `scene-source.ts` | Register a template in `templateRegistry` and map it in `resolveDiagramProfile()` + `DIAGRAM_TYPE_META` to project `(model, diagram)` into nodes, edges, ports, and compartments. |
| **4. Notation & Layout** | `memo-architect/packages/web/src/diagram/notation-registry.ts` & `layout-provider.ts` | Register custom node/edge shapes and select or tune the layout algorithm (`elk`, `dagre`, orthogonal routing). |
| **5. Renderer** | `packages/web/src/diagram/renderers/maxgraph/MaxGraphCanvas.tsx` (or custom view component) | **Canvas diagram:** `MaxGraphCanvas` renders it automatically via `scene-source.ts`.<br>**Non-canvas view** (like `grid`, `browser`, or `geometry`): mark it in `nonCanvasKind(viewKind)` and mount its React view component in `DiagramEditor`. |

!!! tip "Reuse an existing `viewKind` whenever possible"
    Before adding a new `viewKind`, check whether specializing `MemoGeneralView`, `MemoTreeView`, `MemoInternalBlockView`, or `MemoActivityView` already gives you the layout and routing you need. For example, **Behavior Trees** and **Functional Trees** both reuse the `tree` / `general` presentation without needing a separate canvas engine.

---

## Part 2: Specialize an Existing View in Your Project (SysML v2 Only)

If one of the 8 built-in presentations already fits, you can define a reusable domain view purely in SysML v2:

```sysml
package my_custom_views {
    private import memo::*;

    viewpoint def PowerSafetyViewpoint :> MemoViewpoint {
        @MemoIdentity { :>> label = "Power safety viewpoint"; }
        doc /* Shows power supplies, battery packs, power rails, and power hazards. */
        frame concern powerSafety;
    }

    view def PowerDistributionView :> MemoInternalBlockView {
        @MemoIdentity { :>> label = "Power distribution diagram"; }
        satisfy PowerSafetyViewpoint;
        attribute :>> allowedElementKinds = ("PowerSupply", "Battery", "HardwareAssembly", "PhysicalPort");
        attribute :>> allowedRelationshipTypes = ("composes", "connects", "flows");
    }
}
```

Then instantiate it under `model/systems/<system>/viewpoints/` (or `model/sos/viewpoints/`):

```sysml
package pump_power_views {
    private import memo::*;
    private import my_custom_views::*;
    private import pump_hardware::*;

    view pumpPowerDiagram : PowerDistributionView {
        @MemoIdentity { :>> providedId = "VIEW-PWR-001"; :>> label = "Pump Power Distribution"; }
        expose pumpHardware::*;
        render Views::asInterconnectionDiagram;
    }
}
```

Architect automatically discovers `pumpPowerDiagram` in **View Explorer**, allows embedding `{{view:VIEW-PWR-001}}` in any **Viewpoint Book**, and saves layout edits directly in the `.sysml` file.

See [Codebase Overview](../../developers/codebase-overview.md) and [Extend with a Plugin](../../developers/plugin-development.md) for developer setup and plugin hooks.
