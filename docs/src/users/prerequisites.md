# Prerequisites

## Use MEMO Architect

| Required | Purpose |
| --- | --- |
| Node.js 26 or later | Run Architect and its MEMO Tools dependency |
| npm, pnpm, or Yarn | Install `@memoarchitect/architect` |
| A current web browser | Use the workbench |

`@memoarchitect/architect` installs compatible versions of MEMO Tools and the
MEMO Ontology. Separate Tools and Ontology checkouts are not required.

Keep Node.js on the latest security release of its line. `memo` and
`memo-architect` print a warning, and still run, when Node is older than the
patched release of the newest Node.js security announcement they know of; the
warning names the version to install and the announcement. After updating
Node, restart any running `memo-architect dev`, because it keeps serving with
the Node it started on. A corporate notice asking you to patch Node is about
the runtime, not a MEMO error.

Architect compiles SysML v2 projects through MEMO Tools using one of three
compiler providers (`syside`, `opensysml`, or `sysml-toolkit`), and supports
`sysand` for SysAnd package exchange. OpenSysML is bundled automatically via
`@memoarchitect/tools`; SysIDE Pro and `sysml-toolkit` (`@sysml/wasm`) are
installed separately when selected. See the
[compiler guide](https://memoarchitect.com/memo/how-to/install/compilers/)
for platform-specific setup on macOS, Linux, and Windows:

- [SysIDE Pro](https://memoarchitect.com/memo/how-to/install/compilers/#install-syside-pro)
- [OpenSysML](https://memoarchitect.com/memo/how-to/install/compilers/#install-opensysml)
- [SysML Toolkit](https://memoarchitect.com/memo/how-to/install/compilers/#install-sysml-toolkit)

## Build or contribute to MEMO Architect

| Required | Purpose |
| --- | --- |
| Git | Clone the repository |
| Node.js 26 or later | Build and test Architect |
| pnpm 9.15 | Install the locked development dependencies |
| Python 3.12 and PDM | Build the documentation site |

Continue to [Installation](installation.md).
