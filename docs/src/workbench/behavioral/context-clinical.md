<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#1565C0"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/></svg></span><h1>Context &amp; Clinical Procedures <span class="memo-route-pill">/context</span> <span class="memo-route-pill">/clinical</span></h1></div>

**System Context** defines the boundary between your device and the outside world (users, clinical staff, hospital networks, neighboring systems, and care settings). **Clinical Procedures** models the real-world medical workflows your device supports across the System of Systems.

## System Context

![System Context](../../images/screenshots/behavioral-context.png)

### How It Works

- Select any **System** in the top-right dropdown to focus the boundary diagram on that system of interest.
- Architect displays every external actor, neighboring system, and care setting linked to that system, along with what crosses the boundary.
- Click **Save a context diagram** to write a native `SystemContext` view in SysML v2 so it appears in **View Explorer**, **Books**, and **DHF** exports.

## Clinical Procedures

- Lists `ClinicalProcedure` elements grouped by specialization (`:>`), with filters derived from their attributes (such as target anatomy).
- Opening a procedure presents it as a structured book: people, systems, `ClinicalInstrument`s, `ClinicalStep`s, scenarios, endpoints, challenges, and opportunities—while keeping clinical steps independent of specific system implementations.
