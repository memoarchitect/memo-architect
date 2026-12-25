# Prerequisites & Compilers

Before installing MEMO Architect, make sure you have the runtime and a SysML v2 compiler ready.

## 1. Required Runtime Tools

| Tool | Minimum Version | Check |
|---|---|---|
| **Node.js** | `26.0.0+` | `node --version` |
| **npm** (or **pnpm 9+**) | Bundled with Node | `npm --version` |
| **Git** | Any modern version | `git --version` |

Optional tools for specific workflows:

- **Python 3.11+ & JupyterLab** — only needed if you use the built-in **Jupyter Notebooks** analysis workspace (`memo-architect jupyter`).
- **Playwright / Chromium** — only needed for headless diagram image rendering in CI (`memo-architect export dhf --format pdf|docx`).

## 2. Choose a SysML v2 Compiler

MEMO uses a two-stage compile pipeline:

1. **Stage 1 (SysML v2 Compiler):** parses and resolves your `.sysml` files and the MEMO ontology.
2. **Stage 2 (MEMO Builder & Validator):** builds the model graph, workspace membership, and runs regulatory closure rules.

You can choose either supported compiler at any time:

| Compiler | Best For | Setup |
|---|---|---|
| **`sysml-toolkit`** *(Recommended, CI default)* | Fast, zero-license Rust/WASM compilation on macOS, Linux, and Windows. | Download `sysml-wasm-<ver>.tgz` from `Open-MBEE/sysml-toolkit` Releases and point `MEMO_SYSML_TOOLKIT_WASM` (or `toolchain.sysml-toolkit.wasm`) to its extracted `package/` folder. |
| **`syside`** | Teams with a Sensmetry SysIDE license who also use SysIDE IDE tooling. | Install the `syside` CLI and Python Automator wheel; set `SYSIDE_LICENSE_KEY` (or `SYSIDE_LICENSE_KEY_FILE`) and point `memo-architect config set syside.python <path>` to the Python interpreter that can `import syside`. |

Switch compilers globally or per project:

```bash
memo-architect config set compiler sysml-toolkit           # user default
memo-architect config set compiler syside --project        # project override
memo-architect config get
```

For platform-specific compiler setup details, see the [MEMO Compiler Guide](https://memoarchitect.com/memo/how-to/install/compilers/).

---

**Next:** [Installation →](installation.md)
