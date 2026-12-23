# Clinical and anatomy extensions

For devices used in a procedure—surgical instruments, robots, implants—the
operational layer has to describe the procedure itself: what is done, by whom,
and to which part of the body. Two extensions add that vocabulary.

```sysml
public import memo_extension_clinical::*;   // also brings in anatomy
```

![Clinical and anatomy extensions](../../images/modeling/ext-clinical-anatomy.svg)

1. **Clinical procedure** — a `ClinicalProcedure` is one way to treat an
   indication. It is a kind of clinical use case, so it states what it achieves, its trigger,
   success outcome and people itself; write no use case beside it. It names its indications, its target anatomy and its workflow, and
   holds its endpoints, challenges and opportunities. It is not a workflow: it has one.
2. **Steps** — the steps are the `ClinicalStep`s of the workflow's scenarios, with
   performers, instruments, difficulty and duration. Access and anesthesia are
   steps too. Alternatives of a step, such as the energy, are native variants, and
   the procedure's scenario performs the one it uses. Steps that several procedures
   share are written once and performed by each.
3. **Generated anatomy** — a step's `targets` reference anatomy **parts**, not
   coded strings. The anatomy extension holds no anatomy itself: your project
   generates a package of part definitions from the Foundational Model of
   Anatomy (FMA), with each part's FMA code and its place in the hierarchy.
4. **Anatomy selectors** — an `AnatomySelector` names FMA seed classes and a
   depth. The extension ships presets such as `upperGastrointestinal`
   (esophagus, stomach, duodenum, jejunum). Use one by subsetting it.

## Add your instruments

A `ClinicalInstrument` is a passive thing a step uses. `ClinicalCatheter` and
`ClinicalStapler` are two families of it. Add the types your field needs by
specializing the nearest one:

```sysml
part def AblationCatheter specializes ClinicalCatheter;
part ablationCatheter : AblationCatheter;
```

When you add an instrument to a step, Architect offers every type, yours
included, each under the type it specializes. A product that is such an
instrument specializes the type too:
`part def OurCatheter specializes System, AblationCatheter;`.

## Generate the anatomy

Declare what you need, then generate:

```sysml
part upperGi :> upperGastrointestinal;   // a shipped preset
part liver : AnatomySelector {
    attribute :>> fmaSeeds = ("fma7197");
    attribute :>> partDepth = 2;
}
```

```bash
memo-architect anatomy generate
```

The command writes the project's anatomy package from the union of its
selectors. In Architect, the element type picker shows anatomy as a hierarchy
(anatomy, then organ, then part).

!!! note "Attribution"
    The anatomy is derived from the Foundational Model of Anatomy (FMA) 5.1.0 by
    the Structural Informatics Group, University of Washington, under CC BY 4.0.
    Generated packages carry the same attribution.

## Kinds

| Kind | Extension | Use it for |
|---|---|---|
| `ClinicalProcedure` | clinical | One way to treat an indication, and what is said about it. |
| `ClinicalIndication` | clinical | The condition that is the reason for a procedure. |
| `ClinicalInstrument` | clinical | A passive thing a step uses. Specialize it for each type. |
| `ClinicalCatheter` | clinical | A tube placed in a vessel, duct or cavity. |
| `ClinicalStapler` | clinical | An instrument that joins or closes tissue with staples. |
| `ClinicalEndpoint` | clinical | The result that says the treatment is complete. |
| `ClinicalChallenge`, `ClinicalOpportunity` | clinical | What is hard, or could be better, today. Each can lead to a need. |
| `AnatomyEntity` | anatomy | The root of generated anatomy parts. |
| `AnatomySelector` | anatomy | Which FMA classes to generate, and how deep. |

## Views

- The **Clinical Procedures** page lists the procedures in one group for each general
  procedure, as a tree, as tiles, as a table or in the explorer. A group is a procedure that others
  specialize (`:>`). One that others can `include` stands apart. In the
  tree, each group and each procedure links to its page. Filters come from what the procedures' kind
  declares, such as target anatomy.
- A new workflow for a procedure is named by the procedure's `workflow`, so no `RealizesUseCase` is written for it.
  In a model that still has a separate use case for a procedure, the two are read as one page.
- A procedure reads as a book. Its overview counts the people, systems, instruments, steps and
  scenarios, with the average time and the difficulty its steps state. Below are its clinical
  workflow with its scenarios, and a section for each
  thing its kind declares (indications, target anatomy, endpoints, challenges and
  opportunities). What the model does not say is listed as not specified. The next chapter is
  its workflow, with a row of scenarios. A scenario's page shows the steps as a diagram that
  reads top to bottom, tiles, a table or a tree.
- **Relations** lists the people, systems and instruments with the steps they take part in,
  then every other link, in the same tables as a system's page.
- A clinical step names no system. The systems on the page are those that perform the
  operative steps of the workflows that refine it. **Operative workflows** on a clinical
  scenario's page lists the steps that have one, with its scenario; ↗ on a step in the
  diagram opens it. Most steps need none, and a step without one is complete.
- An operational flow ([action flow view](../views/action-flow.md)) with a
  swimlane per role shows the procedure.
- **Sidebar › Views › Use Cases** groups workflows under the use cases they realize,
  with variants as switchable rows.

The `gastric-bypass-variants` example in the ontology package models a Roux-en-Y
gastric bypass with variants, using both extensions.
