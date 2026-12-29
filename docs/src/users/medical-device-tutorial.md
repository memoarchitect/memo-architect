# End-to-End Medical Device Tutorial

This tutorial uses the GPCA reference pump to teach the complete workflow without
inventing a second, inconsistent example model.

## Outcome

You will:

- run and inspect a complete model;
- follow one scenario across layers;
- identify a missing or weak trace;
- make a small source change;
- validate and review the result.

## 1. Launch the example

```bash
git clone https://github.com/memoarchitect/memo-gpca-example.git
cd memo-gpca-example
memo dev
```

Work in this clone throughout the tutorial. Edits persist when Architect exits. Open **Books → GPCA Pump Architecture** and start with the context view.

## 2. Follow the patient-bolus scenario

In the workbench, locate:

1. the patient (`actorPatient`, a `User`);
2. the request-bolus operative action (`oaRequestBolus`);
3. the *Deliver PCA therapy* use case and its workflows;
4. the patient-bolus functional flow (`fcPatientBolus`);
5. the enforce-limits and command-pump functions (`fnEnforceLimits`, `fnCommandPump`);
6. the requirements derived from the request (`reqCs25` and others);
7. the over-infusion hazard (`overdoseHazard`) and its controls;
8. the verification cases that verify those requirements (`vcLockout`).

Use incoming and outgoing relationships in the Properties panel to move between
them. The [Layers](../modeling/layers/index.md) pages explain each kind you
meet.

## 3. Read the source

Open the `model` folder of the checkout in your editor:

- `sos/arch/operational/gpca_context.sysml` and `gpca_operational.sysml`

and in `systems/gpca_pump/`:

- `arch/functional/gpca_system.sysml`
- `arch/logical/gpca_architecture.sysml`
- `assurance/requirements/gpca_requirements.sysml`
- `assurance/risk/gpca_risk.sysml`
- `assurance/verification/gpca_verification.sysml`
- `assurance/traceability/gpca_trace.sysml`

Search for one selected element name in `gpca_trace.sysml` and read every
connection around it.

## 4. Validate

In a second terminal, from the project root:

```bash
memo validate .
```

Choose one finding or one trace you want to understand. State the engineering
question before changing the model.

## 5. Make and review a bounded change

Edit the appropriate element or trace, save, and inspect the live
workbench update. Rerun validation. Confirm that:

- the intended finding changed;
- unrelated layers did not regress;
- the relationship direction is correct;
- the relevant review view remains understandable.

## 6. Apply the pattern to your project

Create a new project with `memo init my-device`, then build one vertical scenario slice.
Use [Start a New Project](new-project.md) and
[Model Your Device](modeling-guide.md) as the checklist.
