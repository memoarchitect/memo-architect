# Review

The **Review** group gives engineering leads, QA, and reviewers live visibility into model completeness, rule violations, coupling, suspect links, and branch diffs.

## Apps in Review

| App | Route | What it does |
|---|---|---|
| **Traceability** | `/traceability` | Configurable traceability matrices across any pair of layers, kinds, and relationships, scoped by system. |
| **Review Dashboard** | `/review` | Review queues, element lifecycle status (`proposed`, `inReview`, `reviewed`, `released`), and sign-off readiness. |
| **Suspect Links** | `/suspect` | Highlights downstream elements whose upstream sources changed since last review. |
| **Rules** | `/rules` | Live regulatory and ontology closure rules, error/warning drill-down, and per-layer rule severity tailoring. |
| **Model Diff** | `/diff` | Semantic SysML v2 diff comparing your working tree against the last commit or any Git ref. |
| **DSM** | `/dsm` | Design Structure Matrix visualizing coupling, dependencies, and circular references across subsystems. |
| **Statistics** | `/statistics` | Element counts, layer coverage, and health trend history tracked via `memo.health.yaml`. |

## Rules & Validation (`/rules`)

![Validation & Rules](../images/screenshots/validation-rules.png)

## Design Structure Matrix (`/dsm`)

![Design Structure Matrix](../images/screenshots/dsm-matrix.png)
