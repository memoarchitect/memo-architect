# MEMO Apps & Tools Overview

The documentation in this section mirrors the **MEMO Apps & Tools** menu in the top-right corner of MEMO Architect, one group at a time:

| Launcher Group | Apps Included | Guide |
|---|---|---|
| **Explore** | Home, Books, Guided Pathways, View Explorer, Model Explorer, Nested System Explorer, Glossary & Acronyms | [Explore](explore.md) |
| **Behavioral** | Context, Clinical Procedures, Operational, Functional, Functions, Capabilities, Features | [Behavioral](behavioral.md) |
| **Structural** | Systems, Logical, Interfaces | [Structural](structural.md) |
| **Software** | Software, UI Screens, SOUP, Cybersecurity, SBOM | [Software](software.md) |
| **Hardware** | Hardware, BOM | [Hardware](hardware.md) |
| **Assurance** | Requirements, Risk Analysis, Human Factors, Verification & Validation | [Assurance](assurance.md) |
| **Review** | Traceability, Review Dashboard, Suspect Links, Rules, Model Diff, DSM, Statistics | [Review](review.md) |
| **Artifacts** | DHF Workbench, Releases, Analysis (Jupyter) | [Artifacts](artifacts.md) |
| **Tools & Workspace** | Variability, Projects & Impact, AI & MCP, Launcher, Import, Ontology, Settings | [Tools & Workspace](tools-workspace.md) |

## Fast Warm Restarts

On startup, `memo-architect dev` caches the compiled model assessment under `.memo/dev-assessment-cache.json.gz` keyed to a fingerprint of your `.sysml` files, ontology, and settings. Subsequent launches resume in seconds and only recompile changed files.
