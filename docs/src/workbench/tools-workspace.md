# Tools & Workspace

The **Tools & Workspace** group provides product-line variability, cross-branch impact analysis, AI/MCP integration, data importers, ontology inspection, and project settings.

## Apps in Tools & Workspace

| App | Route | What it does |
|---|---|---|
| **Variability** | `/variability` | Manage `ProductFeature` trees, `variation`/`variant` points, `RequiresFeature`/`ExcludesFeature` constraints, and per-release feature selection. |
| **Projects & Impact** | `/projects` | Inspect branch change blast radius, broken interface contracts, affected releases, and reopened method steps (same engine as `memo-architect check-change`). |
| **AI & MCP** | `/ai` | Ask questions about the model, draft SysML v2 with an LLM, and connect external AI coding tools over MCP (`memo-architect mcp` with `memo_interface_impact`, `memo_domain_glossary`, `memo_test_coverage`, `memo_query_visualize`, `memo_ros_idl`). |
| **Launcher** | `memo-architect dashboard` | Multi-session browser launcher for dev, read-only, dedicated Viewer, JupyterLab, and Git-ref inspection. |
| **Import** | `/import` | Interactive CSV and structured data importer with dry-run preview before writing SysML v2 (see [Import & Export](../cli/import-export.md)). |
| **Ontology** | `/ontology` | Browse every resolved ontology kind, attribute, relationship, and extension package active in the project. |
| **Settings** | `/settings` | Configure compiler (`sysml-toolkit` / `syside`), DHF numbering & theme, feature flags, and workspace defaults. |

![Ontology Viewer](../images/screenshots/ontology-viewer.png)
