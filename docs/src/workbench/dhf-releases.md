# DHF Workbench & Releases

The **DHF Workbench** (`/dhf`) generates and maintains Design History File documents directly from your compiled SysML v2 model—per System of Systems or per regulated System.

![DHF Workbench](../images/screenshots/dhf-workbench.png)

## Per-System DHF Documents

- **Shipped Templates:** Choose from standard medical-device templates grouped by discipline and V-cycle phase (Design Inputs, Risk Management Plan & Hazard Analysis, System Architecture Description, Software Design Specification, SOUP List, SBOM, Usability Engineering, Cybersecurity, V&V Plan & Report, DHF Index).
- **Live `memo-query` Sections:** Each document combines your narrative write-up with live `memo-query` tables, charts, graphs, and diagram renders pulled directly from the model.
- **One-Click & CLI Export:** Export individual documents or complete release packets to **Word (`.docx`)**, **PDF**, **HTML**, or **Markdown**:

```bash
memo-architect export dhf --format docx
memo-architect export doc DOC-ICD-001 -f pdf
memo-architect dhf review-packet
```

## Releases & Design History (`/releases`)

- **Release Records:** Record each system's release revisions, selected product features (`#SelectsFeature`), pinned SOUP versions, and linked DHF document revisions.
- **Time-Travel Review:** Open any historical commit, tag, or release read-only with `memo-architect dev --at <ref>` or `memo-architect dev --release <record>`.
- **Element Lifecycle Status:** Track `proposed`, `inReview`, `reviewed`, and `released` status per element in the UI or via `memo-architect status get|set`.
