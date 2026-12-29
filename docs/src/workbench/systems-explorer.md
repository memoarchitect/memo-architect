# Systems & Nested Explorer

MEMO Architect keeps multi-system and System-of-Systems (SoS) models organized hierarchically—never flattened into one giant list.

## Nested System Explorer & Focus Mode

Open **Nested System Explorer** to navigate from a System of Systems down through constituent systems, logical subsystems, hardware assemblies, and software modules with live internal connections and inline properties.

![Nested System Explorer](../images/screenshots/nested-system-explorer.png)

- **System Picker:** Switch between the System of Systems and any constituent system using the tree dropdown.
- **One layer at a time:** See the `Logical` parts, the `Hardware`, or the `Software`. The layers are never mixed.
- **Focus Mode:** Click **Focus Mode** to hide surrounding panels and expand the diagram full-screen. Single-clicking any child box drills directly into its internal diagram; press `Esc` or click **Exit Focus** to return.

## Logical, Software & Hardware Views

Each discipline page (`/logical`, `/software`, `/hardware`) is **SoS- and system-driven**:

![Logical Architecture](../images/screenshots/logical-architecture.png)

- **Logical (`/logical`):** Scopes to the selected System of Systems or constituent `System`, rendering that system as the decomposition root with its subsystems and logical components.
- **Software (`/software`):** Shows the selected system's `SoftwareSystem`, `SoftwareModule` hierarchy, and `RuntimeEnvironment` / `SoftwareDeploymentUnit` realization (with an optional `All systems` view).
- **Hardware (`/hardware`):** Shows the selected system's `HardwareSystem`, assemblies, parts, `ProcessingNode`s, and `MemoryDevice`s.

![Software Architecture](../images/screenshots/software-architecture.png)

Every box, tile, or table row opens that element's detail and neighborhood explorer (`/explore?node=<id>`).
