# MEMO Architect — Capabilities & Features Overview

**MEMO Architect** is the interactive engineering workbench for SysML v2 medical-device models built on the MEMO ontology. Every diagram, table, traceability matrix, regulatory document, query chart, and AI answer is rendered live from the same SysML v2 source files in Git — never a separate copy.

---

## At a Glance

| Pillar | What you can do | Key pages & tools |
|---|---|---|
| **Dual Exploration** | Browse the entire repository as a flat SysML catalog (**Model Explorer**) or navigate hierarchically by system, subsystem, and layer (**System Explorer**). | Home, Model Explorer, System Explorer, Books |
| **Guided Modeling** | Build a compliant model top-down from clinical context to verification with **Next step** prompts, inline editors, and automatic element status tracking (`proposed → inReview → approved → released`). | Guided Pathways, Context, Operational, Functional |
| **Architecture & Diagrams** | Author and inspect live interactive diagrams — Context, Functional Flows, Logical/Physical IBD, Interconnection, State Machines, Behavior Trees (XML import/export), and ISO 42010 Architecture Descriptions. | View Explorer, Architecture Description, Diagrams |
| **Assurance & V&V** | Manage Requirements, ISO 14971 Risk (Hazards, FMEA, Fault Trees, Risk Controls), IEC 62366 Human Factors, FDA Cybersecurity (SPECTRA), and Verification (`TestWorkflow`, `TestScenario`, telemetry-backed `TestRun`, transitive `Test → Function → Spec` trace). | Requirements, Safety & Risk, Cybersecurity, Human Factors, V&V, Traceability |
| **DHF & ISO GQL Queries** | Compile Design History File (DHF) documents per system/release with embedded live diagrams and ISO GQL graph queries rendered in **13 display formats** (tables, Mermaid graphs, bar/line charts, matrices, CSV/JSON). | Documents (DHF Workbench), Releases, Dashboards |
| **AI & MCP Integration** | Connect Cursor, Claude Code, Windsurf, or the built-in Model Assistant over MCP (`memo_interface_impact`, `memo_domain_glossary`, `memo_test_coverage`, `memo_query_visualize`, `memo_ros_idl`, plus human-reviewed write proposals). | AI Tools, `memo-architect mcp` |
| **Analysis & Review** | Run Design Structure Matrix (DSM), Change Impact, Model Diff (against Git HEAD/branches), Suspect Links, Rules & Compliance checks, and Jupyter notebooks. | Rules, Model Diff, DSM, Design Review, Jupyter |

---

## 1. Architecture Modeling & Visual Diagrams

- **System-of-Systems & Multi-System Workspaces:** Scope the entire workbench (diagrams, tables, validation, DHF, and MCP answers) to a single `System` or `SystemOfSystems` so hardware, software, clinical, risk, and V&V teams work cleanly in parallel.
- **Interactive Canvas Editing:** Drag, resize, route connectors, add elements from the model palette, set kind attributes inline, create batch allocations, and drill into nested subsystems or state machines — all written back as clean, formatted SysML v2.
- **ISO/IEC/IEEE 42010 Architecture Description:** Dedicated page (`/architecture-description`) listing stakeholders, framed concerns, viewpoints, views, correspondences, and a 5-step New View wizard.
- **Behavior Trees:** Inspect, edit, and round-trip BehaviorTree.CPP XML directly against MEMO functional and behavioral models.

## 2. End-to-End Medical Device Assurance

- **Requirements & Lifecycle Governance:** Every model element tracks its review lifecycle (`draft` / `proposed` / `inReview` / `approved` / `released`), automatically resetting to `draft` on edit; status can be updated in the UI or via `memo-architect status`.
- **Safety & Risk (ISO 14971):** Trace hazards through functions and activities transitively to systems, link risk control measures, evaluate pre/post-mitigation risk matrices, and generate FMEA/HAZOP/FTA views.
- **Software & Cybersecurity (IEC 62304 & FDA):** Track `SOUPComponent` / `SOUPVersion`, SBOMs, trust boundaries, threat scenarios, and SPECTRA export/import.
- **Verification & Validation (V&V):**
  - Model automated and manual test suites as first-class `TestWorkflow` and `TestScenario` elements linked to functional flows and functions (`perform` / `ExercisesFunction`).
  - Resolve **transitive `Test → Function → Requirement`** verification coverage automatically alongside direct `VerifiedBy` links.
  - Attach `.mcap`, Parquet, CSV, or HDF5 telemetry logs and PlotJuggler layout references directly to `TestRun` records.

## 3. DHF Workbench & ISO GQL Graph Queries

- **System-Scoped DHF:** Compile regulatory templates (21 CFR 820, ISO 14971, IEC 62304, IEC 62366, FDA Cybersecurity, SAD/SyRS) per system and release with pinned Git history.
- **ISO GQL / openCypher Queries:** Embed standard graph queries in DHF templates, dashboards, or MCP calls and render results as `auto`, `table`, `graph` (Mermaid flowchart), `chart`/`bar`/`line` (Mermaid `xychart-beta`), `matrix`, `cards`, `grouped`, `list`, `count`, `json`, or `csv`.

## 4. AI, MCP & ROS 2 / PlotJuggler Tooling

- **One MCP Surface for IDE Agents & Model Assistant:**
  - `memo_interface_impact` — EventCatalog-style producer/consumer and breaking-change impact analysis across `DataItem`, `RosMessage`, `RosTopicInterface`, and exchanges.
  - `memo_domain_glossary` — Ubiquitous-language domain glossary scoped to the active system/package.
  - `memo_test_coverage` — Direct and transitive `Test → Function → Requirement` coverage plus telemetry-backed test runs.
  - `memo_query_visualize` — Agent-driven ISO GQL execution returning Mermaid charts/graphs or tables.
  - `memo_ros_idl` — Parse OMG IDL / ROS 2 `.msg` into MEMO `RosMessage` SysML v2, or export model messages back to `.idl` / `.msg`.
  - Safe write proposals (`--write`) queued for human approval in **AI Tools › Pending changes**.

## 5. Compilers, Validation & Performance

- **Swappable Two-Stage Toolchain:** Powered by **SysML Toolkit (`sysml-toolkit` 0.14.0)** as the fast default compiler and validator, with **SysIDE** supported as a named compatibility compiler.
- **Server Health & Automation:** Exposes `/api/health` for container/CI checks, a full CLI (`memo-architect dev`, `export`, `status`, `mcp`, `lock`), and integrated Jupyter notebook support.

---

## Where to Go Next

- Ready to explore every screen in detail? See the **[Feature Tour](features.md)**.
- Setting up your first workspace? Start with **[First Workbench Session](first-session.md)**.
- Connecting Cursor or Claude Code? Read **[AI Coding Tools (MCP)](mcp-cursor.md)**.
