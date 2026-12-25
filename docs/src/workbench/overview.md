# MEMO Apps & Tools

This handbook mirrors the **MEMO Apps & Tools** menu in the top-right corner of MEMO Architect, one group at a time. Choose a group below to learn what each app does, when to use it, and how it connects to your SysML v2 model.

<div class="memo-card-grid" markdown>

<div class="memo-card memo-card-teal" markdown>

### [Explore](explore.md)

**Home, Books, Guided Pathways, View Explorer, Model Explorer, Nested System Explorer & Glossary.** Navigate from high-level dashboards and ISO 42010 books down to infinite-depth Focus Mode IBDs.

</div>

<div class="memo-card memo-card-blue" markdown>

### [Behavioral](behavioral.md)

**Context, Clinical Procedures, Operational, Functional, Functions, Capabilities & Features.** Capture intended use, workflows, action flows, operational capabilities, and product features.

</div>

<div class="memo-card memo-card-teal" markdown>

### [Structural](structural.md)

**Systems, Logical & Interfaces.** Inspect SoS and constituent system decompositions, logical subsystems, and SoS/system-grouped Interface Control Documents (ICDs).

</div>

<div class="memo-card memo-card-purple" markdown>

### [Software](software.md)

**Software, UI Screens, SOUP, Cybersecurity & SBOM.** Manage IEC 62304 software architecture, screen capture regions, SOUP compliance across all systems, threat models, and CycloneDX SBOMs.

</div>

<div class="memo-card memo-card-orange" markdown>

### [Hardware](hardware.md)

**Hardware & BOM.** Explore system-scoped assemblies, PCBs, cables, and processing nodes, and import Hardware BOM JSON directly into SysML v2.

</div>

<div class="memo-card memo-card-rose" markdown>

### [Assurance](assurance.md)

**Requirements, Risk Analysis, Human Factors & Verification.** Trace requirements, ISO 14971 hazards, IEC 62366 usability, and transitive `Test → Function → Requirement` evidence.

</div>

<div class="memo-card memo-card-green" markdown>

### [Review](review.md)

**Traceability, Review Dashboard, Suspect Links, Rules, Model Diff, DSM & Statistics.** Audit closure rules, coupling matrices, lifecycle status, and Git branch diffs.

</div>

<div class="memo-card memo-card-blue" markdown>

### [Artifacts](artifacts.md)

**DHF Workbench, Releases & Analysis (Jupyter).** Generate per-system Word/PDF/HTML/Markdown DHF packets, pin release records, and run live Jupyter notebooks.

</div>

<div class="memo-card memo-card-purple" markdown>

### [Tools & Workspace](tools-workspace.md)

**Variability, Projects & Impact, AI & MCP, Launcher, Import, Ontology & Settings.** Manage product families, PR blast radius, AI/MCP tools, and project configuration.

</div>

</div>

## Fast Warm Restarts

On startup, `memo-architect dev` caches the compiled model assessment under `.memo/dev-assessment-cache.json.gz` keyed to a fingerprint of your `.sysml` files, ontology, and settings. Subsequent launches resume in seconds and only recompile changed files.
