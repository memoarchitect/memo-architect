<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#0F766E"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><rect x="6" y="6" width="5" height="5" rx="1"/><rect x="13" y="13" width="5" height="5" rx="1"/><path d="M11 8.5h4.5V13"/></svg></span><h1>Nested System Explorer <span class="memo-route-pill">/nested-system-explorer</span></h1></div>

**Nested System Explorer** is an interactive, infinite-depth architecture drill-down studio. It pairs a hierarchical part tree on the left, a live internal block diagram (IBD) in the center, and a tabbed element inspector on the right.

![Nested System Explorer](../../images/screenshots/nested-system-explorer.png)

## How It Works

- **System-scoped starting point:** Pick the **System of Systems** or any constituent **System** from the top-left tree dropdown. Architect derives the live composition hierarchy and internal port connections directly from your compiled SysML v2 model—no manual diagram wiring required.
- **One layer at a time:** The tree and the diagram show the **Logical** parts, the **Hardware**, or the **Software**, and never mix them. The explorer opens on **Logical**. Hardware and software realize a system and are not parts inside it, so those two open on the hardware or software that realizes the system you picked, and name what it realizes.
- **Live inspector:** Selecting any box updates the right-hand panel with its **Description**, **Properties**, **Relations**, and **Connected Diagrams** (clicking **Profile** opens its full element page).
- **Focus Mode:** Clicking **Focus mode** (top-right or above the canvas) hides the left tree and right inspector to maximize the diagram. In Focus Mode, **single-clicking any child box** drills directly into its internal diagram; use the breadcrumb trail to step back up or press `Esc` to exit.

## Common Workflows

1. **Architecture design review:** Enter **Focus mode**, start at the System of Systems, and click down through constituent systems → subsystems, then switch to **Hardware** or **Software** for the boards or the modules, while walking reviewers through live port connections.
2. **Trace an internal interface:** Click any subsystem in the left tree to inspect its internal connectors, then open **Relations** in the right inspector to verify linked requirements or risks.
