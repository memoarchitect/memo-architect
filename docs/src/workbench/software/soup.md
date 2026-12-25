<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg></span><h1>SOUP Management <span class="memo-route-pill">/soup</span></h1></div>

**SOUP** manages direct third-party Software of Unknown Provenance per **IEC 62304** (§5.3.3, §7.1.3, §8.1.2): pinned versions, functional/performance requirements, supplier anomaly evaluations, segregation/risk controls, and SOUP DHF documents.

![SOUP Workbench](../../images/screenshots/soup-workbench.png)

## How It Works

1. **Two views in one:**
   - **SOUP library:** Every `SOUPSoftwareModule` across the model, its available versions, supplier defects, and which systems use it.
   - **SOUP in a system:** Select the **System of Systems** or any constituent **System** from the tree dropdown (all systems are listed, including those with `0 SOUP` or `no release` yet) and pick a **Release**.
2. **Six compliance tabs:** **By SOUP**, **SOUP requirements**, **SOUP defects**, **Traceability**, **Risk & segregation**, and **DHF documents**.
3. **Authoring in place:** Use **Add SOUP** or **Add SOUP version** to declare new third-party dependencies and link them to software modules without hand-editing SysML.
