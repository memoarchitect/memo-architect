# 5-Minute Quickstart

This walkthrough opens the public **GPCA Infusion Pump** model and guides you through the core review path in five minutes.

## 1. Launch the Workbench

```bash
git clone https://github.com/memoarchitect/memo-gpca-example.git
cd memo-gpca-example
memo-architect dev
```

Architect compiles the model (and caches the warm assessment under `.memo/` so subsequent restarts take only a few seconds) and opens `http://localhost:3000`.

![Home Dashboard](../images/screenshots/home-dashboard.png)

## 2. Inspect Systems & Drill Down

Open **Nested System Explorer** from the top-right app menu to explore the system hierarchy interactively. Click **Focus Mode** to expand the diagram full-screen and click any subsystem box to drill down.

![Nested System Explorer](../images/screenshots/nested-system-explorer.png)

## 3. Switch Between Logical, Software & Hardware

Use the **Logical**, **Software**, and **Hardware** pages to inspect each discipline scoped by **System of Systems** or constituent **System** using the top system picker.

![Logical Architecture](../images/screenshots/logical-architecture.png)

## 4. Check Interfaces, SOUP & BOM

- **Interfaces** lists boundary interfaces and interface control documents grouped by SoS and System; click **New interface** to query or generate a new ICD.
- **SOUP** tracks third-party software items, shipped versions, anomalies, and IEC 62304 verification across every system.
- **BOM / SBOM** rolls up hardware and software bills of materials, with one-click JSON importers (CycloneDX SBOM & Hardware BOM JSON).

## 5. Review Validation & DHF Readiness

Open **Rules & Validation** to check closure errors, and **DHF Workbench** to preview and export Word/PDF/HTML/Markdown design history documents directly from the live model.

![DHF Workbench](../images/screenshots/dhf-workbench.png)

---

**Next:** [Project Structure →](project-structure.md)
