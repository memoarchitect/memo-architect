# Installation

[Check the prerequisites](prerequisites.md) before installing Architect.

## Development checkout

Clone Architect directly; versioned Tools and Ontology packages are installed
from npm:

```bash
git clone https://github.com/memoarchitect/memo-architect.git
cd memo-architect
corepack enable
pnpm install
pnpm run build
```

The build compiles Architect against the exact `@memoarchitect/tools` and
`@memoarchitect/ontology` versions in `package.json`.

Architect has its own patch releases. Use the Tools and Ontology versions pinned
in `package.json`. Check those dependencies before upgrading a project.

## Verify the checkout

```bash
pnpm run test
pnpm run type-check
pnpm memo --version
pnpm memo --help
```

To run a bundled example from the checkout, use the `architect` script. A checkout does
not put `memo` on your `PATH`, so calling it directly would run a globally
installed copy instead of the one you just built:

```bash
pnpm architect --example gpca
pnpm architect --example standard-sysml-diagrams
```

For GPCA, clone [the pump repository](https://github.com/memoarchitect/memo-gpca-example) beside your working directory or set `MEMO_EXAMPLES_ROOT` to its parent. Architect opens writable checkouts in place. It copies installed examples to a temporary directory. Pass `--read-only` to request a disposable copy of a local example.

## Work in any folder

The installed commands are independent of a source checkout. Install from npm:

```bash
npm install -g @memoarchitect/tools @memoarchitect/architect
```

`memo init` creates a project `package.json` and installs
`@memoarchitect/ontology` in that project's `node_modules`. It also creates
`syside.toml`, which indexes the project source and the installed ontology
source. Then initialize a product model in its own directory:

```bash
mkdir my-device
cd my-device
memo init .
memo validate .
memo dev
```

Open `http://localhost:3000` if the browser does not open automatically, then
follow [First Workbench Session](first-session.md) or
[Start a New Project](new-project.md).

## Choose a SysML v2 compiler

Switch your default compiler at any time with `memo config set`:

```bash
memo config set compiler sysml-toolkit   # sysml-toolkit Rust/WASM (optional @sysml/wasm)
memo config set compiler syside          # SysIDE Pro (licensed)
```

For Windows, macOS, and Linux installation steps, see the
[compiler guide](https://memoarchitect.com/memo/how-to/install/compilers/).
