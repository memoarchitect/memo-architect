<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#D97706"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span><h1>Verification &amp; Human Factors <span class="memo-route-pill">/verification</span> <span class="memo-route-pill">/human-factors</span></h1></div>

## Verification & Validation (`/verification`)

Unified V&V register covering `VerificationCase`, `ValidationCase`, `TestWorkflow`, `TestScenario`, and `TestRun` records (including bench/HIL telemetry references such as MCAP/Parquet/CSV logs and PlotJuggler layouts).

![Verification & Validation](../../images/screenshots/assurance-verification.png)

### How It Works

1. **Filter & inspect:** Scope by **System**, search by ID or name, or filter by **Test workflow**, **Test scenario**, **Test step**, **Verification case**, **Validation case**, **Test run**, and **Clinical evaluation** pills.
2. **Dedicated Test Workflows & Scenarios view (`/verification/workflows`):** Browse `TestWorkflow` → `TestScenario` hierarchies, filter by **Category** (`TestCategoryKind`: `software`, `hardware`, `firmware`, `system`, `cybersecurity`, `usability`, etc.) and **Level** (`TestLevelKind`: `unit`, `integration`, `subassembly`, `system`), inspect direct `VerifiedBy` and transitive `Test → Function → Requirement` coverage, and click **+ Link function** (`ExercisesFunction`) or **+ Link requirement** (`VerifiedBy`) inline.
3. **Function → Test Coverage view (`/verification/function-coverage`):** Audit every `SystemFunction` and `FunctionalFlow` for test coverage, isolate **Untested** functions, and link any test workflow, scenario, or verification case in one click.
4. **Author & export:** Click **+ Add test workflow**, **+ Add test scenario**, **+ Add verification case**, **+ Add validation case**, or **+ Add test run**, or click **Export CSV** to export the register.

## Human Factors (`/human-factors`)

Tracks **IEC 62366-1** use-related risk analysis: user profiles, use environments, critical tasks, use errors, and traceability to [UI Screens](../software/ui-screens.md) and risk controls.
