---
hide:
  - navigation
---

<div class="memo-hero" markdown>

<p class="memo-kicker">MEMO Architect · Version 1.0.0</p>

# MEMO Architect

The visual workbench, diagram studio, and Design History File (DHF) engine for medical-device systems engineering in **SysML v2**.

**Version: 1.0.0** (currently 1.0.0) · [Features & Capabilities](features-capabilities.md) · [Get Started](getting-started/installation.md) · [5-Minute Quickstart](getting-started/quickstart.md) · [Apps & Tools](workbench/overview.md) · [Release Notes](release-notes.md)

</div>

Your SysML v2 files remain the single source of truth. Architect compiles your model, runs regulatory closure rules, renders interactive diagrams and ISO 42010 books, and exports audit-ready DHF documentation—without creating a separate database.

![How MEMO Architect works](images/architect-pipeline.svg)

![MEMO Architect Home Dashboard](images/screenshots/home-dashboard.png)

## Start With What You Need

!!! tip "New to SysML or evaluating MEMO Architect?"
    Start with **[Features & Capabilities](features-capabilities.md)** — written in plain engineering language and organized by team (Leadership, Clinical, Systems, Software, Hardware, RA/QA, and V&V).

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
