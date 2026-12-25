<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#334155"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg></span><h1>Settings &amp; Ontology Viewer <span class="memo-route-pill">/settings</span> <span class="memo-route-pill">/ontology</span></h1></div>

**Settings** configures how MEMO Architect compiles, scopes, and exports your project, while the **Ontology Viewer** lets you inspect every active MEMO kind, supertype, attribute, and extension package resolved for your model.

![Workbench Settings](../../images/screenshots/tools-settings.png)

## Settings (`/settings`)

1. **The model:** Switch **Version** (`Working`, a pinned `ReleaseRecord`, or an unreleased Git ref), set the active **Workspace** (System of Systems or a constituent system), and select your stakeholder **Role**.
2. **Workbench & Compiler:** Choose between `sysml-toolkit` and `syside` (mirrors `memo-architect config set compiler ...`), tune explorer layout preferences, and customize layer colors.
3. **Output & assistance:** Configure DHF document numbering prefixes, export templates, AI assistant keys, and Jupyter/MCP endpoints.

---

## Ontology Viewer (`/ontology`)

The **Ontology Viewer** renders the live metamodel resolved from your project's installed `@memoarchitect/ontology` package plus any opt-in extensions (`clinical`, `anatomy`, `messaging`, `ros`) and custom project extensions.

![Ontology Viewer](../../images/screenshots/ontology-viewer.png)

Use it whenever you want to verify the exact SysML v2 supertype, attribute names, or allowed relationships for a kind before authoring new `.sysml` files or writing custom `memo-query` blocks.
