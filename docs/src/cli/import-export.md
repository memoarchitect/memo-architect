# Import & Export

MEMO Architect supports lossless round-trips and structured imports/exports across engineering tools, spreadsheets, bills of materials, and regulatory packets.

## Import Commands

```bash
memo-architect import template elements --output element-template.csv
memo-architect import csv requirements.csv --dry-run
memo-architect import csv-rel links.csv
memo-architect import spectra tables.zip -o model/imported.sysml
memo-architect import behavior-tree tree.xml
memo-architect import kpar package.kpar
memo-architect import ea model.xmi
memo-architect import cameo model.xmi
memo-architect import sysand ./pkg
memo-architect import owl ontology.owl
memo-architect import source ./src
memo-architect import diff previous.csv current.csv
```

### Workbench JSON Importers

- **CycloneDX SBOM (`/sbom`):** Import CycloneDX 1.4/1.5/1.6 JSON directly in the browser, preview components, and save to `model/sbom/`.
- **Hardware BOM JSON (`/bom`):** Import structured BOM JSON (`items`/`parts`/`bom`/`components`), JSON arrays, or CycloneDX hardware JSON, preview nested assemblies, and save to `model/bom/`.

## Export Commands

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
