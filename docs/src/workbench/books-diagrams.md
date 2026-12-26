# Books, Viewpoints & Diagrams

MEMO Architect turns SysML v2 `view` and `viewpoint` declarations into interactive diagrams and structured **Viewpoint Books** aligned with ISO/IEC/IEEE 42010.

## Viewpoint Books (`/dashboards`)

- **Automatic Discovery:** Architect discovers Markdown viewpoint books in both `model/**/viewpoints/**/*.md` (organized per System of Systems and constituent System) and legacy `dashboards/` folders.
- **Live Embedded Views:** Books embed live diagrams, tables, traceability matrices, and `memo-query` blocks that update automatically as the SysML model changes.
- **Dedicated Reader (`memo-architect view`):** Export any project's books and viewpoints into a standalone static reader for design reviews without exposing editing controls.

![Viewpoint Book Reader](../images/screenshots/book-reader.png)

## Diagram Kinds

Architect supports every SysML v2 standard view kind (see [Modeling › Views and Diagrams](../modeling/views/index.md) for notation details):

- **General (BDD)** — definitions, usages, specialization, and composition hierarchies
- **Interconnection (IBD)** — internal parts, ports, and connectors with orthogonal routing
- **Use Case & Context** — actors, use cases, and system boundaries
- **Action Flow** — operational/functional activities, object flows, and swimlanes
- **State Transition** — operating modes, transitions, guards, and triggers
- **Sequence** — message exchanges across lifelines
- **Grid & Browser** — tabular matrices and hierarchical trees
