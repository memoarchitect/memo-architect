# Importing & Exporting Data

MEMO Architect lets you import existing engineering spreadsheets, bills of materials, cybersecurity tables, and external models directly into validated SysML v2 files—both from the **CLI** and from the **Workbench UI**.

---

## 1. Requirements, Components, Risks & Cybersecurity (CSV)

Any ontology element—**Requirements**, **Logical/Software/Hardware Components**, **Functions**, **Hazards**, **Risk Controls**, **Cybersecurity Assets / Threats / Security Controls**, or **Test Cases**—can be imported from CSV.

### Generate a Template First

```bash
memo-architect import template elements --output elements-template.csv
memo-architect import template relations --output relationships-template.csv
```

### Expected Elements CSV Format

Fixed columns: `id,name,kind,construct,doc`, followed by any optional attribute columns supported by that ontology kind (e.g., `providedId`, `partNumber`, `revision`, `safetyClass`, `severity`, `priority`).

#### Example: Requirements (`requirements.csv`)

```csv
id,name,kind,construct,doc,providedId
reqFlowAccuracy,Flow rate accuracy,Requirement,requirement,"The infusion pump shall maintain flow rate within ±5% of the programmed target.",REQ-001
reqOcclusionAlarm,Occlusion alarm latency,SoftwareRequirement,requirement,"The controller software shall raise an occlusion alarm within 2 seconds.",SW-REQ-014
```

#### Example: Components & Hardware (`components.csv`)

```csv
id,name,kind,construct,doc,partNumber,revision
pumpController,Pump Controller,LogicalComponent,part,"Coordinates closed-loop infusion delivery.",
mainControlBoard,Main Control Board,PCB,part,"Primary electronics PCBA hosting the safety MCU.",PCBA-1001,B
```

#### Example: Cybersecurity Threats & Controls (`cyber.csv`)

```csv
id,name,kind,construct,doc
assetFirmwareImage,Device Firmware Image,CybersecurityAsset,part,"Signed firmware binary executed on the pump controller."
threatUnauthorizedUpdate,Unauthorized firmware modification,CyberThreat,item,"Attacker attempts to flash unsigned firmware over service port."
ctrlSecureBoot,Cryptographic secure boot,SecurityControl,requirement,"The bootloader shall verify the ECDSA signature before executing firmware."
```

### Import Command

```bash
# Preview what will be generated without writing files
memo-architect import csv requirements.csv --dry-run

# Write validated SysML v2 into your project
memo-architect import csv requirements.csv --output model/systems/pump/assurance/requirements_imported.sysml --package pump_requirements_imported
memo-architect import csv components.csv --output model/systems/pump/arch/logical/components_imported.sysml
memo-architect import csv cyber.csv --output model/systems/pump/assurance/cybersecurity/cyber_imported.sysml
```

You can also compare a new CSV drop against a previous one before importing:

```bash
memo-architect import diff previous.csv current.csv
```

---

## 2. Traceability Relationships (CSV)

### Expected Relationships CSV Format

Columns: `sourceId,targetId,type,sourceEnd,targetEnd`

```csv
sourceId,targetId,type,sourceEnd,targetEnd
reqFlowAccuracy,pumpController,SatisfiedBy,source,target
ctrlSecureBoot,threatUnauthorizedUpdate,Mitigates,source,target
```

### Import Command

```bash
memo-architect import csv-rel links.csv --output model/systems/pump/assurance/traceability/imported_links.sysml
```

---

## 3. Software Bill of Materials — SBOM (CycloneDX JSON)

MEMO Architect imports **CycloneDX 1.4 / 1.5 / 1.6 JSON** directly into `SoftwareBillOfMaterials` and `SBOMEntry` SysML v2 declarations under `model/sbom/`.

### Expected CycloneDX JSON Format

```json
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.5",
  "metadata": {
    "timestamp": "2026-01-15T10:00:00Z",
    "component": { "name": "Pump Controller Firmware" }
  },
  "components": [
    {
      "bom-ref": "pkg:generic/openssl@3.0.13",
      "name": "openssl",
      "version": "3.0.13",
      "supplier": { "name": "OpenSSL Software Foundation" },
      "licenses": [{ "license": { "id": "Apache-2.0" } }],
      "purl": "pkg:generic/openssl@3.0.13",
      "hashes": [{ "alg": "SHA-256", "content": "e3b0c442..." }]
    }
  ]
}
```

### How to Import

1. Open **Software → SBOM** (`/sbom`) in MEMO Architect.
2. Select the target **System** in the top picker.
3. Click **Import CycloneDX SBOM**, choose your `.json` / `.cdx.json` file, inspect the preview table, and click **Save** to write `model/sbom/sbom_<system>_<name>.sysml`.

---

## 4. Hardware Bill of Materials — BOM (JSON)

MEMO Architect imports **Hardware BOM JSON** (structured ERP/PLM/ECAD objects, flat JSON arrays, or CycloneDX hardware BOM JSON) into `HardwareAssembly`, `PCB`, `Cable`, `MechanicalEnclosure`, `ProcessingNode`, and `HardwareComponent` SysML v2 declarations under `model/bom/`.

### Expected Hardware BOM JSON Formats

#### Option A: Structured BOM JSON (with optional nested `children`)

```json
{
  "title": "Infusion Pump Hardware",
  "items": [
    {
      "name": "Main Control Board",
      "partNumber": "PCBA-1001",
      "revision": "B",
      "supplier": "Acme Electronics",
      "kind": "pcb",
      "children": [
        {
          "name": "Safety MCU",
          "partNumber": "MCU-42",
          "supplier": "Silicon Corp",
          "kind": "mcu",
          "quantity": 2,
          "referenceDesignator": "U1"
        }
      ]
    },
    {
      "name": "Power Harness",
      "partNumber": "CBL-009",
      "kind": "cable",
      "description": "Main DC power harness"
    }
  ]
}
```

#### Option B: Top-Level JSON Array

```json
[
  { "name": "10k Resistor", "partNumber": "RES-10K", "qty": 4, "supplier": "PassiveCo", "kind": "electronic" },
  { "name": "Pump Enclosure", "partNumber": "ENC-200", "revision": "A", "kind": "enclosure" }
]
```

Supported `kind` aliases: `assembly`, `subassembly`, `pcb` / `pcba`, `electronic`, `cable` / `harness`, `connector`, `enclosure`, `mechanical`, `mcu` / `cpu` / `processor`, `memory`, `sensor`, `actuator`, `power`.

### How to Import

1. Open **Hardware → BOM** (`/bom`) in MEMO Architect.
2. Optionally select the target **System** in the top picker (links the root assembly via `RealizedBy`).
3. Click **Import BOM JSON**, select your `.json` / `.bom.json` file, review the hierarchical preview table, and click **Save** to write `model/bom/bom_<name>.sysml`.

---

## 5. Cybersecurity (SPECTRA) & External Modeling Tools

| Source / Standard | CLI Command | Notes |
|---|---|---|
| **SPECTRA Tables** | `memo-architect import spectra tables.zip -o model/imported.sysml` | Imports OMG SPECTRA cybersecurity/safety tables into a new compiled SysML file (`--dry-run` previews first). |
| **Behavior Trees** | `memo-architect import behavior-tree tree.xml` | Imports BehaviorTree.CPP XML into SysML v2 actions/workflows. |
| **KPAR Package** | `memo-architect import kpar package.kpar` | Imports a KerML/SysML v2 Project Archive (`.kpar`). |
| **Sysand Package** | `memo-architect import sysand ./pkg` | Imports a Sysand workspace/package. |
| **OWL Ontology** | `memo-architect import owl ontology.owl` | Translates an OWL ontology into MEMO SysML v2 definitions. |
| **Enterprise Architect / Cameo** | `memo-architect import ea model.xmi` / `import cameo model.xmi` | Imports XMI exports from Sparx EA or Cameo/MagicDraw. |
| **External Source Sync** | `memo-architect import source ./src` | Mastered re-import tracked via `@ExternalSource` annotations. |

---

## 6. Export Commands

```bash
memo-architect export json --output model.json
memo-architect export dot --output model.dot --viewpoint VP-LOG
memo-architect export dhf --format docx          # docx, pdf, html, or md
memo-architect export doc DOC-ICD-001 -f pdf     # single document by ID
memo-architect export dhf --release relPump -f md
memo-architect export spectra --of assessmentScope
memo-architect export behavior-tree
memo-architect ontology export owl               # owl, xml, or sysand
```
