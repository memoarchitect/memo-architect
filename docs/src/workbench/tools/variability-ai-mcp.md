<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#475569"><svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="12" cy="18" r="3"/><path d="M8.5 7.5 11 15M15.5 7.5 13 15"/></svg></span><h1>Variability, Import, Impact &amp; AI/MCP <span class="memo-route-pill">/variability</span> <span class="memo-route-pill">/import</span> <span class="memo-route-pill">/ai</span></h1></div>

These workspace tools support product-line engineering, structured data ingestion, Git branch impact analysis, and AI/MCP integration.

![Variability Configurator](../../images/screenshots/tools-variability.png)

## Variability (`/variability`)

Manage medical-device product families without duplicating SysML files:

- **Feature trees:** Author `ProductFeature` hierarchies with mandatory, optional, and alternative groups.
- **Constraints:** Declare `RequiresFeature` and `ExcludesFeature` rules that Architect validates automatically.
- **Per-release selection:** Bind concrete product variants (`#SelectsFeature`) to each `ReleaseRecord` so DHF documents and BOMs reflect only the features active in that configuration.

---

## Import (`/import`)

The interactive **Import** studio previews CSV spreadsheets, CycloneDX SBOM JSON, and Hardware BOM JSON with dry-run validation before writing clean SysML v2 files into your repository.

See [Importing Data](../../cli/import/index.md) for the exact column schemas, JSON structures, and CLI equivalents.

---

## Projects & Impact (`/projects`)

Computes the **blast radius** of your current Git branch against `main` (or any base ref), highlighting modified interfaces, affected downstream requirements, and broken contracts—powered by the same engine as `memo-architect check-change --base main`.

---

## AI & MCP (`/ai`) & Launcher

- **AI Assistant (`/ai`):** Query your compiled model in natural language or draft SysML v2 elements grounded in the active ontology.
- **MCP Server (`memo-architect mcp`):** Exposes structured model tools—`memo_interface_impact`, `memo_domain_glossary`, `memo_test_coverage`, `memo_query_visualize`, and `memo_ros_idl`—over Model Context Protocol so external AI coding assistants can inspect and reason over your architecture accurately.
- **Session Launcher (`memo-architect dashboard`):** Multi-session browser dashboard to start, inspect logs for, and stop Architect Dev, Read-only, Dedicated Viewer, and JupyterLab instances.
