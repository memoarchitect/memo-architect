# Artifacts

The **Artifacts** tools turn your live SysML v2 model into audit-ready Design History File (DHF) documents, versioned system releases, and Jupyter engineering notebooks.

---

## 1. Design History File Workbench (`/documents`)

**What it is:** Per-system DHF document directory and template manager organized by ISO 13485 & ISO 14971 sections (`Design & Development Planning`, `User Needs & Design Inputs`, `Design Outputs & Architecture`, `Risk Management`, `Design Verification`, `Design Validation & Usability`, `Reviews, Transfer & Changes`).

![Design History File Workbench](../images/screenshots/dhf-workbench.png)

**Step-by-step:**
1. Select the target **System** and **Release** (or `Latest (working model)`).
2. Switch between **Directory** (written/buildable documents) and **Templates** (shipped MEMO regulatory templates).
3. Click **+ Add document** to scaffold a new document from a template; live `memo-query` blocks pull tables, diagrams, and charts straight from the compiled model.
4. Click **DHF Settings** to configure document numbering prefixes and export styling, or export to **Word (`.docx`)**, **PDF**, **HTML**, or **Markdown**.

**CLI equivalent:**
```bash
memo-architect export dhf --format docx
memo-architect export doc DOC-ICD-001 -f pdf
memo-architect dhf review-packet
```

---

## 2. Releases (`/releases`)

**What it is:** System release register tracking released and in-preparation revisions, pinned SOUP versions, selected product features (`#SelectsFeature`), and DHF document revisions.

![Releases Workbench](../images/screenshots/artifacts-releases.png)

**Step-by-step:**
1. Choose your **System** and toggle between **Released** and **In preparation**.
2. Click **Create a release** to author a new `ReleaseRecord` in SysML v2.
3. Open any historical release read-only from the CLI with `memo-architect dev --release <record>`.

---

## 3. Analysis — Jupyter Notebooks (`/analysis`)

Launch JupyterLab directly against your project's `analysis/` directory (or run `memo-architect jupyter`) to perform quantitative trade studies alongside SysML v2 `calc def` and `MemoAnalysisCase` elements.
