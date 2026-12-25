# Hardware

The **Hardware** group covers physical assemblies, electronics, mechanical enclosures, cables, processing nodes, memory devices, and the Hardware Bill of Materials (BOM).

## Apps in Hardware

| App | Route | What it does |
|---|---|---|
| **Hardware** | `/hardware` | SoS- and system-scoped hardware decomposition (`HardwareSystem`, `HardwareAssembly`, `PCB`, `Cable`, `ProcessingNode`, `MemoryDevice`, and deployment realization). |
| **BOM** | `/bom` | Hardware Bill of Materials roll-up across the whole model or a selected system in **Table**, **Tiles**, or **Tree** view, with built-in **BOM JSON** import. |

## Hardware BOM & JSON Importer (`/bom`)

![Hardware BOM](../images/screenshots/bom-workbench.png)

- Filter by **Whole model**, **System of Systems**, or any constituent **System**, and switch between **Table**, **Tiles**, and **Tree** views.
- Click **Import BOM JSON** to import:
  - Structured BOM JSON (`{ title?, items/parts/bom/components: [...] }`) with nested sub-assemblies (`children`/`parts`/`components`)
  - Top-level JSON arrays (`[{ name, partNumber, quantity, supplier, kind }, ...]`)
  - CycloneDX hardware BOM JSON (`bomFormat: "CycloneDX"`)
- Preview the parsed part hierarchy and save directly as valid SysML v2 under `model/bom/`.
