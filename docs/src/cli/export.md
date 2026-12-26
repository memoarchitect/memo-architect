# Exporting Data & Documents

Export compiled models, regulatory DHF packets, individual documents, diagrams, and standards exchange formats from the CLI.

## Model & Graph Exports

| Format | Command | Output |
|---|---|---|
| **Compiled Model JSON** | `memo-architect export json --output model.json` | Full resolved elements, relationships, and registries. |
| **Graphviz DOT** | `memo-architect export dot --output model.dot --viewpoint VP-LOG` | Graphviz diagram for a viewpoint or whole model. |
| **OMG SPECTRA** | `memo-architect export spectra --of assessmentScope` | Draft SPECTRA tables (`csv`, `json`, or `sysml`). |
| **BehaviorTree.CPP** | `memo-architect export behavior-tree --tree <name>` | A behavior tree and its subtrees as [BehaviorTree.CPP 4 XML](#behaviortreecpp). |
| **Ontology Exports** | `memo-architect ontology export owl \| xml \| sysand` | Export the resolved ontology as OWL, XML, or Sysand. |

### BehaviorTree.CPP

The file is BehaviorTree.CPP format 4, checked against the schema of version 4.11 (`bt4.xsd`).

```bash
memo-architect export behavior-tree --tree ReturnToDock --output return-to-dock.xml
```

The export writes the tree you name and every tree its subtrees run. A port gets the value it has
in the model, or `{entry}` when it is bound to a blackboard entry of the tree. Nodes of your own
are listed in `TreeNodesModel` with their ports.

The command prints a note for everything in the model that the file has no place for:

- the tick rate of a tree, and a blackboard entry that no port uses
- `isAsync`, descriptions, and the function a node invokes
- the direction of a subtree's ports, and port types other than `String`, `Integer`, `Real` and `Boolean`

It writes nothing, and says why, when the tree cannot be a valid file. Examples are a decorator
without exactly one child, a delay without a duration, and a control node without a kind.

## Design History File (DHF) & Document Exports

| Scope | Command | Formats |
|---|---|---|
| **All DHF documents** | `memo-architect export dhf --format docx` | `docx`, `pdf`, `html`, `md` |
| **Single document by ID** | `memo-architect export doc DOC-ICD-001 -f pdf` | `docx`, `pdf`, `html`, `md` |
| **One release's DHF** | `memo-architect export dhf --release relPump -f md` | `docx`, `pdf`, `html`, `md` |
| **Review packet** | `memo-architect dhf review-packet` | Complete review packet with index & redlines |
