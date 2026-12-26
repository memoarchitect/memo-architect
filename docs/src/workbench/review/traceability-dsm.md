<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#9333EA"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg></span><h1>Traceability, DSM &amp; Review <span class="memo-route-pill">/traceability</span> <span class="memo-route-pill">/dsm</span></h1></div>

The **Traceability**, **Design Structure Matrix (DSM)**, **Review Dashboard**, **Suspect Links**, and **Model Diff** views let engineering leads, QA, and regulatory reviewers verify end-to-end coverage, detect architectural coupling, and audit changes before every release.

![Traceability Matrices](../../images/screenshots/review-traceability.png)

## How Traceability Works

Rather than maintaining separate spreadsheets that drift from the design, MEMO computes every matrix directly from the compiled SysML v2 relationship graph:

- **Ready-made regulatory matrices:** Open built-in views for `User need → System requirement`, `Hazard / Risk → Risk control → Requirement`, `Requirement → Verification case`, and `Logical component → Software / Hardware`.
- **Custom matrix builder:** Click **Pick rows and columns** to cross any two ontology kinds and relationship types, scoped to the System of Systems or a constituent `System`.
- **Gap detection:** Empty rows or columns immediately highlight orphan requirements, unmitigated hazards, or unverified design outputs.

---

## Design Structure Matrix (`/dsm`)

The **DSM** plots structural and interface dependencies between subsystems on an $N \times N$ grid so architects can spot tight coupling, unexpected cross-system calls, and circular dependencies before hardware or software integration.

![Design Structure Matrix](../../images/screenshots/dsm-matrix.png)

- **Partitioning & clustering:** Diagonal clusters reveal cohesive subsystems; marks above the diagonal flag feedback loops or cyclic dependencies that complicate verification.
- **Click-through inspection:** Selecting a cell opens the exact SysML v2 connectors, ports, or item flows driving that dependency.

---

## Review Dashboard, Suspect Links & Model Diff

- **Review Dashboard (`/review`):** Tracks element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`) across the model so review boards can filter what still needs sign-off.
- **Suspect Links (`/suspect`):** Flags downstream elements (requirements, design outputs, tests) whenever an upstream input changes in Git, prompting a targeted impact review rather than a full re-audit.
- **Model Diff (`/diff`):** Compares your working model against the last commit or any Git ref—equivalent to running `memo-architect check-change --base main`.
