<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#7E22CE"><svg viewBox="0 0 24 24"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/></svg></span><h1>Rules &amp; Statistics <span class="memo-route-pill">/rules</span> <span class="memo-route-pill">/statistics</span></h1></div>

The **Rules** and **Statistics** pages continuously audit your compiled SysML v2 model against medical-device regulatory invariants (ISO 14971, IEC 62304, IEC 62366, FDA cybersecurity) and MEMO modeling conventions.

![Validation & Rules](../../images/screenshots/validation-rules.png)

## How Rules & Tailoring Work

1. **Multi-domain rule engine:** Filter findings by **Medical device**, **Modelling**, or **Organisation**, and by obligation level (**Required**, **Recommended**, **Best practice**).
2. **Grouped by discipline:** Expand any group (such as **Functional**, **Hardware**, **Software**, **UI Screens**, **Logical**, or **Operational**) to inspect each rule's rationale, cited standard clause, and affected elements.
3. **Project-level tailoring:** Toggle rules or adjust severities per project. Tailoring is persisted in project configuration so the browser workbench and CI (`memo validate .`) always enforce the exact same rule set.

**CLI equivalent:**
```bash
memo validate .
memo-architect rules tailor
```

---

## Model Statistics (`/statistics`)

**Statistics** gives a live health dashboard of the compiled model: total elements, relationships, diagrams, open rule violations, average links per element, unlinked (orphan) elements, and per-layer completeness bars.

![Model Statistics](../../images/screenshots/review-statistics.png)

Use **Statistics** alongside **Rules** before cutting a release or exporting a Design History File packet to confirm no layer has unlinked elements or missing allocations.
