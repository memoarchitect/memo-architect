<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#C2410C"><svg viewBox="0 0 24 24"><path d="M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg></span><h1>Hardware &amp; BOM <span class="memo-route-pill">/hardware</span> <span class="memo-route-pill">/bom</span></h1></div>

## Hardware Architecture (`/hardware`)

Displays your SoS- and system-scoped physical decomposition (`HardwareSystem`, `HardwareAssembly`, `PCB`, `Cable`, `MechanicalEnclosure`) alongside realization nodes (`ProcessingNode`, `MemoryDevice`) showing what software is deployed on each hardware target.

- Switch between **System of Systems**, any constituent **System**, or **All systems** from the header dropdown.
- Toggle **Diagram**, **Tiles**, **Table**, and **Explorer** views.

---

## Hardware Bill of Materials (`/bom`)

![Hardware BOM](../images/screenshots/bom-workbench.png)

### How It Works

1. **Live roll-up:** Counts physical part usages across the whole model or a selected system, showing kind, part number, supplier, parent assembly, and description in **Table**, **Tiles**, or **Tree** view, with one-click **Export CSV**.
2. **Import BOM JSON:** Click **Import BOM JSON** to import structured JSON BOMs (including nested sub-assemblies), flat JSON arrays, or CycloneDX hardware BOMs, review the hierarchical preview table, and save directly into `model/bom/`.

See [Hardware BOM (JSON) Format](../cli/import/bom.md) for all supported fields and `kind` aliases.
