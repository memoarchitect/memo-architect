# Interfaces, BOM & SOUP

## Interfaces (`/interfaces`)

The **Interfaces** page lists interface control documents (ICDs) and live boundary interface counts grouped by **System of Systems** and each constituent **System**.

![Interfaces Page](../images/screenshots/interfaces.png)

- **Browse by SoS & System:** Filter by any system or view all systems grouped cleanly like the DHF workbench.
- **New Interface:** Click **New interface** to open the part picker (`1. System or component`, `2. Between two (optional)`, and `Port type`). Architect queries live interfaces from the model and lets you generate a persistent ICD filed under that system's DHF documents, or copy a `memo-query` block.
- **Export:** Export any interface document to Word (`.docx`), PDF, HTML, or Markdown from the UI or via `memo-architect export doc <id> -f pdf`.

## Hardware BOM & Software SBOM (`/bom`, `/sbom`)

![Hardware BOM](../images/screenshots/bom-workbench.png)

- **Hardware BOM (`/bom`):** Rolls up physical parts across the whole model or a selected system in **Table**, **Tiles**, or **Tree** view, with part numbers, quantities, suppliers, and parent assemblies.
  - **Import BOM JSON:** Click **Import BOM JSON** to import structured JSON BOMs (`items`/`parts`/`bom`/`components`), top-level JSON arrays, or CycloneDX hardware BOMs, preview the nested parts, and save them as SysML v2 under `model/bom/`.
- **Software SBOM (`/sbom`):** Displays declared `SoftwareBillOfMaterials` and `SBOMEntry` records per system.
  - **Import CycloneDX SBOM:** Click **Import CycloneDX SBOM** to parse CycloneDX 1.4/1.5/1.6 JSON, preview components, and save directly into `model/sbom/`.

## SOUP Management (`/soup`)

The **SOUP** page manages direct third-party software dependencies per IEC 62304 (§5.3.3, §7.1.3, §8.1.2):

![SOUP Workbench](../images/screenshots/soup-workbench.png)

- **SOUP Library:** Every `SOUPSoftwareModule` across the model, its versions, supplier anomalies, and which systems use it.
- **SOUP in a System:** Select any System of Systems or constituent system from the tree dropdown (including systems with `0 SOUP` or `no release` yet) and inspect pinned versions, SOUP requirements with verification evidence, supplier defect evaluations, traceability, risk & segregation, and SOUP DHF documents.
