# Anatomy Extension

In clinical and surgical models, a step's `targets` reference typed **anatomy parts**, not coded strings. The **Anatomy** extension (`memo_extension_anatomy`) provides the abstract `AnatomyEntity` base and `AnatomySelector` mechanism so your project can generate a tailored SysML v2 package from the **Foundational Model of Anatomy (FMA)**.

```sysml
public import memo_extension_anatomy::*;
```

## Declare Selectors & Generate

An `AnatomySelector` names FMA seed classes and a traversal depth. The extension also ships presets such as `upperGastrointestinal` (esophagus, stomach, duodenum, jejunum):

```sysml
part upperGi :> upperGastrointestinal;   // a shipped preset
part liver : AnatomySelector {
    attribute :>> fmaSeeds = ("fma7197");
    attribute :>> partDepth = 2;
}
```

Generate the project's anatomy library from the union of its selectors:

```bash
memo-architect anatomy generate
```

Each generated `part def` specializes `AnatomyEntity`, carries its FMA code, and preserves its place in the anatomical hierarchy. In Architect, the element type picker presents generated anatomy as a hierarchy (anatomy → organ → part).

## Kinds

| Kind | Use it for |
|---|---|
| `AnatomyEntity` | Abstract root of all generated anatomy parts. |
| `AnatomySelector` | Declares which FMA seed classes to generate, and how deep. |

!!! note "Attribution"
    The anatomy vocabulary is derived from the Foundational Model of Anatomy (FMA) 5.1.0 by the Structural Informatics Group, University of Washington, under CC BY 4.0. Generated packages carry the same attribution.

See the [Clinical extension](clinical.md) for using generated anatomy parts as targets of clinical procedures and steps.
