<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#166534"><svg viewBox="0 0 24 24"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg></span><h1>Releases &amp; Jupyter Analysis <span class="memo-route-pill">/releases</span> <span class="memo-route-pill">/analysis</span></h1></div>

The **Releases** register pins system baselines for regulatory traceability, while **Jupyter Analysis** connects quantitative engineering notebooks directly to your compiled SysML v2 model.

![Releases Workbench](../../images/screenshots/artifacts-releases.png)

## Releases (`/releases`)

A MEMO `ReleaseRecord` captures the exact engineering baseline of a system at a point in time—linking the Git commit, pinned SOUP versions, selected product-family features (`#SelectsFeature`), and DHF document revisions.

1. **Filter by System & state:** Choose the target **System** and toggle between **Released** baselines and **In preparation** candidates.
2. **Create a release:** Click **Create a release** to author a new `ReleaseRecord` directly in SysML v2.
3. **Time-travel review:** Open any historical release read-only from the CLI:
   ```bash
   memo-architect dev --release <record>
   ```

---

## Analysis — Jupyter Notebooks (`/analysis`)

Launch JupyterLab directly against your project's `analysis/` directory to run Python trade studies, reliability calculations, thermal/power budgets, or statistical verification analyses alongside SysML v2 `calc def` and `MemoAnalysisCase` elements.

```bash
memo-architect jupyter
```

Notebooks can read the compiled model JSON or query endpoints exposed by Architect so engineering calculations stay synchronized with parameter values in SysML v2.
