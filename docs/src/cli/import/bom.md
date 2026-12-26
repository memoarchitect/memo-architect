# Hardware BOM Import (JSON)

Import hardware Bills of Materials from ERP, PLM, or ECAD exports into MEMO physical SysML v2 declarations under `model/bom/`.

## Supported JSON Shapes

1. **Structured Object** — `{ "title": "…", "items": [ … ] }` (also accepts `parts`, `bom`, or `components` as the array key, with recursive `children`/`parts`/`items`/`components` for sub-assemblies).
2. **Top-Level Array** — `[ { "name": "…", "partNumber": "…" }, … ]`.
3. **CycloneDX Hardware BOM** — `{ "bomFormat": "CycloneDX", "components": [ … ] }`.

## Field Mapping

| JSON Field (accepted aliases) | Maps to MEMO SysML v2 | Required |
|---|---|---|
| `name` (`partName`, `title`, `label`) | `@MemoIdentity label` + part identifier | Yes *(or `partNumber`)* |
| `partNumber` (`part_number`, `pn`, `mpn`, `sku`, `bom-ref`) | `attribute :>> partNumber` | No |
| `revision` (`rev`, `version`) | `attribute :>> revision` | No |
| `supplier` (`manufacturer`, `vendor`) | `attribute supplier : String` | No |
| `quantity` (`qty`, `count`) | `attribute quantity : Integer` (emitted when `> 1`) | No *(default `1`)* |
| `referenceDesignator` (`refdes`, `designator`) | `attribute referenceDesignator : String` | No |
| `description` (`doc`, `notes`) | `doc /* ... */` | No |
| `kind` (`category`, `type`) | MEMO hardware kind (see table below) | No |
| `children` (`parts`, `items`, `components`) | Nested `part` declarations | No |

### Supported `kind` Aliases

| Input Value | MEMO Ontology Kind |
|---|---|
| `assembly` *(or any item with `children`)* | `HardwareAssembly` |
| `subassembly` | `PhysicalSubassembly` |
| `pcb`, `pcba`, `board` | `PCB` |
| `electronic`, `electronics` | `ElectronicComponent` |
| `cable`, `harness` | `Cable` |
| `connector` | `Connector` |
| `enclosure` | `MechanicalEnclosure` |
| `mechanical` | `MechanicalComponent` |
| `mcu`, `cpu`, `processor` | `ProcessingNode` |
| `memory` | `MemoryDevice` |
| `sensor` / `actuator` / `power` | `Sensor` / `Actuator` / `PowerSupply` |
| *(omitted leaf part)* | `HardwareComponent` |

## Examples

=== "Structured Nested BOM"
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
        { "name": "Power Harness", "partNumber": "CBL-009", "kind": "cable" }
      ]
    }
    ```

=== "Flat JSON Array"
    ```json
    [
      { "name": "10k Resistor", "partNumber": "RES-10K", "qty": 4, "supplier": "PassiveCo", "kind": "electronic" },
      { "name": "Pump Enclosure", "partNumber": "ENC-200", "revision": "A", "kind": "enclosure" }
    ]
    ```

## How to Import

1. Open **Hardware → BOM** (`/bom`) in MEMO Architect.
2. Optionally choose the target **System** in the top picker (links the root assembly via `RealizedBy`).
3. Click **Import BOM JSON**, choose your `.json` / `.bom.json` file, inspect the hierarchical preview table, and click **Save**.
4. Architect writes `model/bom/bom_<name>.sysml` and recompiles the model automatically.
