<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#B91C1C"><svg viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></span><h1>Requirements <span class="memo-route-pill">/requirements</span></h1></div>

The **Requirements** workbench manages User Needs, System Requirements, Software Requirements, SOUP Requirements, and Hardware Requirements scoped per system—with live gap filters and derivation/verification badges.

![Requirements Workbench](../../images/screenshots/assurance-requirements.png)

## How It Works

1. **System & category scoping:** Choose a **System** and switch between **All**, **User needs**, **System**, **Software**, **SOUP**, and **Hardware** tabs.
2. **Instant gap filtering:** Click **No test** or **Not allocated** pills to isolate requirements missing verification cases or design allocations.
3. **Inline inspection:** Selecting any row opens its **Description**, **Properties**, **Relations**, and counts (`Derived from`, `Refined by`, `Satisfied by`, `No test`) on the right.
4. **Authoring & bulk import:** Click **+ Add need** or **+ Add requirement** in the UI, scaffold EARS stubs via `memo-architect new requirement`, or bulk-import spreadsheets via [CSV Import](../../cli/import/csv.md).
