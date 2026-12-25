# Hardware

The **Hardware** tools cover system-scoped physical assemblies, electronics, mechanical enclosures, processing nodes, and the Hardware Bill of Materials (BOM) with JSON import.

---

## 1. Hardware Architecture (`/hardware`)

**What it is:** SoS- and system-scoped view of `HardwareSystem`, `HardwareAssembly`, `PCB`, `Cable`, `MechanicalEnclosure`, `ProcessingNode`, and `MemoryDevice` elements.

**Step-by-step:**
1. Select your **System of Systems** or constituent **System** (or `All systems`) in the header dropdown.
2. Switch between **Diagram**, **Tiles**, **Table**, and **Explorer** views.
3. Click any assembly or processing node to inspect its physical ports, deployed software runtimes, and part numbers.

---

## 2. Hardware Bill of Materials (`/bom`)

**What it is:** Complete hardware parts roll-up across the whole model or a selected system, with built-in **BOM JSON** import and CSV export.

![Hardware BOM](../images/screenshots/bom-workbench.png)

**Step-by-step:**
1. Filter by **Whole model**, **System of Systems**, or any constituent **System**, and search by part name, part number, or kind.
2. Switch between **Table**, **Tiles**, and **Tree** (`DecompositionTree`) views, or click **Export CSV** for procurement and manufacturing handoff.
3. To import an external hardware BOM:
   - Click **Import BOM JSON** in the toolbar.
   - Select a structured BOM JSON (`items`/`parts`/`bom`/`components` with optional nested `children`), flat JSON array, or CycloneDX hardware JSON.
   - Review the hierarchical preview table and click **Save** to write valid SysML v2 under `model/bom/`.

See [Hardware BOM JSON Format](../cli/import/bom.md) for all supported fields and `kind` aliases.
