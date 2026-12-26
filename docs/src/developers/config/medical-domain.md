# Medical Modeling Profile

`@memoarchitect/medical-modeling-profile` is the standard MEMO profile for medical-device
projects. It combines the reusable `@memoarchitect/ontology` vocabulary with medical
modeling rules, viewpoints, archetypes, and project templates.

## Package responsibilities

| Package | Responsibility |
|---|---|
| `@memoarchitect/ontology` | Element definitions, relationship definitions, shared semantics, native constraints, and reusable viewpoints |
| `@memoarchitect/medical-modeling-profile` | Medical-device project defaults, archetypes, templates, and profile selection |
| `@memoarchitect/methodology-default` | General modeling workflow and review gates |

Projects normally select the medical profile natively, in
`model/methodology/project.sysml` — by importing it and binding it as the
methodology:

```sysml
private import memo_methodology_profiles::*;

part projectMethodBinding : ModelMethodBinding {
    ref :>> selectedMethodology = mdDefaultDefinition;
}
```

There is no `extends:` key; see the [configuration reference](reference.md).

Model files import the public library surface:

```sysml
private import memo::*;
```

## Modeling coverage

The profile organizes a medical-device model around connected engineering
concerns.

| Concern | Representative elements | Principal review question |
|---|---|---|
| Context and use | `IntendedUse`, `User`, `UseContext`, `UseError` | Who uses the device, where, and under which conditions? |
| Operations | `ClinicalUseCase`, `OperationalUseCase`, `OperationalWorkflow`, `OperativeScenario`, `OperationalCapability` | What work and clinical outcome must be supported? |
| Requirements | `Need` (`needKind`), `Requirement` (`requirementType`: system, software, hardware and others) | What measurable obligations apply? |
| Functions and behavior | `SystemFunction`, `ComponentFunction`, `FunctionalFlow`, `StateMachine`, `BehaviorTree` | What transformations, states, and interactions are required? |
| Architecture | `LogicalComponent`, `SoftwareSystem`, `SoftwareModule`, `HardwareAssembly`, `ProcessingNode`, `LogicalInterface` | Which design elements own and realize the required behavior? |
| Safety risk | `IntendedUse`, `ReasonablyForeseeableMisuse`, `SafetyRelatedCharacteristic`, `HazardCause`, `Hazard`, `SequenceOfEvents`, `HazardousSituation`, `Harm`, `Risk`, `RiskControlMeasure`, `ResidualRisk`, `Benefit` | How can harm occur, be controlled, and be evaluated? |
| Cybersecurity | `CybersecurityAsset`, `Threat`, `Vulnerability`, `AttackPath`, `CyberMitigation`, `SecurityRequirement` | How can the connected device be compromised and protected? |
| Assurance | `VerificationCase`, `ValidationCase`, `TestRun`, `MemoEvidence` | What activity and evidence support each claim? |

## Standards-oriented use

MEMO supplies modeling structures that support standards-oriented engineering
work. Project teams remain responsible for applicability decisions, acceptance
criteria, risk acceptability, approvals, and regulatory interpretation.

### ISO 14971 risk argument

A safety-risk argument connects causes, hazards, event sequences, hazardous
situations, harms, controls, residual-risk records, verification, and evidence.

![Risk layer — the ISO 14971 chain](../../images/modeling/layer-risk.svg)

The [Risk layer](../../modeling/layers/risk.md) page explains each kind and
relationship in the chain.

### IEC 62304 software argument

Software requirements connect to software structure, deployment, SOUP
dependencies, verification cases, anomalies, and lifecycle evidence. The model
keeps system-level intent distinct from software-item responsibility.

### IEC 62366 usability argument

Users, use contexts, operational workflows, user-interface responsibilities,
use errors, risk controls, validation cases, and evidence form the usability
engineering trace.

### IEC 60601 safety argument

System requirements, essential performance claims, hardware and software
responsibilities, interfaces, risk controls, and verification evidence provide
the model structure for applicable safety reasoning.

### ISO 13485 design-control records

Needs, requirements, specifications, design elements, verification and
validation cases, evidence, decisions, and controlled document views support a
traceable design-and-development record.

## Relationship semantics

MEMO uses a SysML relationship where SysML has one, and a typed connection where it does not.

| Relationship | Source role | Target role |
|---|---|---|
| `DerivesFrom` | Need, risk, or other source driver | Requirement |
| `satisfy` (native) | Satisfying architecture element | Requirement |
| `allocate` (native) | Function | Responsible architecture element |
| `Mitigates` | Risk control | Hazard, cause, situation or vulnerability |
| `verify` (native) | Verification case | Requirement |
| `ProducesEvidence` | Verification or validation case | Evidence |
| `PackagedIn` | Software element | Deployment unit |
| `DeployedOn` | Deployment unit | Processing node |
| `RunsOn` | Runtime software or environment | Runtime environment or processing node |
| `DependsOnSoup` | Software component | SOUP item |

Use `memo-architect ontology show` to inspect the complete relationship registry resolved
for a project.

## Project validation

```bash
memo-architect ontology show
memo validate .
memo-architect validate --standards
```

Validation identifies unresolved source, unsupported kinds, relationship gaps,
and applicable consistency findings. A finding is an engineering review input;
it does not replace project judgment or approval.

## Interoperability boundary

MEMO models the device engineering concepts and the references needed for
traceability. Externally governed clinical terminologies, regulatory databases,
quality systems, test repositories, and product-data systems retain their own
authority. MEMO elements record identifiers, bindings, provenance, and evidence
locations without duplicating those external authorities.

The ontology uses the SysML v2 textual constructs of the OMG
specification, and the selected compiler checks it.
