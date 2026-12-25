# Exporting Data & Documents

Export compiled models, regulatory DHF packets, individual documents, diagrams, and standards exchange formats from the CLI.

## Model & Graph Exports

| Format | Command | Output |
|---|---|---|
| **Compiled Model JSON** | `memo-architect export json --output model.json` | Full resolved elements, relationships, and registries. |
| **Graphviz DOT** | `memo-architect export dot --output model.dot --viewpoint VP-LOG` | Graphviz diagram for a viewpoint or whole model. |
| **OMG SPECTRA** | `memo-architect export spectra --of assessmentScope` | Draft SPECTRA tables (`csv`, `json`, or `sysml`). |
| **BehaviorTree.CPP** | `memo-architect export behavior-tree` | BehaviorTree.CPP XML from SysML v2 workflows. |
| **Ontology Exports** | `memo-architect ontology export owl \| xml \| sysand` | Export the resolved ontology as OWL, XML, or Sysand. |

## Design History File (DHF) & Document Exports

| Scope | Command | Formats |
|---|---|---|
| **All DHF documents** | `memo-architect export dhf --format docx` | `docx`, `pdf`, `html`, `md` |
| **Single document by ID** | `memo-architect export doc DOC-ICD-001 -f pdf` | `docx`, `pdf`, `html`, `md` |
| **One release's DHF** | `memo-architect export dhf --release relPump -f md` | `docx`, `pdf`, `html`, `md` |
| **Review packet** | `memo-architect dhf review-packet` | Complete review packet with index & redlines |
