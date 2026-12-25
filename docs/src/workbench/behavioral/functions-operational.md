<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#1565C0"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/></svg></span><h1>Functions &amp; Operational <span class="memo-route-pill">/functions</span> <span class="memo-route-pill">/functional</span> <span class="memo-route-pill">/operational</span></h1></div>

**Functions** and **Functional** organize what the device must *do*—independent of how hardware or software implements it—and trace every function to the system components that perform it, the requirements it satisfies, and the hazards/tests linked to it.

![Functions Workbench](../../images/screenshots/behavioral-functions.png)

## How It Works

1. **System-scoped function trees:** Select a **System** from the top-right picker to inspect its `SystemFunction` hierarchy. Loose function trees in the model can be allocated to a system with one click—writing native SysML `allocate` statements without moving or duplicating files.
2. **Multiple lenses:** Switch between **Tree**, **Traces**, **List**, and **Visual** views, or toggle **Overview** vs. **Coverage** to spot unallocated or untested functions.
3. **Transitive assurance backbone:** In MEMO, hazards and test scenarios link to functions/activities, and functions satisfy requirements—so Architect automatically derives transitive `Hazard → Function → System` and `Test → Function → Requirement` traceability.
4. **Operational (`/operational`):** Walks through `OperationalUseCase`s, workflows, scenarios, and operational exchanges between actors and entities.
