# Review

The **Review** tools help engineering leads, QA, and regulatory reviewers verify traceability coverage, rule compliance, architectural coupling, and model completeness before every release.

---

## 1. Traceability (`/traceability`)

**What it is:** Ready-made and custom traceability matrices generated live from your model's links (e.g., `User need → System requirement`, `Risk → Software requirement`, `Requirement → Test case`, `Logical component → Software`).

![Traceability Matrices](../images/screenshots/review-traceability.png)

**Step-by-step:**
1. Click **Open** on any ready-made matrix card to inspect coverage cells and missing links.
2. Click **Pick rows and columns** to build a custom matrix between any two ontology kinds and relationship types, scoped to a specific system.

---

## 2. Rules & Consistency (`/rules`)

**What it is:** Interactive regulatory and modeling rule engine (ISO 14971, IEC 62304, IEC 62366, FDA cybersecurity, and MEMO ontology invariants) with per-rule tailoring.

![Validation & Rules](../images/screenshots/validation-rules.png)

**Step-by-step:**
1. Filter by **Medical device**, **Modelling**, **Organisation**, or obligation level (**Required**, **Recommended**, **Best practice**).
2. Expand any group (e.g. **Functional**, **Hardware**, **Software**, **UI Screens**, **Logical**, **Operational**) to inspect each rule's rationale, standard clause, and current findings.
3. Toggle rules or tailor severities per project (persisted in SysML/config, identical to `memo-architect rules tailor`).

**CLI equivalent:** `memo validate .` · `memo-architect rules tailor`

---

## 3. Statistics (`/statistics`)

**What it is:** Model health overview showing element/relationship/diagram/violation counts, average links per element, unlinked elements, and per-layer completeness bars.

![Model Statistics](../images/screenshots/review-statistics.png)

---

## 4. Design Structure Matrix (`/dsm`), Review Dashboard, Suspect Links & Model Diff

![Design Structure Matrix](../images/screenshots/dsm-matrix.png)

- **DSM (`/dsm`):** Spot tight coupling and circular dependencies across subsystems.
- **Review Dashboard (`/review`) & Suspect Links (`/suspect`):** Track element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`) and flag downstream items whose upstream inputs changed.
- **Model Diff (`/diff`):** Compare your working tree against the last commit or any Git ref (`memo-architect check-change --base main`).
