# SysIDE Configuration

The `memo-meta` integration workspace includes a root-level `syside.toml` so
the SysIDE VS Code extension and command-line checker load the ontology
as one model.

## Open the repository

1. Clone `memo-meta` and initialize its sibling submodules.
2. Open the meta repository root in VS Code, rather than an individual product
   checkout.
3. Install and enable the SysIDE extension.

```bash
git clone --recurse-submodules <memo-meta repository URL>
cd memo-meta
code .
```

SysIDE discovers `syside.toml` at the Git root and indexes
`memo/src`, the canonical ontology with its `memo_namespaces.sysml` facade.

## Configuration

```toml
include = [
    "memo/src",
]

exclude = [
    "node_modules",
    "dist",
    ".sysand",
]
```

Do not add the generated package directories as separate SysIDE roots. The
single `src` root prevents duplicate package declarations while preserving
qualified-name resolution across the ontology files.

## Command-line verification

After configuring the SysIDE license in your environment, build the ontology
archives. The build ends with a compiler check of the ontology, the extensions
and the examples, by the compiler you select:

```bash
cd memo
MEMO_TOOLCHAIN_COMPILER=syside pnpm run build
```

The build must complete without errors. If VS Code still shows
old errors after the command-line checks pass, run **Developer: Reload Window**
so SysIDE rebuilds its workspace index from the updated submodule checkout.

## Updating submodules

The meta repository records the products as siblings. MEMO Tools is in `memo`,
under `packages/tools`:

```text
memo-meta -> { memo, memo-architect, website }
```

After pulling a parent repository, update the physical nested checkouts—not
only the Git index entries:

```bash
git submodule update --init --recursive
```

Keep the `memo` and `memo-architect` checkouts on the same `MAJOR.MINOR` compatibility line; patch
versions may differ.
