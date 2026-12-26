<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span><h1>Software Architecture <span class="memo-route-pill">/software</span></h1></div>

**Software Architecture** organizes your IEC 62304 software systems, modules, and runtime/deployment realization—scoped by **System of Systems** or constituent **System** so multi-system projects stay clean.

![Software Architecture](../../images/screenshots/software-architecture.png)

## How It Works

1. **System-driven scoping:** Pick any System of Systems or constituent System (or `All systems`) from the header dropdown. Architect includes software elements at home in that system plus any `SoftwareSystem` linked to it via `realizedBy`, along with its composed modules and carrying `RuntimeEnvironment` hosts.
2. **Implementation vs. Realization:** The **Implementation** shelf shows how software systems decompose into modules and which logical subsystems they realize; the **Realization** shelf shows `SoftwareDeploymentUnit` and `RuntimeEnvironment` packaging (`PackagedIn`, `RunsOn`, `DeployedOn`).
3. **Drill-down & views:** Switch between **Diagram**, **Tiles**, **Table**, and **Explorer**, or click any software module to inspect its ports, interfaces, SOUP dependencies, and requirements.
