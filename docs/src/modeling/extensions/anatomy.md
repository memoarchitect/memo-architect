# Anatomy Extension

In clinical and surgical models, a step's `targets` reference typed **anatomy parts**, not coded strings. The **Anatomy** extension has every class of the **Foundational Model of Anatomy (FMA)**, about 104,000, as a SysML v2 `part def`.

## Use it

Each organ system is a package. Install the ones the model uses, and import their classes where the model names them:

```bash
memo install @memoarchitect/extension-anatomy-digestive
```

```sysml
private import memo_extension_anatomy_digestive::*;

part targetSite : Stomach;
```

| Package | Holds |
| --- | --- |
| `extension-anatomy-cardiovascular` | Heart, arteries, veins, lymph nodes, spleen, thymus |
| `extension-anatomy-nervous` | Brain, spinal cord, nerves, eyeballs |
| `extension-anatomy-musculoskeletal` | Bones, joints, muscles, tendons, ligaments |
| `extension-anatomy-integumentary` | Skin, hair, nails, the fat layer under the skin |
| `extension-anatomy-endocrine` | Thyroid, parathyroid, adrenal and pituitary glands |
| `extension-anatomy-digestive` | Mouth, teeth, stomach, intestines, liver, pancreas |
| `extension-anatomy-respiratory` | Nasal cavity, larynx, trachea, bronchi, lungs |
| `extension-anatomy-urinary` | Kidneys, ureters, urinary bladder, urethra |
| `extension-anatomy-reproductive` | Uterus, ovaries, breasts, prostate, testes |
| `extension-anatomy-body-regions` | Head, neck, trunk, limbs, ears, body cavities |
| `extension-anatomy-general` | The types the others share: organ, tissue, cell |

A package brings in the packages it depends on. `@memoarchitect/extension-anatomy` brings in all of them; its import is `memo_extension_anatomy_fma::*`.

Only the classes a model reaches are loaded, so the size of the package does not slow the project down. Each class specializes `AnatomyEntity`, carries its FMA code, and keeps its place in the anatomical hierarchy. In Architect, the element type picker shows the classes the model reaches as a hierarchy (anatomy, organ, part).

## Projects from before 1.2

Up to 1.1 a project generated its own anatomy into `memo_packages/`. `memo upgrade`, or `memo migrate` on its own, moves it to the package and deletes the generated folder. The command also removes an `AnatomySelector`, which has selected nothing since 1.2.

!!! note "Attribution"
    The anatomy vocabulary is derived from the Foundational Model of Anatomy (FMA) 5.1.0 by the Structural Informatics Group, University of Washington, under CC BY 4.0. The package carries the notice.

See the [Clinical extension](clinical.md) for using anatomy parts as targets of clinical procedures and steps.
