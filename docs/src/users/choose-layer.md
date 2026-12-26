# Choose the right MEMO product

MEMO is available as three complementary products. Choose the highest layer
that fits the work you need to do; each higher layer consumes the one below it.

| You need… | Use… | What you get |
|---|---|---|
| A portable SysML v2 vocabulary and methodology | **MEMO Ontology** | Elements, relationships, rules, viewpoints, templates |
| Compilation, validation and automation in CI | **MEMO Tools** | `memo compile` and `memo validate`, and the semantic model |
| Exploration, authoring, import and export, packaging, and documents | **MEMO Architect** | The workbench and the other `memo` commands, with Tools and Ontology |

## Common choices

- A team already using a conformant SysML v2 editor can adopt only the ontology.
- A CI pipeline that checks a model can use Tools alone.
- A pipeline that generates documents needs Tools and Architect.
- A cross-functional design review benefits from Architect's diagrams, tables,
  gap views, and document workbench.

The three products publish independently. When combining them, keep their
documented dependency versions together rather than assuming every same-number
release is interchangeable.

## Continue

If you chose Architect, [install it](installation.md) and open the
[included GPCA example](first-session.md). If you chose a lower layer, use the
documentation site in the corresponding repository.
