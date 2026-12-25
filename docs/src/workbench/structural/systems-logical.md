<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#0F766E"><svg viewBox="0 0 24 24"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg></span><h1>Systems &amp; Logical Architecture <span class="memo-route-pill">/systems</span> <span class="memo-route-pill">/logical</span></h1></div>

**Systems** lists every System of Systems and constituent `System` in your model. **Logical** breaks down each system into its implementation-neutral `Subsystem`, `LogicalComponent`, and `ComponentContainer` hierarchy—strictly scoped by SoS and System.

## Systems Directory

![Systems Directory](../../images/screenshots/structural-systems.png)

## Logical Architecture

![Logical Architecture](../../images/screenshots/logical-architecture.png)

### How SoS & System Scoping Works

- **System of Systems selected:** Shows only the SoS root and its direct constituent systems (plus any SoS-level logical parts), without flattening internal components of all constituent systems into one diagram.
- **Concrete System selected:** Renders that system directly as the root of the decomposition tree with only its own subsystems and logical components (including parts composed via its `part def`).
- **Four views:** Switch between **Tiles**, **Table**, **Explorer**, and **Diagram** in the top-right toolbar; click any element to open its neighborhood explorer.
