# Structural

The **Structural** group defines the System of Systems, constituent systems, logical architecture, and boundary interfaces—always scoped by SoS and System rather than flattened across the whole model.

## Apps in Structural

| App | Route | What it does |
|---|---|---|
| **Systems** | `/systems` | Overview of the System of Systems and every constituent `System` with their decomposition and profiles. |
| **Logical** | `/logical` | System-scoped logical architecture (`System`, `Subsystem`, `LogicalComponent`, `ComponentContainer`) in Diagram, Tiles, Table, or Explorer view. |
| **Interfaces** | `/interfaces` | Interface control documents (ICDs) and boundary interface summaries grouped by SoS and System, with an on-demand **New interface** query & ICD builder. |

## Logical Architecture (`/logical`)

![Logical Architecture](../images/screenshots/logical-architecture.png)

- Use the header **System** dropdown to switch between the System of Systems and any constituent `System`.
- When viewing a System of Systems, Architect shows the SoS root and its direct constituent systems (without flattening internal components of every system).
- When viewing a concrete System, Architect renders that system as the decomposition root with its logical subsystems and components.

## Interfaces (`/interfaces`)

![Interfaces Page](../images/screenshots/interfaces.png)

- Lists saved interface documents and boundary interface counts grouped by **System of Systems** and each constituent **System** (matching the DHF layout).
- Click **New interface** to choose a system or component (and optionally a second system/component and port type), preview live interfaces, and generate an ICD filed under that system's DHF documents.
