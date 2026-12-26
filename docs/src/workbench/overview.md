# MEMO Apps & Tools — Guided Tour

Every workbench page in MEMO Architect is launched from the **MEMO Apps & Tools** menu in the top-right corner. Each guide below is a hands-on walkthrough with live screenshots, step-by-step instructions, and matching CLI commands.

![MEMO Apps & Tools Launcher Menu](../images/screenshots/apps-launcher-menu.png)

## Navigating the Top Bar

1. **Project & Active System** (left) — shows the current project and workspace scope (System of Systems or constituent System).
2. **Global Search (`⌘K` / `Ctrl+K`)** — jump instantly to any element by name, ID (`REQ-001`, `HZD-1`), view, or tool page.
3. **Health & Validation Badge** (`100% · 15`) — shows live completeness and open rule findings; click to open **Rules**.
4. **Branch & Compiler Indicator** — shows your Git branch, dirty state, and active SysML v2 compiler (`sysml-toolkit` or `syside`).
5. **App Switcher** (top-right) — opens the **MEMO Apps & Tools** launcher shown above, organized into the 9 groups below.

## Choose a Tool Group

<div class="memo-card-grid" markdown>

<div class="memo-card memo-card-green" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#5F8A00"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span><h3>[Explore](explore.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Home</span><span class="memo-chip">Books</span><span class="memo-chip">Guided Pathways</span><span class="memo-chip">View Explorer</span><span class="memo-chip">Model Explorer</span><span class="memo-chip">Nested System Explorer</span><span class="memo-chip">Glossary</span></div>
Navigate dashboards, ISO 42010 books, element catalogs, and Focus Mode IBDs.
</div>

<div class="memo-card memo-card-blue" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#1565C0"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1"/><rect x="2" y="16" width="6" height="5" rx="1"/><rect x="16" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M5 16v-4h14v4"/></svg></span><h3>[Behavioral](behavioral/context-clinical.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Context</span><span class="memo-chip">Clinical</span><span class="memo-chip">Operational</span><span class="memo-chip">Functional</span><span class="memo-chip">Functions</span><span class="memo-chip">Capabilities</span><span class="memo-chip">Features</span></div>
Author system boundaries, clinical workflows, function trees, capabilities, and features.
</div>

<div class="memo-card memo-card-teal" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#0F766E"><svg viewBox="0 0 24 24"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg></span><h3>[Structural](structural/systems-logical.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Systems</span><span class="memo-chip">Logical</span><span class="memo-chip">Interfaces</span></div>
Drill through SoS and constituent system hierarchies, logical subsystems, and SoS/system-grouped ICDs.
</div>

<div class="memo-card memo-card-purple" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span><h3>[Software](software/architecture.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Software</span><span class="memo-chip">UI Screens</span><span class="memo-chip">SOUP</span><span class="memo-chip">Cybersecurity</span><span class="memo-chip">SBOM</span></div>
Inspect system-scoped software, detect UI screen regions, track IEC 62304 SOUP, and import CycloneDX SBOMs.
</div>

<div class="memo-card memo-card-orange" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#C2410C"><svg viewBox="0 0 24 24"><path d="M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg></span><h3>[Hardware](hardware.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Hardware</span><span class="memo-chip">BOM</span></div>
Explore hardware assemblies, PCBs, and processing nodes per system, and import Hardware BOM JSON into SysML v2.
</div>

<div class="memo-card memo-card-rose" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#B91C1C"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span><h3>[Assurance](assurance/requirements.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Requirements</span><span class="memo-chip">Risk Analysis</span><span class="memo-chip">Human Factors</span><span class="memo-chip">V&amp;V</span></div>
Manage requirements, ISO 14971 hazard analyses, dFMEA, usability risks, and V&V test runs.
</div>

<div class="memo-card memo-card-purple" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#9333EA"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg></span><h3>[Review](review/traceability-dsm.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Traceability</span><span class="memo-chip">Review</span><span class="memo-chip">Suspect Links</span><span class="memo-chip">Rules</span><span class="memo-chip">Model Diff</span><span class="memo-chip">DSM</span><span class="memo-chip">Statistics</span></div>
Audit matrices, rule toggles, coupling DSMs, and model completeness.
</div>

<div class="memo-card memo-card-green" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#15803D"><svg viewBox="0 0 24 24"><path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/></svg></span><h3>[Artifacts](artifacts/dhf.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">DHF Workbench</span><span class="memo-chip">Releases</span><span class="memo-chip">Jupyter Analysis</span></div>
Generate per-system Word/PDF/HTML/Markdown DHF packets, pin release records, and run notebooks.
</div>

<div class="memo-card memo-card-teal" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#334155"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg></span><h3>[Tools &amp; Workspace](tools/settings-ontology.md)</h3></div>
<div class="memo-chips"><span class="memo-chip">Variability</span><span class="memo-chip">Impact</span><span class="memo-chip">AI &amp; MCP</span><span class="memo-chip">Launcher</span><span class="memo-chip">Import</span><span class="memo-chip">Ontology</span><span class="memo-chip">Settings</span></div>
Configure compilers, manage product families, import data, and connect AI tools via MCP.
</div>

</div>
