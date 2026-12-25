# Workbench Overview & Navigation

MEMO Architect organizes every engineering concern into dedicated pages accessible from the top-right **App Switcher** and the global **Search (`⌘K` / `Ctrl+K`)**.

![MEMO Architect Home Dashboard](../images/screenshots/home-dashboard.png)

## Top Bar Controls

| Control | Purpose |
|---|---|
| **Project & Workspace** | Shows the active model and System of Systems / System workspace context. |
| **Search (`⌘K`)** | Instant search across all elements, IDs, requirements, views, and pages. |
| **Health & Validation Badge** | Live completeness percentage and validation issue count; clicks through to **Rules & Validation**. |
| **Compiler & Git Ref** | Shows the active SysML v2 compiler (`sysml-toolkit` / `syside`), current branch/commit, and dirty indicator. |
| **App Switcher** | Jumps between **Home**, **Nested System Explorer**, **Model Explorer**, **Logical / Software / Hardware**, **Interfaces**, **SOUP**, **BOM / SBOM**, **UI Screens**, **Books**, **Glossary**, **DHF Workbench**, **Rules**, and **AI / Analysis**. |

## Core Review Path

Every page reads from the same compiled SysML v2 graph:

1. **Context & Operational** — Intended use, clinical workflows, operational capabilities, and product features (`#RealizesCapability`, `#RealizesFeature`).
2. **Systems & Architecture** — [Systems & Nested Explorer](systems-explorer.md) for SoS, Logical, Software, and Hardware decomposition.
3. **Interfaces, BOM & SOUP** — [Interfaces, BOM & SOUP](interfaces-bom-soup.md) for boundary contracts, hardware/software bills of materials, and IEC 62304 SOUP tracking.
4. **UI & Usability** — [UI Screens & Usability](ui-screens.md) for screen layouts, regions, and control-to-requirement traceability.
5. **Assurance & Traceability** — [Validation, Rules & Traceability](validation-traceability.md) for closure rules, matrices, DSM, and impact analysis.
6. **DHF & Releases** — [DHF Workbench & Releases](dhf-releases.md) for per-system regulated documents, approvals, and exports.

## Fast Warm Restarts

On startup, `memo-architect dev` caches the compiled model assessment under `.memo/dev-assessment-cache.json.gz` keyed to a fingerprint of your `.sysml` files, ontology, and settings. Subsequent launches resume in seconds and only recompile files that change.
