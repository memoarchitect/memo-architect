# Clinical and anatomy extensions

For devices used in a procedure—surgical instruments, robots, implants—the
operational layer has to describe the procedure itself: what is done, by whom,
and to which part of the body. Two extensions add that vocabulary.

```sysml
public import memo_extension_clinical::*;   // also brings in anatomy
```

![Clinical and anatomy extensions](../../images/modeling/ext-clinical-anatomy.svg)

1. **Clinical procedure** — a `ClinicalProcedure` is one way to treat an
   indication. It names its indications, its target anatomy and its workflow, and
   holds its endpoints, challenges and opportunities. It is not a workflow: it has one.
2. **Steps** — the steps are ordinary `OperativeAction`s of the workflow, with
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

- The **Procedure - Use case** page starts with the use case diagram, then lists the
  procedures in one group for each general use case, as tiles or as a table. A group is a
  use case that others specialize (`:>`). Filters come from what the procedures' kind
  declares, such as target anatomy.
- A procedure reads as a book. Its overview has one card for each thing its kind declares
  (indications, target anatomy, endpoints, challenges and opportunities), and for the time,
  instruments, systems and people that its steps state. What the model does not say is
  shown as not recorded. The next chapter is its workflow, with a row of scenarios.
  A scenario's page shows the steps as a diagram, tiles, a table or a tree.
- A clinical step names no system. The systems on the page are those that perform the
  operational steps that refine it, and the workflow's **Relations** page links to the
  operational workflow that does the same work with the system.
- An operational flow ([action flow view](../views/action-flow.md)) with a
  swimlane per role shows the procedure.
- **Sidebar › Views › Use Cases** groups procedures under the use cases they realize,
  with variants as switchable rows.

The `gastric-bypass-variants` example in the ontology package models a Roux-en-Y
gastric bypass with variants, using both extensions.
