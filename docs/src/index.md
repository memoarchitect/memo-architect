# MEMO Architect

**MEMO Architect** is the interactive workbench, diagram studio, and Design History File (DHF) engine for medical-device systems engineering in **SysML v2**.

Your SysML v2 files remain the single source of truth. Architect compiles the model, validates regulatory closure rules, renders interactive views and books, and exports audit-ready documentation—without creating a separate database.

![MEMO Architect Home Dashboard](images/screenshots/home-dashboard.png)

## The MEMO 1.0 Stack

| Package | Role |
|---|---|
| **`@memoarchitect/ontology`** | The medical-device SysML v2 ontology (operational, requirements, functional, logical, software, hardware, risk, cybersecurity, usability, V&V, and variability). |
| **`@memoarchitect/tools`** | The `memo` CLI compiler pipeline, closure validator, and query engine used locally and in CI. |
| **`@memoarchitect/architect`** | The `memo-architect` CLI, interactive web workbench, dedicated read-only Viewer, DHF generator, and MCP server. |

!!! note "Version"
    This documentation tracks MEMO Architect (currently 0.30.4), preparing for the **1.0** release. See [Release Notes](release-notes.md) for what is new.

## Quickstart (5 Minutes)

With **Node.js 26+** and a SysML v2 compiler (`sysml-toolkit` or `syside`):

```bash
npm install -g @memoarchitect/architect
git clone https://github.com/memoarchitect/memo-gpca-example.git
cd memo-gpca-example
memo-architect dev
```

Open `http://localhost:3000` in your browser, then follow the [5-Minute Quickstart](getting-started/quickstart.md).

## Where to Go Next

| Goal | Guide |
|---|---|
| Install Node, a SysML v2 compiler, and Architect | [Prerequisites & Compilers](getting-started/prerequisites.md) · [Installation](getting-started/installation.md) |
| Understand the 1.0 SoS + per-system project layout | [Project Structure](getting-started/project-structure.md) |
| Explore the workbench pages and views | [Workbench Overview](workbench/overview.md) |
| Learn every SysML v2 modeling layer and diagram kind | [Modeling Reference](modeling/index.md) |
| Run CLI commands, importers, exports, and CI gates | [CLI Reference](cli/commands.md) · [Scripts & Build Gates](developers/scripts.md) |

## MEMO Ecosystem

- [MEMO Product Website](https://memoarchitect.com/)
- [MEMO Ontology Documentation](https://memoarchitect.com/memo/)
- [MEMO Tools Documentation](https://memoarchitect.com/memo-tools/)
- [GitHub Repository](https://github.com/memoarchitect/memo-architect)
