# Cybersecurity layer

**The question:** what could be attacked, by whom and how, and what protects
it—including where a successful attack would become a safety problem?

The cybersecurity layer supports threat modeling as the FDA premarket
cybersecurity guidance and IEC 81001-5-1 expect it, and ties the result back to
the risk layer so that safety and security are argued together.

![Cybersecurity layer](../../images/modeling/layer-cyber.svg)

1. **Assets and attack surfaces** — a `CybersecurityAsset` is something worth
   protecting (a drug library, therapy settings, patient data); an
   `AttackSurface` `ExposesAsset` to the outside. `SecurityProperty` records the
   confidentiality, integrity or availability objective. `StoredInformation` says where
   information is kept, and whether it is encrypted there.
2. **Trust boundaries** — a `TrustBoundary` marks where trust changes, such as
   the edge of the pump firmware or of the manufacturer's cloud.
3. **Threats** — a `Threat` is attributed to a `ThreatActor`, uses an
   `AttackTechnique` (with a framework reference such as MITRE ATT&CK), and
   `Exploits` a `Vulnerability`. `threatCategory` gives it one or more STRIDE categories. An asset is `ThreatenedBy` the threat.
4. **Mitigations and requirements** — a `CyberMitigation` `Mitigates` a
   vulnerability; a `SecurityRequirement` derives from the threat with
   `DerivesCyberRequirement`.
5. **Safety impact** — `ImpactsSafety` ties a cyber risk or threat to the
   hazard it could cause, so the safety risk analysis sees it.

A `SecurityAssessmentScope` states what an assessment covers. An
`AttackSurfaceExclusion` records that an entry point is not a way in, with the
reason. A `VulnerabilityAssessment` states whether one vulnerability can be
exploited in one software item of one system, with the statuses VEX uses.

The layer also covers assessment and postmarket work: `CyberRisk`,
`CyberRiskAssessment`, `AttackPath`, `SecurityAssessmentCase`,
`SecurityFinding`, `SecurityAssessmentReport`, `CybersecurityAssumption`, and
monitoring of SBOM entries (`AffectsSBOMEntry`, `MonitorsSBOMEntry`).

## Kinds

| Kind | Use it for |
|---|---|
| `CybersecurityAsset`, `SecurityProperty` | What to protect and which property matters. |
| `StoredInformation` | Information that is kept somewhere. |
| `AttackSurface`, `AttackSurfaceExclusion`, `TrustBoundary` | Where an attacker can reach the system, and where it was decided they cannot. |
| `ThreatActor`, `AttackTechnique`, `Threat`, `AttackPath` | Who attacks, how, and along which path. |
| `Vulnerability`, `CyberHazard` | Weaknesses and the hazards they create. |
| `VulnerabilityAssessment` | The decision on one vulnerability in one software item and system. |
| `SecurityAssessmentScope` | The boundary of an assessment. |
| `CyberRisk`, `CyberRiskAssessment` | Estimation and assessment. |
| `CyberMitigation`, `SecurityRequirement` | Controls and the requirements they produce. |
| `SecurityAssessmentCase`, `SecurityFinding`, `SecurityAssessmentReport` | Testing and its results. |

## Relationships

| Relationship | Meaning |
|---|---|
| `ThreatenedBy` | This asset is threatened by this threat. |
| `AttributedToThreatActor`, `UsesAttackTechnique` | This threat comes from this actor, using this technique. |
| `Exploits` | This threat exploits this vulnerability. |
| `ExposesAsset` | This attack surface exposes this asset. |
| `Mitigates` | This mitigation mitigates this vulnerability. |
| `DerivesCyberRequirement` | This requirement derives from this threat or cyber risk. |
| `ImpactsSafety` | This cyber element could lead to this safety hazard. |
| `CrossesTrustBoundary` | This exchange crosses a trust boundary. |
| `AssessesVulnerability`, `AssessesSoftware` | This assessment is about this vulnerability, in this software. |
| `IdentifiesVulnerability`, `AffectsSBOMEntry`, `MonitorsSBOMEntry` | Findings and SBOM monitoring. |

## Example

```sysml
connection : Mitigates
    connect control ::> strongServiceAuthentication
    to mitigatedElement ::> weakServiceAuthentication {
    attribute :>> mitigationKind = MitigationKind::vulnerability;
}

connection : DerivesCyberRequirement
    connect sourceThreatOrRisk ::> unauthorizedConfigChangeThreat
    to targetRequirement ::> reqAuthenticatedServiceAccess;
```

## In Architect

**Apps & Tools › Cybersecurity** shows one system or the whole model:

- **STRIDE** sorts the threats by category.
- **SPECTRA** lists the information that crosses each link of a system, and its
  assets, with what the model states about how each is protected.
- **Attack surface** works out the entry points of a system from its ports and
  context. Confirm an entry point, or dismiss it with a reason. **Export SPECTRA
  tables** writes a draft set of tables as CSV, JSON or SysML, based on SPECTRA, and lists what the
  model does not state.
- **Storage and boundaries** lists stored information and trust boundaries.
- **Triage** records the assessment of each vulnerability.
- **Vulnerabilities**, **Weaknesses** and **Attack techniques** list the records.
  Vulnerabilities can be imported from a CycloneDX file.
- **Export VEX** writes the assessments as an OpenVEX document.

The layer also has diagrams and documents:

- A **threat model** view (`threat-model`) is a [general view](../views/general.md)
  of assets, threats and mitigations.
- The cybersecurity viewpoint also carries document views for the threat model
  and the cybersecurity assessment; **Apps & Tools › Documents** generates them.

## Review checklist

- Is every asset behind a trust boundary, and every crossing of that boundary
  modeled?
- Does every threat that could affect safety have an `ImpactsSafety` link and a
  corresponding hazard?
- Is every mitigation verified by a security assessment case?
