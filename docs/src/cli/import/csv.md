# CSV Import (Requirements, Components, Risks & Links)

Use CSV import for bulk spreadsheets of **Requirements**, **Logical/Software/Hardware Components**, **Functions**, **Hazards**, **Cybersecurity Assets / Threats / Controls**, and **Traceability Relationships**.

## Step 1: Generate a Ready-to-Fill Template

```bash
memo-architect import template elements --output elements-template.csv
memo-architect import template relations --output relationships-template.csv
```

The generated header automatically includes every attribute column defined by your project's ontology.

---

## Step 2: Elements CSV Format

### Required & Fixed Columns

| Column | Required | Description | Example |
|---|---|---|---|
| `id` | Yes | Valid SysML v2 identifier (no spaces) | `reqFlowAccuracy` |
| `name` | Yes | Human-readable display label (`@MemoIdentity label`) | `Flow rate accuracy` |
| `kind` | Yes | Ontology kind name (e.g. `Requirement`, `SoftwareRequirement`, `LogicalComponent`, `PCB`, `Hazard`, `CyberThreat`, `SecurityControl`) | `Requirement` |
| `construct` | Yes | SysML construct (`requirement`, `part`, `action`, `item`, `port`, `verification`) | `requirement` |
| `doc` | No | Prose description (`doc /* ... */`) | `"Shall maintain ±5% accuracy."` |
| *`<attribute>`* | No | Any ontology attribute column (e.g. `providedId`, `partNumber`, `revision`, `safetyClass`, `priority`) | `REQ-001` |

### Examples by Domain

=== "Requirements"
    ```csv
    id,name,kind,construct,doc,providedId
    reqFlowAccuracy,Flow rate accuracy,Requirement,requirement,"The pump shall maintain flow rate within ±5% of target.",REQ-001
    reqOcclusionAlarm,Occlusion alarm latency,SoftwareRequirement,requirement,"Software shall raise an occlusion alarm within 2 seconds.",SW-REQ-014
    ```

=== "Components & Hardware"
    ```csv
    id,name,kind,construct,doc,partNumber,revision
    pumpController,Pump Controller,LogicalComponent,part,"Coordinates closed-loop infusion delivery.",
    mainControlBoard,Main Control Board,PCB,part,"Primary PCBA hosting the safety MCU.",PCBA-1001,B
    ```

=== "Cybersecurity"
    ```csv
    id,name,kind,construct,doc
    assetFirmware,Device Firmware Image,CybersecurityAsset,part,"Signed firmware binary executed on the pump controller."
    threatUnsignedFlash,Unauthorized firmware modification,CyberThreat,item,"Attacker attempts to flash unsigned firmware over service port."
    ctrlSecureBoot,Cryptographic secure boot,SecurityControl,requirement,"Bootloader shall verify ECDSA signature before executing firmware."
    ```

---

## Step 3: Relationships CSV Format

| Column | Required | Description | Example |
|---|---|---|---|
| `sourceId` | Yes | Identifier of the source element | `reqFlowAccuracy` |
| `targetId` | Yes | Identifier of the target element | `pumpController` |
| `type` | Yes | Ontology relationship name (`SatisfiedBy`, `Mitigates`, `VerifiedBy`, `AllocatedTo`, `DerivesFrom`, etc.) | `SatisfiedBy` |
| `sourceEnd` | No | Source end role name (default: `source`) | `source` |
| `targetEnd` | No | Target end role name (default: `target`) | `target` |

```csv
sourceId,targetId,type,sourceEnd,targetEnd
reqFlowAccuracy,pumpController,SatisfiedBy,source,target
ctrlSecureBoot,threatUnsignedFlash,Mitigates,source,target
```

---

## Step 4: Preview & Import Commands

```bash
# 1. Dry-run preview (validates kinds and columns without writing files)
memo-architect import csv requirements.csv --dry-run

# 2. Write validated SysML v2 file
memo-architect import csv requirements.csv \
  --output model/systems/pump/assurance/requirements_imported.sysml \
  --package pump_requirements_imported

# 3. Import traceability relationships
memo-architect import csv-rel links.csv \
  --output model/systems/pump/assurance/traceability/imported_links.sysml

# 4. Compare two CSV drops before re-importing
memo-architect import diff previous.csv current.csv
```
