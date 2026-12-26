# SPECTRA, Behavior Trees & External Modeling Tools

Use these CLI importers to bring structured cybersecurity tables, behavior trees, OMG archives, and legacy MBSE models into MEMO SysML v2.

## Supported External Importers

| Source / Format | Command | What It Produces |
|---|---|---|
| **OMG SPECTRA** (`.zip` tables) | `memo-architect import spectra tables.zip -o model/imported.sysml` | Generates a compiled SysML v2 file of cybersecurity/safety tables. Use `--dry-run` to preview first. |
| **BehaviorTree.CPP** (`.xml`) | `memo-architect import behavior-tree tree.xml` | A new SysML file with the behavior trees of a [BehaviorTree.CPP 4 file](#behaviortreecpp). |
| **KPAR** (`.kpar`) | `memo-architect import kpar package.kpar` | Unpacks and imports a KerML/SysML v2 Project Archive. |
| **Sysand Package** | `memo-architect import sysand ./pkg` | Imports a Sysand workspace or library package. |
| **OWL Ontology** (`.owl`) | `memo-architect import owl ontology.owl` | Translates OWL classes and properties into MEMO SysML v2 definitions. |
| **Enterprise Architect** (`.xmi`) | `memo-architect import ea model.xmi` | Imports Sparx Enterprise Architect XMI exports. |
| **Cameo / MagicDraw** (`.xmi`) | `memo-architect import cameo model.xmi` | Imports Cameo / MagicDraw XMI exports. |
| **Mastered Source Sync** | `memo-architect import source ./src` | Mastered re-import tracked via `@ExternalSource` annotations so renames are preserved across updates. |

## BehaviorTree.CPP

```bash
memo-architect import behavior-tree tree.xml --output model/catalog/tree.sysml
```

The import reads BehaviorTree.CPP format 4 and writes a new SysML file. It compiles the file with
your project first and never changes the files you have. Add `--dry-run` to read the result without
writing it.

| In the XML file | In the model |
|---|---|
| The library's control nodes and decorators | A control node or decorator node with its kind. `SequenceStar` becomes `sequenceWithMemory`. |
| Your own control nodes and decorators | A node with `registrationName` and no kind. `TreeNodesModel` must list it. |
| Actions and conditions, `Script`, `Sleep`, `SetBlackboard` and the other library leaves | An action node or condition node with `registrationName`. |
| `ScriptCondition` | A condition node with `conditionExpression`. |
| `SubTree` | A subtree node, linked to its tree when the file has it. |
| Ports | The attribute MEMO has for it, such as `numAttempts`, or else a parameter of the node. |
| `{entry}` | An attribute of the tree, bound to the port. |

These parts are not supported. The command names each one it finds, and writes it as a comment at the
top of the new file:

- the preconditions `_failureIf`, `_onlyIf`, `_onStart`, `_skipIf`, `_successIf` and `_while`
- the postconditions `_onSuccess`, `_onFailure`, `_onHalted` and `_post`
- `_description`, and the descriptions and default values in `TreeNodesModel`
- `include`: import the included file by itself
- `main_tree_to_execute`, when the file has several trees
- port types other than text, `int`, `double` and `bool`, which are read as `String`
- XML comments

The command refuses format 3, a `DOCTYPE`, and a node with children that is neither in the library
nor in `TreeNodesModel`, because it cannot tell a control node from a decorator.
