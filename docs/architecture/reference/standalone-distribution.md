# Standalone Distribution

Two repositories publish independently distributable npm packages. Users install packages from a registry or tarballs; they do not clone
the source repositories.

## Packing

```bash
node scripts/pack-standalone.mjs     # builds everything, emits dist-standalone/
```

| Tarball | Package | Source repo |
| --- | --- | --- |
| `memoarchitect-ontology-*.tgz` | `@memoarchitect/ontology` — the ontology | memo |
| `memoarchitect-methodology-default-*.tgz` | `@memoarchitect/methodology-default` — the default methodology | memo |
| `memoarchitect-extension-*.tgz` | `@memoarchitect/extension-anatomy` and its organ systems, `-clinical` and `-risk-analysis` | memo |
| `memoarchitect-tools-*.tgz` | `@memoarchitect/tools` — engine, headless operations, and `memo` CLI | memo |
| `memoarchitect-architect-*.tgz` | `@memoarchitect/architect` — visual workbench and viewer CLI | memo-architect |

`pnpm pack` rewrites workspace dependency ranges to concrete versions. The
packing script also installs all the tarballs into a fresh temporary npm
project, initializes and validates a model, creates a KPAR, builds an Architect
viewer, and checks both command entry points.

## Installing and using

```bash
npm install ./memoarchitect-*.tgz

mkdir my-device && cd my-device
memo init .
memo validate .
memo dev   # http://127.0.0.1:3000
```

The user's folder holds only their model and normal npm metadata. Tools finds
the installed `@memoarchitect/*` packages it depends on. Architect supplies its own client
assets to the reusable Tools server operation. Tools never resolves or imports
Architect and exposes no commands that require it.

## Renderer flag in standalone use

The diagram renderer feature flag works identically in packed builds:
`?renderer=maxgraph`, the on-canvas switcher, or baking a default with
`VITE_MEMO_DIAGRAM_RENDERER` when building `@memoarchitect/architect`. See
[diagram-renderers.md](diagram-renderers.md).
