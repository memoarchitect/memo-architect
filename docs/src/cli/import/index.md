# Importing Data Overview

Choose the format that matches your source data. Every importer validates against your project's resolved ontology before writing SysML v2 files.

| Data You Have | Expected Format | Where to Run | Guide |
|---|---|---|---|
| **Requirements, Components, Hazards, Cybersecurity, Traceability** | CSV (`.csv`) | CLI (`memo-architect import csv` / `csv-rel`) or **Tools & Workspace → Import** | [CSV Import](csv.md) |
| **Software Bill of Materials (SBOM)** | CycloneDX 1.4 / 1.5 / 1.6 JSON (`.json`, `.cdx.json`) | Workbench **Software → SBOM** (`/sbom`) | [SBOM (CycloneDX JSON)](sbom.md) |
| **Hardware Bill of Materials (BOM)** | Structured JSON, JSON Array, or CycloneDX Hardware JSON (`.json`, `.bom.json`) | Workbench **Hardware → BOM** (`/bom`) | [Hardware BOM (JSON)](bom.md) |
| **Cybersecurity & Safety Tables** | OMG SPECTRA archive (`.zip`) | CLI (`memo-architect import spectra`) | [SPECTRA & External Tools](external-tools.md) |
| **Behavior Trees, KPAR, Sysand, OWL, EA / Cameo** | XML, `.kpar`, XMI, OWL | CLI (`memo-architect import …`) | [SPECTRA & External Tools](external-tools.md) |
