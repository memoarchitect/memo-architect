# Assurance

The **Assurance** group covers regulated medical-device engineering disciplines: requirements management, ISO 14971 risk management, IEC 62366-1 human factors, and Verification & Validation (V&V).

## Apps in Assurance

| App | Route | What it does |
|---|---|---|
| **Requirements** | `/requirements` | System-scoped requirements management (`Requirement`, `DesignInput`, `SoftwareRequirement`, `HardwareRequirement`), `assume`/`require` constraints, allocations, and satisfaction/verification status. |
| **Risk Analysis** | `/risk` | ISO 14971 hazard analysis (`Hazard`, `HazardousSituation`, `Harm`, `SequenceOfEvents`, `RiskControlMeasure`), linked through functions/activities to systems, with severity, probability, and residual risk tracking. |
| **Human Factors** | `/human-factors` | IEC 62366-1 use-related risk analysis, user profiles, use environments, critical tasks, and usability engineering traceability. |
| **Verification & Validation** | `/verification` | `TestCase`, `TestWorkflow`, `TestScenario`, `TestRun` (including telemetry URIs & PlotJuggler layouts), and transitive verification (`TestCase → Function → Requirement`). |

See [Modeling › Requirements](../modeling/layers/requirements.md), [Risk](../modeling/layers/risk.md), [Human Factors](../modeling/layers/human-factors.md), and [Verification & Validation](../modeling/layers/verification.md) for SysML v2 modeling patterns.
