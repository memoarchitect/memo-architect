# Frontend Architecture

How Architect's web app (`packages/web/src/`) is organised: what is model, what is controller, what is
view, and how components are reused instead of copied. Read this before adding or splitting a component.
Its companion, [ui-guidelines.md](ui-guidelines.md), says what the result must look like.

The workspace rule it serves is "Code is shared, never copied" in `AGENTS.md`: extend the existing
mechanism before adding one, because two ways of doing a thing disagree the moment either changes.

## Model, controller, view

```
memo-tools ──WebSocket──▶ store/ (Model) ──▶ lib/ + store hooks (Controller) ──▶ components/ (View)
   SysML, registries         data as received      SysML → UI meaning, actions        props in, events out
```

| Layer | Lives in | Knows SysML? | Knows React? | Knows the store? |
|---|---|---|---|---|
| **Model** | `store/model-store.ts` (state as received: `MemoModelDTO`, validation, user preferences) | carries it, does not interpret it | no (zustand state) | is the store |
| **Controller** | `lib/*.ts` (pure functions), `store/*` hooks (`useScopedModel`, `useModelExtensions`), `navigation/` (`useNavigation`) | **yes: the only layer that interprets it** | hooks only, no JSX | reads and writes it |
| **View** | `components/ui/` (primitives), `components/` (widgets), `views/` (pages) | **no** | yes | primitives: never; widgets and pages: through controller hooks |

### Model

- The store holds what the server sent and what the person chose (workspace, folded groups, filters).
  It does not compute meaning: no "which layer is this kind in" in a reducer.
- One concern per slice. New state goes in the slice it belongs to, with its setter beside it; a slice
  that outgrows a screen is split into its own file under `store/`.

### Controller

The controller turns SysML into what a view needs, and turns a person's action into a store change.

- **Interpretation is a pure function in `lib/`**: kind → colour (`element-colors.ts`), element →
  name and stereotype (`element-presentation.ts`), registry → extensions (`lib/extensions.ts`),
  model → explorer tree (`computeExplorerGroupTree`). Pure means: arguments in, value out, no store, no
  React, no DOM. It is unit-tested on its own.
- **A hook wraps it for components**: `useModelExtensions()` = `modelExtensions(useWorkspaceModel())`.
  The hook chooses the inputs (the workspace's model, not the whole model); the function does the work.
- **Actions are named for what the person does**, not what the store changes: `openKinds(kinds)`,
  `openLayer(layer)`, not `setExplorerKinds` called from five places.
- **One answer per question.** If two places need "the extension of this kind", they call
  `kindExtensionTag`; nobody walks `registries.kinds` themselves.

### View

- **A view receives UI-shaped data**: labels, counts, colours, booleans, callbacks. It does not read
  `element.kind`, `element.attributes[...]`, `registries.kinds`, `superType` or any SysML construct name
  to decide what to show. If it needs to, the decision is missing from the controller: add it there.
- **`components/ui/` is pure presentation.** A primitive takes props and renders. It imports nothing
  from `store/`, `@memoarchitect/tools` or `lib/` interpretation modules (`ui-layering.test.ts` fails
  if it does). It may import `styles/tokens.ts`.
- **Widgets (`components/`) are thin containers**: call controller hooks, then render primitives. The
  rule of thumb is that a widget's body is a few hook calls and some JSX, with no loops that interpret
  the model.
- **Pages (`views/`) compose widgets.** A page that grows its own copy of a widget's logic is a sign
  the widget needs a prop, not a fork.

## Reusable components

Architect is React with function components, so "object-oriented" here means the principles, applied
to components and modules rather than classes:

| Principle | In Architect |
|---|---|
| **Single responsibility** | A component does one job. A file over ~400 lines, or a component with more than one reason to change, is split. |
| **Encapsulation** | A module exports a small API (a component and its props type, or a few functions). Internals stay unexported. |
| **Interfaces** | Every component has an exported, documented `Props` interface. Callers depend on it, not on the markup. |
| **Open/closed** | Extend by props, `children` and render slots (`actions`, `search`), not by copying the component and editing the copy. |
| **Composition over inheritance** | Build bigger components out of smaller ones (`FilterSection` + `FilterRow`), never by subclassing. |
| **Dependency inversion** | Views depend on presentation shapes (`ModelExtension`, label + count), not on `MemoModelDTO`. |
| **Don't repeat yourself** | The second copy of anything is extracted before it is merged. |

Classes are for stateful services with behaviour outside React (memo-tools' `KindRegistry` is one).
In the web app prefer pure functions plus typed interfaces; never class components.

### When to extract

- **The second time you write the same markup or logic, extract it.** Do not wait for the third.
- Extract to `components/ui/` if it is presentation only, to `lib/` if it is interpretation, to a
  `store/` hook if it combines store state with interpretation.
- When you extract, **move the existing copies onto it in the same change**, or list them under
  "Known debt" in [ui-guidelines.md](ui-guidelines.md).
- Name it for what it is, not where it was first used (`FilterSection`, not `ExplorerTechFilterBox`).

## Where things go

| You are adding | Put it in | Example |
|---|---|---|
| A visual building block used by more than one feature | `components/ui/<Name>.tsx` | `FilterSection`, `FilterRow` |
| A feature (a page or panel and everything only it uses) | `features/<feature>/`: `components/`, `hooks/`, pure `*.ts`, `__tests__/`, one `index.ts` that exports its public API | `features/explorer/`, `features/sidebar/` (new work; existing code moves when touched) |
| A rule about what SysML means, used by several features | `lib/<topic>.ts`, pure, with a test | `element-colors.ts`, `element-presentation.ts` |
| A hook that combines store state with interpretation | the feature's `hooks/`, or `store/<topic>.ts` if several features use it | `store/model-extensions.ts` (`useTechnologyFilter`) |
| State | a small store per concern under `store/` (see "Patterns") | workspace, explorer filters, preferences |
| A navigation entry or section | `navigation/nav-sections.ts` (data), not the sidebar component | Views, Advanced |
| A colour, size or spacing | `styles/tokens.ts` or the component's CSS file | `COLOR.faint` |

## Patterns

These are the patterns Architect uses to organise and extend code. Several are taken from
[EventCatalog](https://github.com/event-catalog/eventcatalog) (`packages/core/eventcatalog/src`), a
React + TypeScript architecture catalog with the same problem: many kinds of resource, one navigation,
many views, and new kinds added often. Use the pattern named here before inventing another.

### Feature folders (vertical slices)

A feature owns a folder with its components, hooks, pure logic and tests, and exports a small API from
`index.ts`; other features import that, never its internals. EventCatalog: `features/studio/`
(`components/`, `hooks/`, `api/`, `pages/`), `features/analytics/`, `features/fields/`. Architect today
groups by technical layer (`components/`, `views/`, `lib/`), which spreads one feature across three
folders and makes a 4,000-line `ExplorerPanel.tsx` the path of least resistance. New features start as
`features/<name>/`; an existing one moves there when it is substantially changed.

### Navigation and trees are data, built by one builder per kind

The UI renders a typed tree of plain nodes; what goes in it is decided by **builders**, one per kind
of thing, sharing helpers. EventCatalog: `stores/sidebar-store/builders/{domain,service,message,...}.ts`
each return `NavNode`s (`type`, `title`, `icon`, `badge`, `collapsible`, `pages`), with common sections
in `builders/shared.ts`; one component draws any `NavNode`.

In Architect: `navigation/nav-sections.ts` is already data. The Model Explorer should follow: a
`TreeNode` with presentation fields only (`name`, `tag`, `count`, `color`, `icon`, `children`), built by a
builder per domain or kind family in pure functions, drawn by **one** tree component. A new kind of
element gets a builder (or nothing, if the default builder fits), never a new rendering branch. Today
`ExplorerPanel.tsx` has several folder renderers, which is why a kind's tag first appeared in one and not
another.

### Configuration over copies

When several kinds need the same view with different columns or fields, write the view once and give
each kind a configuration. EventCatalog: one `Table` with `columns/<Type>TableColumns.tsx` and
`SharedColumns.tsx`; MDX components registered by name in one map (`components/MDX/components.tsx`).
In Architect: tables, property panels and diagram node bodies per kind are configurations of one
component, looked up in a registry keyed by kind, falling back along the specialization chain (so a
project subtype gets its parent's configuration, as it gets its colour and extension).

Use a typed `Record<Key, Config>` or a lookup function returning a typed value, not a `switch` returning
`any`.

### Adapters behind an interface

Where there is more than one way to do a thing (two compilers, several exporters, layout engines),
define the interface, write one adapter per way, and have the caller depend on the interface.
EventCatalog: `features/analytics/tracker.ts` defines `AnalyticsAdapter` and an `AnalyticsManager`
that calls every registered adapter, with `adapters/{ga4,gtm,posthog}.ts`. A class is right here: it
holds the registered adapters and their behaviour outside React.

### Complex component = folder

A component that needs sub-components, a hook and helpers becomes a folder with them side by side:
`Thing/Thing.tsx`, `Thing/ThingHeader.tsx`, `Thing/useThing.ts`, `Thing/types.ts`, `Thing/utils.ts`,
`Thing/__tests__/`. EventCatalog: `components/SchemaExplorer/`. This keeps a widget's parts together
without growing one file.

### Small stores, one per concern

EventCatalog keeps `sidebar-store`, `favorites-store`, `theme-store` apart. Architect's
`store/model-store.ts` (~1,900 lines) holds the model, navigation, explorer filters, preferences and
more. New state goes in its own small store (or a slice file composed into the existing store); a
component subscribes only to the store it needs.

### The address holds shareable view state

What someone would want to share or come back to (the domain, the workspace, the filters, the open
element) is in the URL and read from it, as EventCatalog's `Tables/Discover/url-filters.ts` does.
Architect already does this for `domain` and `workspace`; filters such as technologies should follow.

### Checklists where a change crosses a boundary

EventCatalog's `AGENTS.md` lists, for a change that spans its build stages or its two Studio products,
every place to check and every test to run. Architect's equivalent: a change to what the registry sends
(`registries.kinds`) is made in memo-tools, rebuilt (`tsc` in `packages/tools`), and checked in
Architect after restarting the dev server; a change to navigation is checked in the sidebar, the
command palette and the breadcrumb.

## Worked example: the technology filter

The request: let people see one technology (an extension such as ROS 2) across the layers it spans.

1. **Interpretation (controller, pure).** `lib/extensions.ts`: `modelExtensions(model)` (which
   extensions the model uses, their kinds, their counts), `includesExtension` / `toggleExtension` (what
   choosing one does to the kinds filter) and `kindExtensionTag` (a kind's extension label). memo-tools
   makes a project's own subtypes carry their supertype's extension (`KindRegistry.extensionOf`), so
   nothing here walks the specialization chain.
2. **Controller hook.** `store/model-extensions.ts`: `useModelExtensions()` feeds the pure function the
   chosen workspace's model; `useTechnologyFilter()` returns `{ extensions, chosen, isChosen, toggle,
   showAll }`, named for what the person does.
3. **View primitives.** `components/ui/FilterSection.tsx` (shared with the system filter) and
   `components/ui/KindTag.tsx` (the tag beside a kind, used by every kind folder in the explorer).
4. **Widget.** `components/ExplorerTechnologyFilter.tsx`: one hook call and some JSX. No SysML, no store
   access, no loops that decide anything.
5. **Tests.** The pure functions and the widget's behaviour (choose and clear) are tested, not the
   markup.

What it does **not** do: add an "Extensions" branch to the tree or the sidebar (an extension is not a
place), compute counts from the whole model (counts are the workspace's), copy the system filter's
`<details>` markup, or write the tag's span in each place a kind is drawn.

## Checks

- `ui-layering.test.ts`: nothing under `components/ui/` imports the store, `@memoarchitect/tools` or
  model interpretation.
- `one-palette.test.ts`: no repository table of kind or layer colours.
- `app-sidebar.test.tsx`: every sidebar button is named; navigation entries are all reachable.

Before calling a change done: the type check and `pnpm run test:web` pass, a new behaviour has a test,
and nothing in the change adds to the "Known debt" table in [ui-guidelines.md](ui-guidelines.md).
