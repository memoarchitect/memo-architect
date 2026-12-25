<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#5F8A00"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span><h1>Books &amp; View Explorer <span class="memo-route-pill">/viewpoints</span></h1></div>

**Books** turn raw SysML v2 diagrams and model elements into curated, chapter-by-chapter architecture documents aligned with **ISO/IEC/IEEE 42010**. **View Explorer** opens the same workspace with the raw tree of every declared `view` and `viewpoint` visible on the left.

![Viewpoint Book Reader](../../images/screenshots/book-reader.png)

## How Books Work Under the Hood

1. **Automatic per-system discovery:** Architect scans `model/sos/viewpoints/**/*.md`, `model/systems/<system>/viewpoints/**/*.md`, and legacy `dashboards/` folders. Each Markdown book is automatically attributed to its owning System of Systems or constituent System.
2. **Live embedded views & queries:** Instead of pasting static images that go stale, a book references views (`{{view:VIEW-ID}}`) and `memo-query` blocks. Whenever a SysML file changes, every diagram, table, and count inside the book updates automatically.
3. **One-click transition to editing:** Clicking **Open view** on any diagram inside a book jumps straight to the interactive diagram editor, where layout adjustments save directly back into the `.sysml` view.
4. **Read-only distribution:** Running `memo-architect view` exports all project books into a standalone static HTML reader with stable element links (`#e-HZ-001`) and Git commit provenance.

## Common Workflows

1. **Review a system's architecture:** Open **Explore → Books**, pick your system, choose a book, and read chapter-by-chapter using **Contents** on the left and **On this page** on the right.
2. **Browse all raw diagrams:** Open **Explore → View Explorer** to expand the viewpoint tree and jump straight to any BDD, IBD, Action Flow, State Machine, Sequence, or Matrix view.
3. **Export for design review:** Click **Export** in the book header or run `memo-architect view --output review-book`.
