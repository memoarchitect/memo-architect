# Explore

The **Explore** group is how engineers, reviewers, and new team members navigate a MEMO model—from a high-level project overview down to curated viewpoint books, step-by-step methodology pathways, raw SysML element catalogs, and live nested architecture diagrams.

```mermaid
flowchart LR
    Home["Home<br/>Project overview & health"] --> Books["Books<br/>Curated ISO 42010 narratives"]
    Home --> Pathways["Guided Pathways<br/>Step-by-step method map"]
    Home --> Nested["Nested System Explorer<br/>Interactive drill-down IBDs"]
    Books --> Views["View Explorer<br/>All declared SysML views"]
    Nested --> Catalog["Model Explorer<br/>Every element by kind & layer"]
    Catalog --> Glossary["Glossary & Acronyms<br/>Domain vocabulary"]
```

---

## Home (`/`)

**What it is:** The project landing page and health summary.

**When to use it:** Start every review session here to see the model's top-level systems, clinical procedures, completeness score, validation warnings, and quick links into the rest of the workbench.

![MEMO Architect Home Dashboard](../images/screenshots/home-dashboard.png)

---

## Books (`/viewpoints`)

**What it is:** **Books** are curated, narrative engineering documents built directly from your SysML v2 model—aligned with **ISO/IEC/IEEE 42010** architecture descriptions.

Instead of forcing reviewers to hunt through raw diagrams, a Book organizes chapters in reading order, combining Markdown prose with live embedded diagrams, tables, traceability matrices, and `memo-query` blocks that always stay synchronized with the SysML source.

- **Per-system discovery:** Architect automatically discovers books in `model/sos/viewpoints/**/*.md`, `model/systems/<system>/viewpoints/**/*.md`, and legacy `dashboards/` folders, grouping them under their owning System of Systems or constituent System.
- **Shareable read-only export:** Run `memo-architect view` to publish all project books into a standalone static reader for design reviews and regulatory audits.

![Viewpoint Book Reader](../images/screenshots/book-reader.png)

---

## Guided Pathways (`/method`)

**What it is:** An interactive **methodology map** that walks teams through the medical-device modeling lifecycle in order—from Context and Operational Use through Functional, Logical, Software/Hardware Implementation, Realization, Risk, Usability, Cybersecurity, and V&V.

**When to use it:** Ideal when onboarding a new team, starting a new device model, or checking which method steps still have open gaps for the active system.

---

## View Explorer (`/viewpoints`)

**What it is:** The tree browser of every declared SysML v2 `view` and `viewpoint` in the project (BDDs, IBDs, Use Cases, Action Flows, State Machines, Sequences, Grids).

**When to use it:** When you already know the specific diagram or viewpoint you want to open, inspect, or edit directly.

---

## Model Explorer (`/catalog`)

**What it is:** The complete element catalog of the compiled model, filterable by **layer** (Architecture, Assurance, Vocabulary, Selector), **ontology kind**, **technology**, and free-text search.

**When to use it:** When you want to audit every element of a given kind (e.g. all `Requirement`s, `Hazard`s, `LogicalComponent`s, or `AnatomyEntity` items) or jump directly to any element's profile and relationships.

---

## Nested System Explorer (`/nested-system-explorer`)

**What it is:** An interactive, infinite-depth **architecture drill-down studio**. It pairs a hierarchical part tree on the left, a live interconnection diagram (IBD) in the center, and a tabbed element inspector on the right.

**When to use it:** When reviewing or presenting how a System of Systems decomposes into constituent systems, subsystems, boards, and software modules—and how they connect across internal ports.

- **System & Layer Filters:** Pick the System of Systems or any constituent `System` from the tree dropdown, and filter by `All layers`, `Logical`, `Hardware`, or `Software`.
- **Focus Mode:** Click **Focus Mode** to hide the side panels and expand the diagram full-screen. Single-click any child box to drill directly into its internal architecture; press `Esc` to exit.

![Nested System Explorer](../images/screenshots/nested-system-explorer.png)

---

## Glossary & Acronyms (`/glossary`)

**What it is:** A dedicated, searchable reference of every domain term, acronym, and definition declared in your model (`GlossaryTerm` / vocabulary entries).

**When to use it:** During cross-functional reviews (clinical, regulatory, software, hardware) to ensure every team shares the exact same terminology.

![Glossary & Acronyms](../images/screenshots/glossary.png)
