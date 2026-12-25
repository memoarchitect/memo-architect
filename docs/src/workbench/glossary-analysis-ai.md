# Glossary, Analysis & AI (MCP)

## Glossary & Acronyms (`/glossary`)

Open **Glossary** from the top-right App Switcher to browse and search every domain term, acronym, and definition declared in your model in one dedicated reference page.

![Glossary & Acronyms](../images/screenshots/glossary.png)

## Jupyter Notebooks & Engineering Analysis (`/analysis`)

- Launch JupyterLab directly from the workbench or via `memo-architect jupyter` against your project's `analysis/` directory.
- Use `calc def` and `MemoAnalysisCase` elements in SysML v2 to keep engineering calculations, memory budgets, and parameter trades synchronized with the model.

## AI Coding Tools & MCP (`memo-architect mcp`)

MEMO Architect exposes a unified **Model Context Protocol (MCP)** tool surface over HTTP and stdio so AI coding assistants (Cursor, Claude, Antigravity, etc.) can query your live model without scraping raw files:

```bash
memo-architect mcp
```

Built-in MCP tools include:

- **Model & Query Tools:** element search, neighborhood exploration, graph queries (`memo_query_visualize` with table/graph/chart formatting), validation checks, and traceability traversal.
- **Domain & Interface Tools:** `memo_interface_impact` (cross-system interface blast radius), `memo_domain_glossary` (glossary & acronym lookup), `memo_test_coverage` (transitive test → function → requirement coverage), and `memo_ros_idl` (OMG IDL / ROS `.msg` generation).
- **Static AI Exports:** `memo-architect build` also emits `llms.txt` and `model.md` beside `index.html` for agents reading static builds without MCP.
