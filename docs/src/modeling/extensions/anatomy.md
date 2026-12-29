# Anatomy Extension

In clinical and surgical models, a step's `targets` reference typed **anatomy parts**, not coded strings. The **Anatomy** extension has every class of the **Foundational Model of Anatomy (FMA)**, about 104,000, as a SysML v2 `part def`.

## Use it

Install the package, and import its classes where the model names them:

```bash
memo install @memoarchitect/extension-anatomy
```

```sysml
private import memo_extension_anatomy_fma::*;

part targetSite : Stomach;
```

Only the classes a model reaches are loaded, so the size of the package does not slow the project down. Each class specializes `AnatomyEntity`, carries its FMA code, and keeps its place in the anatomical hierarchy. In Architect, the element type picker shows the classes the model reaches as a hierarchy (anatomy, organ, part).

## Projects from before 1.2

Up to 1.1 a project generated its own anatomy into `memo_packages/`. `memo upgrade`, or `memo migrate-packages` on its own, moves it to the package and deletes the generated folder. `AnatomySelector` still resolves, but selects nothing.

!!! note "Attribution"
    The anatomy vocabulary is derived from the Foundational Model of Anatomy (FMA) 5.1.0 by the Structural Informatics Group, University of Washington, under CC BY 4.0. The package carries the notice.

See the [Clinical extension](clinical.md) for using anatomy parts as targets of clinical procedures and steps.
