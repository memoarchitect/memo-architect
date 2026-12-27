# Validation, Rules & Traceability

MEMO runs deterministic closure and consistency rules across your SysML v2 model—both live in the workbench and as a CI gate via `memo validate .`.

![Validation & Rules](../images/screenshots/validation-rules.png)

## Rules & Consistency (`/rules`)

- **Ontology & Regulatory Rules:** Checks completeness across requirements, risk management (ISO 14971), software lifecycle (IEC 62304), usability (IEC 62366-1), cybersecurity (IEC 81001-5-1), and V&V—including transitive verification (`TestCase → Function → Requirement`) and `assume`/`require` constraint gating.
- **Rule Tailoring:** Adjust rule severities or applicability by layer/project via the Rules UI or `memo rules tailor`.
- **Numbers over time:** **Record these numbers** on **Statistics** saves the number of elements, relationships and open findings, and the completeness, in `memo.health.yaml`. Commit the file with your change. **Statistics**, and a dashboard with `{{widget:stats}}`, then show the change since the last recorded commit on the main branch, and a line through the earlier ones.

## Traceability Matrices & DSM

![Design Structure Matrix](../images/screenshots/dsm-matrix.png)

- **Traceability Matrices:** Inspect end-to-end coverage (`Need → Requirement → Function → Component → Hazard → RiskControl → Verification → Evidence`) scoped by SoS or System.
- **Design Structure Matrix (DSM):** Visualize coupling, dependencies, and cyclic relationships across subsystems and layers.
- **Change Impact (`memo check-change`):** Compare your working branch against `--base main` to see affected elements, broken interface contracts, reopened method steps, and releases requiring updates.
