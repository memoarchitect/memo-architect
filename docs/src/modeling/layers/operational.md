# Operational layer

**The question:** what work do people do with the device, and which outcomes
matter to them?

The operational layer describes use before design. It starts with use
cases, shows how work is organized to carry them out (workflows), and picks out the
concrete paths that need analysis (scenarios), each an ordered list of actions.

![Operational layer](../../images/modeling/layer-operational.svg)

1. **Use case** — what an actor wants done: "Deliver PCA therapy". Use `ClinicalUseCase`
   for clinical use cases and `OperationalUseCase` for those the system serves. Set the
   statement, trigger and success outcome, and name the actors.
2. **Workflow** — how the work is organized: `ClinicalWorkflow` or
   `OperationalWorkflow`, with entry and completion conditions. A workflow
   **realizes** a use case.
3. **Scenarios** — selected paths through a workflow, as actions owned by the
   workflow: `ClinicalScenario` in a clinical workflow, `OperativeScenario` in an
   operational one. They are the nominal path, alternatives and failure paths. `scenarioKind` marks a path nominal or alternate.
4. **Steps** — the ordered steps of a scenario: `ClinicalStep` in a clinical
   scenario, `OperativeAction` in an operative one. Each step can name
   its performer, demand level, cost, duration and success probability; MEMO's
   roll-up calculations add them up to the scenario.
5. **From a step to the next level** — a clinical step can be refined by an operational
   workflow, with a `#refinement` from the workflow to the step. That step is the only link
   between the two: an operational workflow never refines a clinical workflow or scenario. An
   operative step the system performs can call a [functional flow](functional.md). Both are
   optional: a step that leads to neither is complete.
6. **Capabilities** — `OperationalCapability` names an ability the intended use
   requires, independent of any one workflow.

## Kinds

| Kind | Use it for |
|---|---|
| `ClinicalUseCase`, `OperationalUseCase` | What an actor wants done, grouped by declared level. |
| `ClinicalWorkflow`, `OperationalWorkflow` | The organized work that carries out a use case. |
| `ClinicalScenario`, `OperativeScenario` | One path through a workflow of that level. |
| `ClinicalStep`, `OperativeAction` | One step: who does it, how hard it is, how long it takes. |
| `OperationalCapability` | An ability the device must provide. |
| `OperationalEntity` | A thing in the operational world (a drug reservoir, a ward). |
| `WorkflowResource` | Staff, equipment or material a workflow consumes. |

## Relationships

| Relationship | Meaning |
|---|---|
| `RealizesUseCase` | A workflow realizes a use case. A `ClinicalProcedure` names its `workflow` instead. |
| `Motivates` | A need motivates a use case. |
| `EnablesUseCase` | A capability enables a use case. |
| `RequiresCapability` | The intended use requires a capability. |
| `include` / `extend` (native) | One use case includes or extends another. |

## Example

```sysml
use case ucDeliverPcaTherapy : OperationalUseCase {
    attribute :>> useCaseKind = UseCaseKind::care;
    @MemoIdentity { :>> providedId = "UC-001"; :>> label = "DeliverPatientControlledAnalgesia"; }
    attribute :>> useCaseStatement = "Deliver prescribed analgesia safely while allowing patient-controlled bolus requests within configured limits.";
    subject supportingSystem;
    actor patientActor = actorPatient;
    actor nurseInitiator = actorNurse;
}

part wfManageActiveTherapy : OperationalWorkflow {
    @MemoIdentity { :>> label = "ManageActiveTherapy"; }
    attribute :>> preCondition = "Basal therapy is active.";
    action osNominalTherapy : OperativeScenario {
        @MemoIdentity { :>> providedId = "OS-001"; :>> label = "NominalTherapySession"; }
        attribute :>> pathSummary = "Program and confirm > start basal > patient boluses within limits > stop therapy";
    }
}

connection : RealizesUseCase
    connect realizingWorkflow ::> wfManageActiveTherapy
    to realizedUseCase ::> ucDeliverPcaTherapy;
```

## In Architect

Open **Operational** from **Guided Pathways**. The guided workspace has two tasks:

- **Clinical** describes the product-independent baseline. Choose an operational
  entity as the subject of a clinical use case. Add a clinical workflow for the
  use case, then its nominal and alternate scenarios and their steps.
- **Operational** describes how the work is done with the selected system or system of
  systems. Add operational use cases, their operational workflows, scenarios and
  steps. Link a workflow to the clinical step it refines. Include
  existing use cases to reuse services across systems, retaining each subject.

Choose **Use cases**, **Workflows**, or **Scenarios** within the current task.
**Table** lists that type and opens its guided editor. **Visual** shows a use-case
diagram with its subject and actors, a workflow's scenario structure, or the
selected scenario's activity diagram. Select a scenario in the workflow visual
to open its diagram.

**Hierarchy** presents use-case inclusion, workflow realization and scenario/step
ownership as distinct links. System refinements appear under clinical intent as
labelled context; **Work on …** switches to that system for editing. Unlinked
workflows and scenarios without an owning workflow remain visible for review.

A scenario and a step have the type of their level. Architect writes the right one for
the workflow you add them to. Nominal and alternate paths are siblings,
not separate scenario types. Reused steps keep their canonical identity.

Select a system activity to link its clinical counterpart, performer and canonical
system functions. **Functional flow** adds native refinement from an existing flow
to that activity. The separate **Link flow to whole scenario** action says the flow
realizes the entire scenario. A flow realization retains the activity's direct
system-function performances; it does not replace them. Clicking a linked flow
opens that flow in Functional.

Scenario sequence controls reorder native steps without replacing their bodies or
identities. **Open scenario diagram** opens the selected path's action editor;
branching and guarded behavior use that editor. **Details** exposes the element's
other properties when needed.


- An operational use case that refines a clinical one limits its workflows to the procedures
  for that use case. Without that refinement, a workflow shows on every procedure that has the step.
- **Apps & Tools › Clinical Procedures** and **Operational** list the use cases of each level, with
  each use case's workflows and scenarios. Select a scenario to see it as an
  operational flow (`ofd`). Variants of a flow show as rows you can switch between.
- A **use case diagram** (`ucd`) shows actors and use cases. See
  [Use case and context views](../views/use-case-and-context.md).
- Operational flows are [action flow views](../views/action-flow.md) with
  swimlanes for performers.

## Review checklist

- Does every leaf use case have at least one workflow that realizes it?
- Are failure and alternative scenarios modeled, not only the nominal path?
- Can every operative step the system performs be traced to a function or a functional
  flow?
