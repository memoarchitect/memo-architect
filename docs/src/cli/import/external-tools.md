# SPECTRA, Behavior Trees & External Modeling Tools

Use these CLI importers to bring structured cybersecurity tables, behavior trees, OMG archives, and legacy MBSE models into MEMO SysML v2.

## Supported External Importers

| Source / Format | Command | What It Produces |
|---|---|---|
| **OMG SPECTRA** (`.zip` tables) | `memo-architect import spectra tables.zip -o model/imported.sysml` | Generates a compiled SysML v2 file of cybersecurity/safety tables. Use `--dry-run` to preview first. |
| **BehaviorTree.CPP** (`.xml`) | `memo-architect import behavior-tree tree.xml` | Imports BehaviorTree.CPP XML nodes into SysML v2 action/workflow trees. |
| **KPAR** (`.kpar`) | `memo-architect import kpar package.kpar` | Unpacks and imports a KerML/SysML v2 Project Archive. |
| **Sysand Package** | `memo-architect import sysand ./pkg` | Imports a Sysand workspace or library package. |
| **OWL Ontology** (`.owl`) | `memo-architect import owl ontology.owl` | Translates OWL classes and properties into MEMO SysML v2 definitions. |
| **Enterprise Architect** (`.xmi`) | `memo-architect import ea model.xmi` | Imports Sparx Enterprise Architect XMI exports. |
| **Cameo / MagicDraw** (`.xmi`) | `memo-architect import cameo model.xmi` | Imports Cameo / MagicDraw XMI exports. |
| **Mastered Source Sync** | `memo-architect import source ./src` | Mastered re-import tracked via `@ExternalSource` annotations so renames are preserved across updates. |
