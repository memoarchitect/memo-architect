# Project Structure

MEMO 1.0 organizes a project around **System of Systems (SoS)** and **per-system functional teams**, keeping pure SysML v2 source cleanly separated from non-SysML assets.

## Standard Directory Layout

```text
my-device/
├── CODEOWNERS                      # Maps functional teams to SoS and system folders
├── package.json                    # The MEMO packages it uses, at exact versions
├── memo.package.yaml               # Project manifest & enabled extensions
├── memo.lock.yaml                  # Locked ontology & extension versions
├── syside.toml                     # SysIDE workspace index
├── assets/                         # Non-SysML files only (images, .drawio, .xlsx, PDFs)
│   └── captures/                   # UI screen captures referenced by ScreenCapture elements
└── model/                          # Pure SysML v2 source & Architect viewpoint artifacts
    ├── methodology/
    │   └── project.sysml           # Project entrypoint & package imports
    ├── sos/                        # System-of-Systems level (spans constituent systems)
    │   ├── clinical/               # Clinical workflows, scenarios, anatomy & intended use
    │   ├── arch/                   # SoS context, operational, functional & logical structure
    │   ├── assurance/              # SoS risk, cybersecurity, human factors & traceability
    │   ├── dhf/                    # SoS-level DHF documents & manifests
    │   └── viewpoints/             # SoS viewpoint books (.md) & declared views (.sysml)
    └── systems/
        └── <system-name>/          # One folder per constituent System
            ├── arch/
            │   ├── logical/        # Logical subsystems, components & interfaces
            │   └── implementation/ # Software, hardware, UI screens & realization
            ├── assurance/          # System requirements, risk, cyber, V&V & test scenarios
            ├── dhf/                # System-specific DHF documents & release records
            └── viewpoints/         # System viewpoint books & views
```

## Key Conventions

1. **Keep `model/` pure:** Only `.sysml`, viewpoint books (`.md`), and Architect-managed metadata belong in `model/`. Store `.drawio` diagrams, spreadsheets, PDFs, and raw images in `assets/`.
2. **Functional-team ownership:** Splitting `arch/`, `assurance/`, `dhf/`, and `viewpoints/` under each `model/systems/<system>/` allows systems, software, hardware, risk, cybersecurity, clinical, and V&V teams to work independently with minimal merge conflicts and clear `CODEOWNERS` review routing.
3. **Automatic viewpoint book discovery:** Architect discovers viewpoint books in both `model/**/viewpoints/**/*.md` and legacy `dashboards/` folders, attributing each book to its owning SoS or System.
4. **System-scoped DHF:** Each regulated system carries its own DHF documents, releases, and export manifests under `dhf/`.

---

**Next:** [Workbench Overview →](../workbench/overview.md)
