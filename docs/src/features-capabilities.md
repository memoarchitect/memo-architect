# Features & Capabilities

**Architecture-centric, System-as-Code MBSE built for regulated medical-device teams.**

## The Problem: Complex Systems Managed as Disconnected Text

A modern medical device is a **System of Systems** — clinical workflows, mechanical assemblies, custom PCBs, embedded firmware, application software, UI screens, third-party SOUP, and cybersecurity boundaries built by parallel teams moving on different cadences.

Yet most organizations still manage compliance across disconnected Word docs, Visio diagrams, Excel ICDs, PLM BOMs, SBOMs, and requirements-only ALM tools:

- **Architecture blind spots:** Requirements-only ALM tools link flat text to flat text. They cannot tell you which subsystem owns a function, which port carries a safety-critical signal, or which ISO 14971 risk control broke when a software module changed.
- **Cross-tool fragmentation:** Hardware BOMs live in PLM, vulnerabilities in SBOM scanners, requirements in ALM, diagrams in Visio/Draw.io, and test logs on bench servers — none connected to a shared architectural truth.
- **Pre-submission audit fire drills:** Before every design freeze, 510(k), PMA, or EU MDR audit, senior engineers stop building product for weeks to stitch traceability matrices and DHF documents back together by hand.
- **Walled-garden legacy MBSE:** Traditional desktop MBSE tools lock architecture inside proprietary binary databases that cannot live in Git, cannot federate data from PLM/CI/test tools, and cannot be opened by clinical, quality, or regulatory reviewers without specialist training and seat licenses.

## A Better Way: Architecture-Centric, Git-Native MBSE

**Architecture first, in Git.** Clinical workflows, functions, subsystems, interfaces, software, and hardware live together in one open, diffable Git model (powered by SysML v2 under the hood).

**Assurance attached to real design elements.** Requirements, ISO 14971 hazards & controls, cybersecurity threats, and V&V tests bind directly to the components and functions that implement them — so change impact is computed from the architecture, not guessed.

**Federated across your existing tools — no rip-and-replace.** MEMO doesn't force every artifact into one monolithic database. Import and link data from PLM/ERP (Hardware BOM JSON, release records, external document URIs), CI & security tools (CycloneDX SBOM, OpenVEX, SPECTRA), ALM/spreadsheets (CSV), bench/HIL test runners (MCAP/Parquet/PlotJuggler telemetry), ROS 2/IDL definitions, and Jupyter notebooks — all unified around the architecture.

**Review in the browser & export DHF in one click.** Leadership, clinical, quality, and regulatory teams explore interactive diagrams, ISO 42010 books, and matrices in a browser — and export ISO 13485 / ISO 14971 Word (`.docx`) and PDF DHF documents directly from the live model.

![Architecture-centric medical device development V-model](images/architecture-centric-development.svg)

---

## Why Teams Choose MEMO Architect

| Medical-device challenge | Word, Excel & Visio | Legacy Binary MBSE Tools | MEMO Architect (Git-Native MBSE) |
| :--- | :--- | :--- | :--- |
| **Cross-functional design reviews** | Familiar, but diagrams and tables go stale immediately | High learning curve — requires specialist licenses to open the model | **Browser-based** — leadership, clinical, and RA/QA review live Books, matrices, and diagrams without learning modeling syntax |
| **DHF & regulatory submissions** | Weeks of manual copy-paste before every freeze or audit | Fragile custom report templates | **Live DHF generation** — export ISO 13485 / ISO 14971 Word (`.docx`), PDF, HTML, and Markdown straight from the model |
| **Traceability & change impact** | Brittle Excel VLOOKUPs that break silently | Locked inside a monolithic database | **Continuous closure checks** — automatically flags untested requirements, unmitigated hazards, and broken interfaces on every Git branch |
| **Team collaboration & CI** | Merge conflicts and emailed file copies | Vendor server and file locking | **Git-native** — branch, pull request, diff, and enforce regulatory gates in CI |
| **Federation across tools** | Manual exports & copy-paste | Walled garden requiring expensive connectors | **Federated by design** — ingests & links PLM BOMs, CycloneDX SBOMs, CSV/ALM, external doc URIs, bench telemetry, ROS/IDL, and MCP |
| **Long-term ownership** | Unstructured documents | Vendor lock-in & seat fees | **Open-source (MIT)** built on open text standards |

---

## Capabilities by Function & Team

Every capability below maps directly to a dedicated visual tool in MEMO Architect—organized around how real medical-device teams work.

<div class="memo-card-grid" markdown>

<div class="memo-card memo-card-green" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#5F8A00"><svg viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg></span><h3>Leadership &amp; Design Reviews</h3></div>
**Why use it:** Get an instant, honest view of program readiness without waiting for someone to assemble a slide deck.

- **Project Health Dashboard:** See completeness scores, open regulatory rule findings, and system structure at a glance.
- **Interactive Architecture Books:** Read curated, chapter-by-chapter engineering narratives (ISO 42010) with live diagrams and tables—or export a read-only viewer for external reviewers.
- **Release Baselines & Glossary:** Pin exact release snapshots and share one searchable acronym/term glossary across every discipline.

[Explore &amp; Books Guide →](workbench/explore.md)
</div>

<div class="memo-card memo-card-blue" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#1565C0"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></span><h3>Clinical &amp; Human Factors</h3></div>
**Why use it:** Connect clinical reality directly to engineering requirements and usability risk controls.

- **System Context & Clinical Procedures:** Map patients, clinicians, hospital IT, and step-by-step clinical workflows (such as pre-op, infusion, or alarm response).
- **UI Screens & Region Inspection:** Upload real device screenshots, map interactive screen regions, and link screens to use-related risks and requirements.
- **IEC 62366 Usability Risk:** Track use errors, hazardous situations, and user-interface mitigations alongside ISO 14971 safety risks.

[Context &amp; Clinical →](workbench/behavioral/context-clinical.md) · [UI Screens →](workbench/software/ui-screens.md)
</div>

<div class="memo-card memo-card-teal" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#0F766E"><svg viewBox="0 0 24 24"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg></span><h3>Systems Engineering</h3></div>
**Why use it:** Understand how a complex System of Systems decomposes and connects—without redrawing diagrams by hand.

- **Nested System Explorer & Focus Mode:** Drill infinitely from top-level System of Systems into subsystems, boards, and modules; click into any box full-screen during live reviews.
- **System-Scoped Interfaces (ICDs):** Generate Interface Control Documents grouped by System of Systems or constituent system, showing exact ports, signals, and data flows.
- **Coupling Analysis (DSM) & Product Families:** Spot circular dependencies early with Design Structure Matrices and manage product variants without duplicating files.

[Nested System Explorer →](workbench/explore/nested-system-explorer.md) · [Interfaces (ICDs) →](workbench/structural/interfaces.md)
</div>

<div class="memo-card memo-card-purple" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#6D28D9"><svg viewBox="0 0 24 24"><path d="M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg></span><h3>Software &amp; Cybersecurity</h3></div>
**Why use it:** Keep IEC 62304 software architecture, SOUP lists, and FDA cybersecurity evidence synchronized with code releases.

- **System-Scoped Software Architecture:** Inspect software units, services, safety classes (A/B/C), and deployment onto compute nodes per system.
- **IEC 62304 SOUP Register:** Track third-party libraries, pinned versions, anomalies, and API call boundaries across all systems.
- **Cybersecurity & SBOM Import:** Import CycloneDX SBOM JSON directly, model trust boundaries and threats (IEC 81001-5-1), and export OpenVEX / SPECTRA artifacts.

[Software →](workbench/software/architecture.md) · [SOUP →](workbench/software/soup.md) · [Cyber &amp; SBOM →](workbench/software/cyber-sbom.md)
</div>

<div class="memo-card memo-card-orange" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#C2410C"><svg viewBox="0 0 24 24"><path d="M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg></span><h3>Hardware &amp; Electrical</h3></div>
**Why use it:** Link physical assemblies, PCBs, sensors, and BOM parts directly to logical functions, requirements, and risk controls.

- **Hardware Architecture per System:** View enclosures, PCBs, actuators, sensors, and compute nodes scoped cleanly to each constituent system.
- **Hardware BOM JSON Importer:** Import structured component BOMs (part numbers, manufacturers, quantities, lifecycle status) directly into the model—no manual re-entry.
- **Deployment & Realization:** See exactly which software modules run on which processors and boards.

[Hardware &amp; BOM →](workbench/hardware.md) · [BOM Import Format →](cli/import/bom.md)
</div>

<div class="memo-card memo-card-rose" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#B91C1C"><svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></svg></span><h3>Risk, Quality &amp; Regulatory (RA/QA)</h3></div>
**Why use it:** Turn pre-submission DHF assembly from a multi-week fire drill into a repeatable, automated export.

- **Requirements & ISO 14971 Risk Analysis:** Manage User Needs, System/SW/HW Requirements, Hazard Analyses, and dFMEA with 1-click gap filters (`No test`, `Not allocated`).
- **Live Traceability & Suspect Links:** Generate end-to-end matrices automatically and see which downstream items need re-review when an upstream requirement changes.
- **Per-System DHF Workbench:** Assemble ISO 13485 / ISO 14971 DHF packets from built-in templates and export to **Word (`.docx`)**, **PDF**, **HTML**, or **Markdown**.

[Requirements →](workbench/assurance/requirements.md) · [Risk Analysis →](workbench/assurance/risk.md) · [DHF Workbench →](workbench/artifacts/dhf.md)
</div>

<div class="memo-card memo-card-purple" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#9333EA"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg></span><h3>Verification, Validation &amp; Analysis</h3></div>
**Why use it:** Prove every requirement and risk control is verified—and link quantitative engineering studies to live parameters.

- **V&V Coverage & Test Runs:** Link verification cases to functions and requirements, track execution runs, and highlight untested requirements immediately.
- **Automated Regulatory Rule Engine:** Run ISO 14971, IEC 62304, IEC 62366, and FDA cybersecurity closure checks locally or in CI (`memo validate .`).
- **JupyterLab Engineering Notebooks:** Launch Python notebooks directly against your model for reliability, power, thermal, or statistical calculations.

[V&amp;V &amp; Human Factors →](workbench/assurance/verification-hf.md) · [Rules &amp; Statistics →](workbench/review/rules-statistics.md)
</div>

<div class="memo-card memo-card-teal" markdown>
<div class="memo-card-head" markdown><span class="memo-tile-icon" style="background:#334155"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg></span><h3>Migration, CI &amp; AI Assistance</h3></div>
**Why use it:** Adopt MEMO incrementally from your existing spreadsheets and integrate it into modern developer workflows.

- **Bulk Data Importers:** Bring in existing CSV spreadsheets (requirements, components, hazards), CycloneDX SBOM JSON, Hardware BOM JSON, and SPECTRA/XMI files with dry-run previews.
- **Git Branch Change Impact:** Run `memo-architect check-change --base main` in pull requests to report broken interfaces and affected requirements automatically.
- **AI &amp; MCP Server:** Connect AI coding tools directly to your compiled architecture via Model Context Protocol (`memo-architect mcp`) so assistants query real interfaces, glossaries, and test coverage.

[Importing Data →](cli/import/index.md) · [Variability, Impact &amp; AI/MCP →](workbench/tools/variability-ai-mcp.md)
</div>

</div>

---

## How Teams Adopt MEMO Architect Without Disruption

1. **Start with a read-only review:** Clone the worked [GPCA Infusion Pump](getting-started/quickstart.md) model and click through the Home dashboard, Nested System Explorer, Traceability, and DHF Workbench in 5 minutes—no SysML editing required.
2. **Import what you already have:** Use the [CSV, SBOM, and Hardware BOM importers](cli/import/index.md) to seed your first project from existing spreadsheets.
3. **Let specialists author, while everyone reviews:** Systems and software engineers maintain the clean text files in Git (or through the Architect UI), while clinical, RA/QA, and leadership review live Books, matrices, and exported Word/PDF DHF documents.

---

**In short: it's a compiler for your assurance stack.**
