# Installation

Install MEMO Architect globally to work on any project, or run from a source checkout if you are contributing to Architect itself.

*(Version 1.2.2 at the time of writing.)*

## Option A: Install from npm (Recommended)

Install MEMO Tools, which provides the `memo` command, and MEMO Architect, which adds its commands to it:

```bash
npm install -g @memoarchitect/tools @memoarchitect/architect
```

The same line updates an earlier version of either package. `memo-architect` still works and runs the same commands.

Verify the installation:

```bash
memo --version
```

!!! tip "Headless CI only (`memo` CLI without Architect)"
    If you only need the `memo` validation CLI on a CI runner without the workbench, install `@memoarchitect/tools` alone (`npm install -g @memoarchitect/tools`).

### Create a New Project

```bash
mkdir my-device && cd my-device
memo init .
memo dev
```

`memo init` scaffolds the 1.0 System-of-Systems + per-system project structure (`model/`, `assets/`, `CODEOWNERS`, `package.json`, `memo.package.yaml`, `memo.lock.yaml`, `syside.toml`) and installs `@memoarchitect/ontology`.

Pass `--no-install` to skip `npm install`, or `--toolchain.compiler sysml-toolkit` to pre-select the compiler.

---

## Option B: Open a Public Reference Model

To explore a complete, validated medical-device model immediately:

```bash
git clone https://github.com/memoarchitect/memo-gpca-example.git
cd memo-gpca-example
memo dev
```

Other public examples:

- **Surgical Robotics & Product Family:** `https://github.com/memoarchitect/memo-surgical-robotics-example`
- **Bundled Examples:** run `memo --list` to see every example bundled with the installed ontology (including `pulse-oximeter` and `standard-sysml-diagrams`).

---

## Option C: Build from Source (Contributors)

If you are developing Architect itself:

```bash
git clone https://github.com/memoarchitect/memo-architect.git
cd memo-architect
corepack enable
pnpm install
pnpm run build
```

Verify your checkout:

```bash
pnpm run test
pnpm run type-check
pnpm run example:dev
```

See [Scripts & Build Gates](../developers/scripts.md) for every repository script.

---

**Next:** [5-Minute Quickstart →](quickstart.md)
