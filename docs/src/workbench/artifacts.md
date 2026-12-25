# Artifacts

The **Artifacts** group produces deliverable regulatory documentation, release records, and engineering analysis notebooks directly from the live SysML v2 model.

## Apps in Artifacts

| App | Route | What it does |
|---|---|---|
| **DHF Workbench** | `/documents` | Per-system Design History File documents grouped by discipline and V-cycle phase, combining narrative write-ups with live `memo-query` tables, charts, graphs, and diagrams, with Word/PDF/HTML/Markdown export. |
| **Releases** | `/releases` | System release records, feature selections (`#SelectsFeature`), pinned SOUP versions, DHF document revisions, and time-travel inspection (`--release`). |
| **Analysis (Jupyter)** | `/analysis` | Built-in JupyterLab integration for `analysis/` notebooks, `calc def` engineering trade studies, and `MemoAnalysisCase` verification. |

## DHF Workbench (`/documents`)

![DHF Workbench](../images/screenshots/dhf-workbench.png)

Export any DHF document or complete release packet from the UI or CLI:

```bash
memo-architect export dhf --format docx
memo-architect export doc DOC-ICD-001 -f pdf
memo-architect dhf review-packet
```
