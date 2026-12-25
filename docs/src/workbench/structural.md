# Structural

The **Structural** tools manage your System of Systems, constituent systems, logical decomposition, and boundary Interface Control Documents (ICDs)—always scoped by SoS and System.

---

## 1. Systems (`/systems`)

**What it is:** Directory of the System of Systems and every constituent `System` in the model.

![Systems Directory](../images/screenshots/structural-systems.png)

**Step-by-step:**
1. Switch between **Tiles**, **Table**, **Explorer**, and **Tree** views in the top-right toolbar.
2. Click any system name to open its full architectural neighborhood and profile (`/explore?node=<id>`).

---

## 2. Logical Architecture (`/logical`)

**What it is:** SoS- and system-scoped logical decomposition (`System`, `Subsystem`, `LogicalComponent`, `ComponentContainer`).

![Logical Architecture](../images/screenshots/logical-architecture.png)

**Step-by-step:**
1. Use the header **System** dropdown to pick the System of Systems or any constituent `System`.
2. Viewing the **SoS** shows only the SoS root and its direct constituent systems (never flattening internal components of all systems).
3. Viewing a **concrete System** renders that system as the tree root with its logical subsystems and components.
4. Switch between **Tiles**, **Table**, **Explorer**, and **Diagram**, or click any node to open its detail view.

---

## 3. Interfaces (`/interfaces`)

**What it is:** Interface Control Documents (ICDs) and boundary interface explorer grouped by SoS and System—matching the DHF layout.

![Interfaces Page](../images/screenshots/interfaces.png)

**Step-by-step:**
1. Browse saved interface documents grouped under each **System of Systems** and **System**, or narrow with the **All systems** filter.
2. Click **New interface** (in the header, on a system row, or `+` in the left sidebar) to open the query builder (`1. System or component`, `2. Between two (optional)`, and `Port type`).
3. Review the live port counts and generated interface tables, then click **Generate interface document** to file a persistent ICD under that system's DHF documents, or **Export** to Word/PDF/HTML/Markdown.

**CLI equivalent:** `memo-architect interfaces <a> <b>` · `memo-architect export doc <DOC-ID> -f pdf`
