# Explore

The **Explore** group is your starting point for navigating a MEMO model from high-level dashboards down to individual SysML v2 elements and diagrams.

![Home Dashboard](../images/screenshots/home-dashboard.png)

## Apps in Explore

| App | Route | What it does |
|---|---|---|
| **Home** | `/` | Project overview dashboard with completeness, validation status, recent activity, and quick links. |
| **Books** | `/viewpoints` | ISO/IEC/IEEE 42010 viewpoint books discovered from `model/**/viewpoints/**/*.md` and `dashboards/`, grouped per SoS and System. |
| **Guided Pathways** | `/method` | Step-by-step methodology map guiding teams through operational, functional, logical, implementation, and assurance layers. |
| **View Explorer** | `/viewpoints` | Tree browser of every declared SysML v2 `view` and `viewpoint` in the project. |
| **Model Explorer** | `/catalog` | Browse every element in the model by layer, kind, technology, or vocabulary with live filtering. |
| **Nested System Explorer** | `/nested-system-explorer` | Interactive hierarchical drill-down from System of Systems into subsystems, boards, and software modules with live connections and **Focus Mode**. |
| **Glossary & Acronyms** | `/glossary` | Dedicated searchable reference of all domain terms, acronyms, and definitions declared in the model. |

## Nested System Explorer & Focus Mode

![Nested System Explorer](../images/screenshots/nested-system-explorer.png)

- Use the **System** tree dropdown to switch between the System of Systems and any constituent `System`.
- Filter by `All layers`, `Logical`, `Hardware`, or `Software`.
- Click **Focus Mode** to expand the diagram full-screen and single-click any child box to drill down; press `Esc` to exit.

## Glossary & Acronyms

![Glossary & Acronyms](../images/screenshots/glossary.png)
