# Tools & Workspace

The **Tools & Workspace** group configures your project environment, manages product-line variability, runs data imports, inspects the resolved ontology, and connects AI coding tools via MCP.

---

## 1. Settings (`/settings`)

**What it is:** Central configuration hub for model version/workspace/role, methodology & extensions, rules, compiler (`sysml-toolkit` vs `syside`), explorer preferences, colors, document numbering, and Jupyter/AI tools.

![Workbench Settings](../images/screenshots/tools-settings.png)

**Step-by-step:**
1. Under **The model**, switch **Version** (Working, a release, or an unreleased Git ref), **Workspace** (one system or whole model), and stakeholder **Role**.
2. Under **Workbench → Compiler**, choose between `sysml-toolkit` and `syside` (mirrors `memo-architect config set compiler ...`).
3. Under **Output and assistance**, configure DHF export settings, AI assistant keys, and Jupyter/MCP endpoints.

---

## 2. Variability (`/variability`)

**What it is:** Product-family configurator for `ProductFeature` trees, `variation`/`variant` points, `RequiresFeature`/`ExcludesFeature` constraints, and per-release feature selection (`#SelectsFeature`).

![Variability Configurator](../images/screenshots/tools-variability.png)

---

## 3. Ontology Viewer (`/ontology`)

**What it is:** Live visual inspector of every resolved ontology kind, supertype, attribute, relationship, and extension package active in your project.

![Ontology Viewer](../images/screenshots/ontology-viewer.png)

---

## 4. Import (`/import`), Projects & Impact (`/projects`), AI & MCP (`/ai`) & Launcher

- **Import (`/import`):** Interactive CSV & structured data importer with dry-run preview before writing SysML v2 (see [Importing Data](../cli/import/index.md)).
- **Projects & Impact (`/projects`):** Visual blast-radius and broken-interface report comparing your branch against `main` (same engine as `memo-architect check-change --base main`).
- **AI & MCP (`/ai`):** Query the model or draft SysML v2 with an LLM, or run `memo-architect mcp` to expose `memo_interface_impact`, `memo_domain_glossary`, `memo_test_coverage`, `memo_query_visualize`, and `memo_ros_idl` to AI coding assistants.
- **Launcher (`memo-architect dashboard`):** Multi-session browser dashboard to start, inspect logs for, and stop Architect Dev, Read-only, Dedicated Viewer, and JupyterLab instances.
