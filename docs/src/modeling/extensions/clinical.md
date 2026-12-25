# Clinical Extension

For medical devices used in a clinical procedure—surgical instruments, catheters, robots, implants—the operational layer needs to describe the procedure itself: what is done, by whom, with which instruments, and toward which clinical endpoints. The **Clinical** extension (`memo_extension_clinical`) adds that vocabulary and builds on the [Anatomy extension](anatomy.md).

```sysml
public import memo_extension_clinical::*;   // also brings in anatomy
```

![Clinical and anatomy extensions](../../images/modeling/ext-clinical-anatomy.svg)

## Core Concepts

1. **Clinical procedure** — a `ClinicalProcedure` is one way to treat an indication. It specializes `ClinicalUseCase`, stating what it achieves, its trigger, success outcome, and people directly. It names its indications, target anatomy, and workflow, and holds its endpoints, challenges, and opportunities.
2. **Steps & variants** — steps are `ClinicalStep`s of the workflow's scenarios, carrying performers, instruments, difficulty, and duration. Alternatives of a step (such as energy modality) are native variants, and the procedure's scenario performs the one it uses.

## Add Your Instruments

A `ClinicalInstrument` is a passive thing a step uses (`ClinicalCatheter` and `ClinicalStapler` are shipped families). Add the types your field needs by specializing the nearest one:

```sysml
part def AblationCatheter specializes ClinicalCatheter;
part ablationCatheter : AblationCatheter;
```

A product that is such an instrument specializes the type too: `part def OurCatheter specializes System, AblationCatheter;`.

## Kinds

| Kind | Use it for |
|---|---|
| `ClinicalProcedure` | One way to treat an indication, and what is said about it. |
| `ClinicalIndication` | The condition that is the reason for a procedure. |
| `ClinicalInstrument` | A passive thing a step uses. Specialize it for each type. |
| `ClinicalCatheter` | A tube placed in a vessel, duct, or cavity. |
| `ClinicalStapler` | An instrument that joins or closes tissue with staples. |
| `ClinicalEndpoint` | The result that says the treatment is complete. |
| `ClinicalChallenge`, `ClinicalOpportunity` | What is hard, or could be better, today. Each can lead to a need. |

## Views in Architect

- **Clinical Procedures (`/clinical`):** Lists procedures grouped by specialization (`:>`), in tree, tiles, table, or explorer view, with filters derived from the procedure's attributes (such as target anatomy).
- **Procedure Book:** Each procedure reads as a structured book counting people, systems, instruments, steps, scenarios, average duration, and difficulty, followed by its workflow and scenarios.
- **Operative Refinement:** A clinical step names no system; the systems shown are those performing the operative steps of refining workflows.
- **Action Flow:** An [action flow view](../views/action-flow.md) with a swimlane per role renders the clinical procedure and its variants.

The `gastric-bypass-variants` example demonstrates a Roux-en-Y gastric bypass with variants using both the `clinical` and [anatomy](anatomy.md) extensions.
