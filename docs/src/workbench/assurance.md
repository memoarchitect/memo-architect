# Assurance

The **Assurance** tools manage regulated medical-device compliance end-to-end: requirements, ISO 14971 risk management, IEC 62366 human factors, and Verification & Validation (V&V).

---

## 1. Requirements (`/requirements`)

**What it is:** System-scoped requirements workbench covering User Needs, System Requirements, Software Requirements, SOUP Requirements, and Hardware Requirements.

![Requirements Workbench](../images/screenshots/assurance-requirements.png)

**Step-by-step:**
1. Pick a **System** and use the category tabs (**All**, **User needs**, **System**, **Software**, **SOUP**, **Hardware**) plus gap pills (**No test**, **Not allocated**) to focus on incomplete items.
2. Click any requirement in the left list to inspect its **Description**, **Properties**, **Relations**, and derivation/satisfaction/verification badges.
3. Click **+ Add need** or **+ Add requirement** (or use `memo-architect new requirement` / [CSV Import](../cli/import/csv.md)) to author new requirements directly in SysML v2.

---

## 2. Safety & Risk Operations (`/risk`)

**What it is:** ISO 14971 & ISO/TR 24971 risk management workbench covering System Hazard Analysis (SHA), HW/SW dFMEA, pFMEA, Use-Related Risk (UEIP), Clinical/Harms, and a live Risk Matrix.

![Safety & Risk Operations](../images/screenshots/assurance-risk.png)

**Step-by-step:**
1. Select your **System** and use the discipline tabs (**Hazard Analysis**, **HW dFMEA**, **SW dFMEA**, **pFMEA**, **Use / UEIP**, **Risk Matrix**, **Documents**).
2. Filter quickly with **Unmitigated**, **ALARP / Unacceptable**, or **Benefit-Risk Req.** pills.
3. Click any risk entry to inspect the full **Risk Chain** (`Hazard → Sequence of Events → Hazardous Situation → Harm → Mitigations & Controls`) and verify every control traces to a verified requirement.
4. Click **+ Add risk** to author a new risk item or hazard link.

---

## 3. Verification & Validation (`/verification`)

**What it is:** Unified V&V register of `VerificationCase`, `ValidationCase`, `TestWorkflow`, `TestScenario`, and `TestRun` records (including bench/HIL telemetry references).

![Verification & Validation](../images/screenshots/assurance-verification.png)

**Step-by-step:**
1. Filter by **System**, search by ID or name, or narrow by kind pill (**Verification case**, **Validation case**, **Test run**).
2. Inspect linked requirements, functions, and transitive coverage (`TestCase → Function → Requirement`).
3. Click **+ Add verification case**, **+ Add validation case**, or **+ Add test run** to add evidence, or click **Export CSV** for review packets.

---

## 4. Human Factors (`/human-factors`)

Inspect IEC 62366-1 use-related risk analyses, user profiles, use environments, critical tasks, and links to [UI Screens](software.md#3-ui-screens-ui-screens).
