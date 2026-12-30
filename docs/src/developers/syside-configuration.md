# SysIDE Configuration

When using **Sensmetry SysIDE** as your SysML v2 compiler or IDE extension alongside MEMO Architect, `syside.toml` tells SysIDE where to find the installed MEMO ontology library.

## Project `syside.toml`

`memo init` generates a `syside.toml` at your project root automatically. For the MEMO packages it lists:

```toml
include = [
    "node_modules/@memoarchitect/ontology/src",
    "node_modules/@memoarchitect/core/src",
    "node_modules/@memoarchitect/operational/src",
    # … one line for each layer and discipline the ontology brings in
    "node_modules/@memoarchitect/methodology-default/src",
]
```

From MEMO 1.3, each layer and discipline is a package with a folder of its own. In a project made with an earlier version, run `memo migrate-packages` after the update: it adds the missing folders to `syside.toml`.

Add a line for each extension the project uses, such as
`node_modules/@memoarchitect/extension-anatomy/src`.

SysIDE discovers `syside.toml` at the project root, indexes the installed ontology packages as external libraries, and validates your project's `model/` files against them.

!!! tip "Keep `model/` out of `include`"
    Do **not** list `model/` under `include` in `syside.toml`. Paths under `include` are treated as external libraries rather than project files, which causes `syside check --diagnose project` to skip checking your model.

## Select SysIDE in MEMO Architect

Point MEMO Architect at the Python environment that can `import syside`, and select `syside` as the compiler:

```bash
memo config set syside.python /path/to/venv/bin/python
memo config set compiler syside            # user default
memo config set compiler syside --project  # project override
```

Verify the Python interpreter can import the SysIDE Automator API:

```bash
/path/to/venv/bin/python -c "import syside"
```

## Command-Line Verification

Run the diagnostic check through MEMO's toolchain wrapper (which selects `--diagnose project` on SysIDE 1.0 automatically):

```bash
memo toolchain check --toolchain.validator=syside
```

For full license setup (`SYSIDE_LICENSE_KEY` / `SYSIDE_LICENSE_KEY_FILE`) and `sysml-toolkit` comparison, see [Prerequisites & Compilers](../getting-started/prerequisites.md).
