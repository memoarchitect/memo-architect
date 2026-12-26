---
hide:
  - navigation
---

<div class="memo-hero" markdown>

<p class="memo-kicker">MEMO Architect · Version 1.0.0</p>

# MEMO Architect

**Architecture-centric, System-as-Code MBSE for regulated medical devices.**

Anchor every requirement, ISO 14971 risk control, interface, test, and Design History File (DHF) document directly to your real system architecture — versioned as code in Git, reviewed visually in the browser.

**Version: 1.0.0** (currently 1.0.0) · [Features & Capabilities](features-capabilities.md) · [Get Started](getting-started/installation.md) · [5-Minute Quickstart](getting-started/quickstart.md) · [Apps & Tools](workbench/overview.md) · [Release Notes](release-notes.md)

</div>

**The problem:** Modern medical devices are complex Systems of Systems, yet engineering evidence is still scattered across Word docs, Visio diagrams, Excel ICDs, PLM BOMs, SBOMs, and requirements-only ALM tools that link flat text to flat text—blind to the actual architecture. Every design change creates silent drift across ISO 14971 risk controls, IEC 62304 software items, and verification tests, turning every 510(k)/PMA/EU MDR submission into a weeks-long manual reconciliation fire drill.

**The MEMO shift:** Put your real system architecture (clinical workflows, functions, subsystems, software, hardware, and interfaces) at the center in one Git-versioned model (powered by open SysML v2 under the hood), and **federate data from the tools you already use** — PLM hardware BOMs, CycloneDX SBOMs, CSV/ALM requirements, external DHF document URIs, bench/HIL telemetry, ROS 2/IDL interfaces, and Jupyter notebooks. MEMO Architect computes change impact from the architecture, runs ISO/IEC/FDA closure checks, and generates live browser views and audit-ready Word/PDF DHF documents — with zero modeling syntax required for reviewers. **It's a compiler for your assurance stack.**

![How MEMO Architect works](images/architect-pipeline.svg)

![MEMO Architect Home Dashboard](images/screenshots/home-dashboard.png)

## Start With What You Need

!!! tip "Evaluating MBSE for your medical-device team?"
    Start with **[Features & Capabilities](features-capabilities.md)** — see how MEMO Architect solves DHF drift, traceability gaps, and cross-functional review bottlenecks across Clinical, Systems, Software, Hardware, RA/QA, and V&V.

<div class="memo-card-grid" markdown>

<div class="memo-card memo-card-teal" markdown>

### [1. Install & Initialize](getting-started/installation.md)

Install `@memoarchitect/architect` (which includes `@memoarchitect/tools`), pick a compiler, and scaffold a 1.0 SoS + per-system project.

</div>

<div class="memo-card memo-card-blue" markdown>

### [2. 5-Minute Quickstart](getting-started/quickstart.md)

Clone the public GPCA Infusion Pump model, launch `memo-architect dev`, and tour the core review path.

</div>

<div class="memo-card memo-card-purple" markdown>

### [3. Apps & Tools Guide](workbench/overview.md)

Organized 1-to-1 with the **MEMO Apps & Tools** launcher: Explore, Behavioral, Structural, Software, Hardware, Assurance, Review, and Artifacts.

</div>

<div class="memo-card memo-card-orange" markdown>

### [4. Import Existing Data](cli/import/index.md)

Bring in CSV spreadsheets (requirements, components, cyber), CycloneDX SBOM JSON, Hardware BOM JSON, SPECTRA, and XMI models.

</div>

<div class="memo-card memo-card-green" markdown>

### [5. Modeling Reference](modeling/index.md)

SysML v2 layers, middleware (ROS 2, Messaging), clinical & anatomy extensions, and diagram notations.

</div>

<div class="memo-card memo-card-rose" markdown>

### [6. CLI & Scripts](cli/commands.md)

Every `memo-architect` and `memo` CLI command, CI change-impact gate, and repository build script.

</div>

</div>

## Five-Minute Launch

```bash
npm install -g @memoarchitect/architect
git clone https://github.com/memoarchitect/memo-gpca-example.git
cd memo-gpca-example
memo-architect dev
```

Open `http://localhost:3000` in your browser, then continue to the [5-Minute Quickstart](getting-started/quickstart.md).

## The MEMO 1.0 Ecosystem & Community

- [Product Website](https://memoarchitect.com/) · [Engineering Blog](https://memoarchitect.com/blog/) · [Community & Discussions](https://memoarchitect.com/community/) · [Announcements](https://github.com/memoarchitect/community/discussions/categories/announcements)
- [MEMO Ontology Documentation](https://memoarchitect.com/memo/) · [MEMO Ontology & Tools on GitHub](https://github.com/memoarchitect/memo) · [MEMO Architect on GitHub](https://github.com/memoarchitect/memo-architect)
