<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#0F766E"><svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg></span><h1>Interfaces &amp; ICDs <span class="memo-route-pill">/interfaces</span></h1></div>

The **Interfaces** tool lets you audit every port, connector, and item flow crossing a system or component boundary—and turn any interface query into a persistent, exportable **Interface Control Document (ICD)** filed under that system's DHF.

![Interfaces Page](../../images/screenshots/interfaces.png)

## How It Works

1. **SoS & System-grouped home:** By default, `/interfaces` lists saved interface documents and live boundary interface counts grouped by **System of Systems** and each constituent **System** (matching the DHF layout). Use the **All systems** tree dropdown to focus on one system.
2. **On-demand query & ICD builder:** Click **New interface** (in the header, on a system section, or `+` in the left sidebar) to open the 2-step picker:
   - **1. System or component** — choose any system, subsystem, or component from the cascading tree.
   - **2. Between two (optional)** — leave as *Anything outside it* for all boundary interfaces, or pick a second system/component to isolate interfaces between those two (with ontology port-compatibility checks).
   - **Port type** — optionally filter to a specific port family (e.g. electrical, ROS, fluidic).
3. **Generate & export:** Click **Generate interface document** to save a DHF document containing live `select: interfaces` `memo-query` blocks, or export directly to **Word (`.docx`)**, **PDF**, **HTML**, or **Markdown**.

**CLI equivalents:** `memo-architect interfaces <a> <b>` · `memo-architect export doc DOC-ICD-001 -f pdf`
