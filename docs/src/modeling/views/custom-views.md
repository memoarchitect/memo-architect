# Define a Custom View & Viewpoint

You can extend MEMO with your own diagrams, tables, and viewpoints at three levels—without touching MEMO's core code:

1. **Author a new `view` instance** using an existing MEMO diagram family (most common).
2. **Specialize a `view def` and `viewpoint def` in SysML v2** to create a reusable domain-specific diagram type (e.g., `PowerDistributionView`, `FluidicPathView`).
3. **Register a custom view renderer via an Architect plugin** if you need a completely new visual canvas outside the 8 SysML v2 view kinds.

---

## 1. Define a Reusable View Type (`view def` + `viewpoint def`)

Specialize the nearest MEMO base `view def` (`MemoGeneralView`, `MemoInternalBlockView`, `MemoTreeView`, `MemoActionFlowView`, `MemoStateTransitionView`, `MemoSequenceView`, `MemoTableView`, `MemoMatrixView`, or `MemoScreenLayoutView`) so your new view inherits its presentation, layout engine, and diagram rules automatically:

```sysml
package my_custom_views {
    private import memo::*;

    viewpoint def PowerSafetyViewpoint :> MemoViewpoint {
        @MemoIdentity { :>> label = "Power safety viewpoint"; }
        doc /* Shows power supplies, battery packs, power rails, and thermal/power hazards. */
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

## 2. Instantiate a View for a System

Place the `view` usage under `model/systems/<system>/viewpoints/` (or `model/sos/viewpoints/`) and `expose` the model elements you want drawn:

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

Architect discovers `pumpPowerDiagram` automatically on compile, lists it in **View Explorer**, lets you embed it in any **Viewpoint Book** (`.md`), and saves your manual layout edits directly inside the `.sysml` view.

## 3. Embed in a Viewpoint Book (`.md`)

Add a `.md` file under `model/systems/<system>/viewpoints/` referencing your view ID or a `memo-query` block:

```markdown
---
title: Power Safety Book
system: pumpSystem
---

# Power Distribution

{{view:VIEW-PWR-001}}
```

## 4. Build a Completely Custom Renderer (Plugin)

If you need a bespoke visualization beyond the 8 standard SysML v2 view kinds (such as a custom 3D viewer, waveform plot, or hardware schematic canvas), package it as an Architect plugin—see [Extend with a Plugin](../../developers/plugin-development.md) and [Viewpoint Configuration](../../developers/config/reference.md).
