<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#15803D"><svg viewBox="0 0 24 24"><path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/></svg></span><h1>DHF Workbench <span class="memo-route-pill">/documents</span></h1></div>

The **Design History File (DHF) Workbench** turns your live SysML v2 model into audit-ready regulatory documents—organized per system according to ISO 13485 and ISO 14971 sections.

![Design History File Workbench](../../images/screenshots/dhf-workbench.png)

## How It Works

Because regulatory submissions are assembled per system (or for the System of Systems as a whole), the DHF Workbench scopes every directory and template by **System** and **Release**:

1. **System & Release scoping:** Select the target **System** (or System of Systems) and choose `Latest (working model)` or a pinned `ReleaseRecord`.
2. **ISO 13485 / ISO 14971 sections:** Documents are grouped into `Design & Development Planning`, `User Needs & Design Inputs`, `Design Outputs & Architecture`, `Risk Management`, `Design Verification`, `Design Validation & Usability`, and `Reviews, Transfer & Changes`.
3. **Directory vs. Templates:**
   - **Directory** lists the documents authored for the selected system (`model/systems/<system>/dhf/` or `model/sos/dhf/`).
   - **Templates** shows the shipped MEMO regulatory templates you can adopt with one click.
4. **Live `memo-query` blocks:** Each Markdown document embeds `memo-query` blocks that pull live requirement tables, hazard analyses, traceability matrices, and rendered SVG diagrams directly from the compiled model—eliminating manual copy-paste errors.
5. **Multi-format export:** Click **DHF Settings** to configure document numbering prefixes and styling, then export individual documents or the entire DHF packet to **Word (`.docx`)**, **PDF**, **HTML**, or **Markdown**.

## CLI Equivalent

```bash
memo-architect export dhf --format docx
memo-architect export doc DOC-ICD-001 -f pdf
memo-architect dhf review-packet
```
