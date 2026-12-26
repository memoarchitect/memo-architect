# Plugin Development Guide

The MEMO plugin system allows you to extend the core platform with custom validation rules, analysis tools, and document exporters.

## 1. Overview

A plugin is a module with metadata and one function. Architect calls the function with the
compiled model, the validation result and the query functions that document templates use.
A project lists its plugins in `memo.plugins.yaml`.

## 2. Plugin types

| Type | Purpose | Interface | Function |
|---|---|---|---|
| `export` | Render a document in another format | `ExportPlugin` | `render` |
| `analysis` | Analyse the model | `AnalysisPlugin` | `analyse` |
| `validation` | Check the model beyond its rules | `ValidationPlugin` | `validate` |
| `generator` | Write files before a build | `GeneratorPlugin` | `generate` |

The interfaces are in `src/engine/plugin/plugin-types.ts`.

## 3. Write a plugin

A plugin can be one JavaScript module in the project, such as
`plugins/component-count.mjs`:

```javascript
export default {
    id: 'component-count',
    name: 'Component count',
    version: '0.1.0',
    type: 'analysis',

    async analyse(ctx) {
        const components = [...ctx.model.elements.values()]
            .filter(element => element.kind === 'LogicalComponent');
        return {
            toolId: 'component-count',
            title: 'Component count',
            data: components.map(component => component.id),
            summary: `${components.length} logical components`,
        };
    },
};
```

The default export can also be a function that takes the options and returns the plugin.

## 4. Register and run

List the module in `memo.plugins.yaml`:

```yaml
- module: "./plugins/component-count.mjs"
```

```bash
memo-architect plugin list
memo-architect plugin run component-count
```

`plugin run` runs `analysis`, `validation` and `generator` plugins. Add `--json` for JSON output.

## 5. Start from a package

```bash
memo-architect new plugin component-count --type analysis
```

This writes a TypeScript package to `plugins/component-count`, with a manifest, a source file and
a test. Use `--output` for another folder. Without `--type`, the plugin is an `export` plugin.

Build it, then list its folder in `memo.plugins.yaml`:

```bash
cd plugins/component-count
npm install && npm run build
```

```yaml
- module: "./plugins/component-count"
```

The plugin types come from `@memoarchitect/architect/plugin`.

## 6. Share a plugin

Publish the plugin as an npm package, and give the package name as the `module`.
