# UI Guidelines

How Architect looks and behaves, so that every page reads as one product. Read this before changing
anything under `packages/web/`. It is written for agents as much as people: each rule says what to do,
where the reference implementation is, and how to check it.

Its companion, [frontend-architecture.md](frontend-architecture.md), says how the code is organised
(model, controller, view; reusable components). This page says what the result must look like.

## The first rule: copy the nearest existing control

Before adding a control, find the closest one Architect already has and reuse it: its component if
there is one, otherwise its markup, classes and tokens exactly. A second look for the same thing is a
defect even when each one looks fine on its own.

| Need | Use | Not |
|---|---|---|
| A filter in the Model Explorer | `components/ui/FilterSection.tsx` (`FilterSection`, `FilterRow`, `FilterGroupLabel`) | a new `<details>` block |
| A count beside a row | `ExplorerCountBadge` (explorer), `.sb-count` (sidebar) | a new pill |
| An extension's tag beside a kind | `components/ui/KindTag.tsx` | a faint span written by hand |
| A choice of system (workspace) | `components/ui/SystemSelect.tsx` with `useSystemChoices()` (`store/system-choices.ts`) | a `<select>` with its own `<optgroup>`s or origin groups |
| A list by system (any explorer) | `systemSections()` (`lib/system-sections.ts`) drawn with `components/SystemSectionRow.tsx` | a `groupBySystem` of its own, or a heading per system written by hand |
| Pages to open as cards (viewpoint pages, dashboards), a "new" card | `components/ui/PageTiles.tsx` (`PageTiles`, `PageTile`, `AddTile`, `PageTileForm`), on a `Rail` | a grid of buttons styled inline, or a dropdown of pages |
| An element in a list | `ElementChip` | name + kind spans written by hand |
| An element heading | `ElementHeading` | a new heading layout |
| An element's colour, name, stereotype | `lib/element-colors.ts`, `lib/element-presentation.ts` | a colour table or `el.kind` string formatting |
| A sidebar row, heading or fold | `.sb-row`, `.sb-heading`, `.sb-items`, `.sb-folding` in `components/app-sidebar.css` | inline styles in `AppSidebar.tsx` |
| A fold anywhere (tree, filter, group) | `components/ui/ChevronIcon.tsx` | `▶`/`▼` glyphs, a native `<details>` marker or a new SVG |
| A search box | `SearchField` in `components/ui/Controls.tsx` | an `<input>` with its own border and padding |
| An icon button in a panel's toolbar | `ToolButton` in `components/ui/Controls.tsx` (`pressed` for a switch) | a boxed button styled inline |
| A choice of two to four (domains, scopes) | `Segmented` in `components/ui/Controls.tsx` | a row of pill buttons |
| A row of things to open (favorites, recents, dashboards) | `Rail` and `RailCard` in `components/ui/Rail.tsx` (sideways, snapping, arrows at the edges) | a stacked list or a wrapping grid of cards |
| A section of a page that folds (each `##` of a dashboard) | `Shelf` in `components/ui/Shelf.tsx`: a light bordered lane, chevron and title, and for a rail inside it "Show all" (a grid) and ‹ › paging | a heading with a rail under it and nothing to fold, page or expand |
| Cards in a dashboard's rails: rows of three, a tinted-top card, a wide card, a page's title over its first line, bars, the next step | `ListColumn`/`ListRow`, `ArtCard`, `WideCard`, `PreviewCard`, `Bars`/`Bar` and `NextCard` in `components/ui/Cards.tsx`, toned 0–4 by `toneOf` | cards styled inline per widget |
| Something read page by page (a viewpoint book, a procedure, a use case, a workflow) | `BookFrame`, `BookContents`, `BookChapter` and `BookTurn` in `components/ui/BookFrame.tsx`: numbered contents on the left, one page at a time, previous and next below it, Book or Tiles | tabs across the top, or every section on one long page |
| A count beside a section's title (`9 viewpoints`) | `useShelfNote` from `components/ui/Shelf.tsx`, called by the widget | a count written into the heading |
| Choosing one item from a large tree, where the choice changes the page's question (a part on Interfaces) | `PartField` + `PartChooser` in `components/PartPicker.tsx`: the chooser takes the main column, a click marks, **Confirm**/**Cancel** (`ActionButton`) | a Sheet that applies each click |
| Choices that slide in over the page (Arrange Home) | `Sheet`, `SheetList`, `SheetRow` and `Switch` in `components/ui/Sheet.tsx` | a modal dialog or a dropdown of checkboxes |
| A dashboard number, list or card | the `.hd-*` classes in `views/home-dashboard.css` | inline colours and borders; dark blocks in the page body |
| A sidebar icon | `SidebarIcon` (`components/sidebar-icons.tsx`) | an emoji or inline SVG |
| A page that is not the Home, a canvas or a book: its title, a sentence on what it is for, a light picture, its tools, its sections and its empty state | `PageFrame`, `PageSection` and `PageEmpty` in `components/ui/PageFrame.tsx` | a page's own header, background or width |
| A list of things as cover tiles, a table or the explorer's tree, and the icons that switch it | `TileList` and `ViewSwitch` in `components/TileViews.tsx`, with `useTileView`, which keeps the choice for each page. The switch stands at the right of the page's or section's heading, so no view moves it | a switch of its own, or one beside a search field that not every view has |
| What an element is made of, or the functions allocated to it, as a tree | `PartTree` and `FunctionTree` in `views/ElementTree.tsx`, drawn by `GrowingTree` in `components/ui/DecompositionTree.tsx`: any depth, each box folds, and **+ Part** or **+ Function** on a box or the root adds a child of it. An empty branch opens to the same tree, so the first child can be added. A system's first hardware or software is its one Hardware system or Software system; more goes under that. A model that cannot be written shows the tree without the adds | a tree that only reads, or a greyed card where the first child could be added |
| What an element is related to, and the numbers and titled sections of its page | `RelationTables`, `PageStats` and `PageSection` in `components/ui/PageSections.tsx`: one table for each kind, with a type filter and a search; one line of numbers, each opening its list, with what is missing said in words | a relations list of its own, boxed cards for plain text or numbers |
| A page's list, sheet, inspector, book, matrix, toolbar or line of numbers, for any data | `components/ui-core/`: `TreeExplorer`, `DataSheet`, `TabbedInspector` (with `PropertyGrid`, `FoldingSections`), `BookReader` (with `AnnotatedFigure`), `MatrixGrid`, `FilterToolbar`, `KpiStrip`. They know nothing of the model: the page gives them rows and hears what was chosen | a tree, table or tab bar built inside a page |
| A drawing that is read and navigated | `CanvasShell` in `diagram/core/`, given a `CoreGraph` of nodes, ports and edges; `DrillDownCanvas` in `components/ui-core/` where the reader goes down level by level | a `<ReactFlow>` with node types of its own |
| A SysML diagram as such a drawing | the functions in `diagram/adapters/`: `bddGraph`, `ibdGraph`, `activityGraph`, `stateMachineGraph`, `behaviorTreeGraph`, `contextGraph`, `riskGraph`. Each reads the model and gives a `CoreGraph` | reading the model inside a drawing component |
| A table as a CSV file | `csvText` and `downloadCsv` in `lib/csv.ts` | quoting and a download link written by hand |
| A share's colour (good, warn, bad) | `STAT_COLOR` and `statTone` in `styles/tokens.ts` | thresholds and colours per page |

If what you need is not in the table, look for it (`grep` the component folder and the CSS) before
writing it. If it truly does not exist and will be used twice, build it as a component under
`components/ui/` and add it to this table.

## Tokens

Every colour, font size, radius, shadow and transition comes from `src/styles/tokens.ts` (`COLOR`,
`FONT`, `RADIUS`, `SHADOW`, `TRANSITION`) or, in the sidebar, from the `--sb-*` custom properties in
`app-sidebar.css`.

- **No hex literals in a component or its CSS.** The sidebar's colours are `--sb-*` custom
  properties at the top of `app-sidebar.css`; add one there rather than writing a colour in a rule.
- **No hex literals in a component.** Today there are over 2,000 of them in `components/` and
  `views/`; do not add one. If a token is missing, add it to `tokens.ts` with a comment saying what it is
  for, then use it.
- **Element and layer colours come from the ontology**, through `lib/element-colors.ts`. Never pick a
  colour for a kind or a layer (see "Code is shared, never copied" in the workspace `AGENTS.md`).
- **The colour of a page, tool, book, view or document comes from `lib/item-colors.ts`, and shows its group.** The
  items of a group take slight variations of its colour, and their icon tells them apart. Architecture runs from blue
  to purple (behavioral, structural, software, hardware) and assurance from red to orange, a layer at a time. What
  displays information from the model (books, viewpoints, views, tables, documents) is yellow-green, the tools are teal,
  and the app itself and its settings are grey. Put a new item in its group in `GROUPS`; `itemColor(id)` is its colour.
- **A layer has its menu item's colour**, so a diagram, a tree and the menu show the same grouping. An element is drawn
  in its kind's colour (`lib/element-colors.ts`), and a swimlane in the colour of who does it. Words in a colour use
  `inkColor`.
- **An item's icon looks the same everywhere: white on a solid tile of the item's colour** (`IconTile`), as in the app
  menu. Pale tints (`.ui-tone-*`) are for the ground of a picture. Both take the colour of the page they are on, or of
  the `ItemColors` around them.
- Status, severity, flow kind and port direction keep their own colours, also as tokens.

## Navigation (sidebar)

The sidebar is one list of rows on a dark ground. Its structure is data (`navigation/nav-sections.ts`);
its look is `app-sidebar.css`.

- **Rows** have an icon column (16px), then the label, then an optional count or action on the right.
  Labels in a group align with each other, with or without an icon.
- **Section headings** are upper case, small and muted, with a **chevron on the left in the icon
  column**. The chevron points **down when open** and **right when folded**.
- **Anything that folds uses that same chevron, in that same place.** A row that is also a page and
  holds children (Guided Pathways) keeps the chevron in the icon column (`.sb-folding` + `.sb-toggle`)
  and drops its own icon; the label still opens the page. Never put a fold chevron on the right.
- **Children sit on a guide line** under the parent's icon column (`.sb-items`, `.sb-nested`).
- **Hover-only actions** (a row's `⋯`) appear on the right on hover; they are never the only way to
  reach something.
- **The current page is marked one way**: the accent bar on the left and the active background
  (`aria-current="page"`).
- **Nothing expands on its own.** A group, section or tree node opens only when the person opens it,
  and stays so for the visit; the menu's folds are not saved, so every group starts folded. Opening a page, choosing an element,
  following a link or loading the app never unfolds the sidebar or the explorer to reveal it, and
  never locks a group open. If the current page is inside a folded group, the group's heading shows it
  is there (the accent marking on the heading: `.sb-heading--holds-page`, `.sb-folding--holds-page`)
  instead of opening. A search may open the tree to show its matches: that is the person asking.
  A dashboard's sections are the one exception to starting folded: a dashboard is a page to read, so
  its sections start open and the ones a person folds are saved (`foldedSections`, per page). They
  still never open on their own once folded.
- **The sidebar never pushes a side panel along.** While a panel stands beside the page (the Model
  Explorer, the Viewpoints tree, or a page's own panel such as Guided Pathways' "Work on"), the sidebar
  is put away and ☰ opens it over the page, as on a narrow window; choosing a page puts it away again.
  Without a panel it stands beside the page. A page with its own left panel calls `useSidePanel()`
  (components/side-panel.ts) while the panel is shown; nothing else tells the sidebar it is there.
- **A menu put away is never gone.** It leaves a slim strip of icons on the left: one per page of Home,
  the Model Explorer and Views, each named on hover, ☰ for the whole menu, Settings and Help at the foot.
- **The frame runs from the top bar down.** The menu strip and a side panel start right under the top
  bar; the page's name bar heads the page only, never the strip or the panel.
- **One name for one place.** The side panel's title and the page's name bar both read `placeOf`
  (navigation/nav-sections.ts), which names the place as the menu does: Use Cases stays Use Cases when
  a use case opens from it. Never write a place's name in a component; add or rename the menu entry.
- **One explorer frame.** Any list at a page's left (the Model Explorer, Use Cases, UI Screens, the saved
  traceability and DSM matrices, the interface pages, the analyses) is an explorer and stands in
  `ExplorerShell` (components/ExplorerShell.tsx). The frame owns everything around the list: the title
  (the menu's name for the place, `usePlaceName`), New as a + (`NewButton`), the Long names menu, ‹ to
  collapse, the drag handle on its right edge, one width and one collapsed setting for every explorer,
  and putting the menu away to its strip. A page hands over only the rows. Never draw a left panel with
  its own `<aside>`, width, header or resize code; if the frame lacks something, add it to the frame.
- **Long names, one setting for every explorer.** The frame's Aa menu names the three ways long names
  show: cut off with "…", wrapped, or the panel widened to fit (up to its widest), with a tick on the
  current one (ExplorerTextMode.tsx, drawn with the shared `MenuButton`). A row keeps its text in a
  `truncate` span and the frame decides the rest. A setting with a few values is a menu of named
  choices, not an icon that cycles.
- **The model sends view data; the page draws it.** What a page lists, how it nests, its groups,
  labels and counts come from a model-layer function that reads the ontology and returns the page's
  data in an agreed shape (memo-tools `useCaseListView` for the Use Cases explorer, `operationalTree`
  for Guided Pathways' use-case tree). A component never filters, classifies, nests or names on its
  own; when it needs something new, add it to the model layer with a test and draw the result.
- **Choosing a page puts the menu away.** Every row of the menu that opens a page (an entry, a method
  layer, one of a layer's pages, the current page again) is drawn by the one `navRow` in AppSidebar.tsx,
  which opens the page and returns the menu to its strip, on every page. No row has its own click logic;
  a new kind of row goes through `navRow`. Headings and notes that only fold or show rows are not nav
  rows. The menu has one state, shown or put away; drawing it over the page is only how it looks.
- **The menu keeps only which layers it shows.** Hiding a method layer is the one menu choice saved for a
  person (memo.user.yaml). How the menu behaves is not a setting: it always starts as the strip with its
  groups folded, and a group opened by hand stays open for the visit.
- **☰ belongs to the menu, not the top bar.** It tops the strip and opens the menu; in the same place
  it heads the open menu as a "Menu" row that puts it away. One button, one spot, opens and closes.
- **The brand is on the left of the top bar:** the logo and name (both go home), then the version
  (linking to memoarchitect.com). The model and Git revision stay on the right.
- **A section lists pages, not filters.** A way of narrowing a page (a technology, a system, a kind)
  belongs on that page as a filter, not in the sidebar.

## Model Explorer

- **The tree has one place for each element**: domain → layer → kind → package → element, placed by
  the ontology. Nothing is listed twice under different headings.
- **Cross-cutting views are filters, not branches.** Systems, technologies (extensions) and element
  types narrow the tree and keep its structure. They are `FilterSection`s at the top of the explorer,
  in this order: systems, technologies, element types.
- **The explorer looks like a dashboard.** Its title is a section title's size and weight
  (`.ui-shelf-title`), and each filter is a light bordered lane, inset from the panel's edges, as a
  dashboard's section is.
- **A choice is not repeated as a folder.** With one domain chosen (in the sidebar or the switch), the
  tree starts at that domain's layers; its own folder would only say the choice again.
- **A filter section is titled "Filter <things>"**, shows the number chosen in brackets, offers
  "Show all", and lists rows with counts. Choosing nothing shows everything; choosing the first row
  shows only that row.
- **Counts are of what you can see**: the chosen workspace, never the whole model when a workspace is
  chosen. A filter row with nothing in the workspace is not listed.
- **When a filter is active, the toolbar strip says so** ("Showing ROS 2 elements only. Show all").
- **A kind that comes from an extension carries its tag** (`ROS node  ROS 2`), in faint text after
  the name, with a title saying what it is.

### One explorer row

Every list on the left (models, views, documents, use cases, matrices, interfaces, notebooks, the
Guided Pathways system picker and a layer's viewpoints) stands in `ExplorerShell` and is drawn by the
same pieces: `ExplorerTreeRow` for a row, `ExplorerFolderRow` for a folder or group heading,
`ExplorerActionRow` for "+ New …" and `ExplorerCaption` for a caption. A page customises them through
their props (`icon`, `badge`, `tag`, `trailing`, `tools` for the buttons shown on hover, `labelStyle`);
it never draws its own row with a chevron, a folder icon or `role="treeitem"`. A new need is a new prop
on the shared piece, or rarely a component built on it, never a copy. `explorer-one-row.test.ts` fails
on a hand-made row; the few controls that fold but are not lists (property sections, the palette) are
listed there with the reason.

## Listing by system

- **A model with several systems lists by system first**: the system of systems, the systems by name, then
  "Uncategorized". A model with one system has no system level.
- **A thing is listed once, at its home**, which memo-tools computes (`home`, `homeOfView`). What several systems
  use is the system of systems'. Workspace membership answers another question, what a system needs, and is
  never used to group a list.
- **The domain tabs (All, Architecture, Assurance) stay above the tree** however it is grouped. A domain narrows
  the systems' contents, it does not replace them.

## Choosing a system

- **Systems are listed as the model holds them**: a system of systems with its constituent systems indented
  under it, a virtual system (a group) with the systems it names. A system in a group and in a system of
  systems is listed under both. The nesting is memo-tools' (`parents` on each workspace), never worked out
  in the UI.
- **Who builds a system is a word after it, not a heading**: "external" after a system others build,
  "virtual" after a group. Never split the list into internal and external sections.
- **Every system picker is `SystemSelect`**, fed by `useSystemChoices()`; the explorer's system filter uses
  the same lines as indented `FilterRow`s.
- **A system is chosen in a dialog, not a dropdown.** `SystemSelect` is a button naming the chosen system;
  it opens the app's Sheet with the systems nested as above, a search when the list is long, the current
  one ticked. Choosing one closes it. The dialog is titled as the button is labelled.
- **Where the scope is the page's subject, the picker draws a tree** (`SystemSelect tree`, as on Guided
  Pathways): a wide sheet with the Breakdown tree, the system in focus at the top and what it holds below.
  Clicking a system that holds others focuses it; clicking one that holds nothing chooses it; the button
  under the tree chooses the system in focus, or the whole model at the top. The search lists matches as the
  plain dialog does.

### Choosing a part

- **A part is chosen on a page of its own, then confirmed.** `PartField` (`components/PartPicker.tsx`) is a
  button naming the chosen part, its kind and the parts above it. Pressing it gives the page's main column to
  `PartChooser` (the left panel stays): a head with the title and **Cancel** / **Confirm** (`ActionButton`,
  Confirm `primary`), the layer (`Segmented`), the port type (`PortTypeSelect`: a
  `TypeFilterSelect` over the port types the model uses, nested by what specializes what; ticking a type
  stands for it and everything under it), a `SearchField`, and a tree drawn
  with `ExplorerTreeRow`: the systems as `SystemSelect` nests them, then under each system its top-level parts
  in a folder per declared type (as the Model Explorer files elements, in the registry's order), then what
  each decomposes into. A click only marks a part; Confirm takes the part and the port type, Cancel or Esc
  leaves both as they were. Not a Sheet: a tree of thousands of parts needs the room, and a choice that
  changes the page's question is confirmed, not applied per click.
- **What is listed is memo-tools'** (`interfaceParts`): the parts that hold a port or lead to one, their parents
  (ownership, or `composes` within a layer), layers, systems and port families. `lib/interface-picker.ts` only
  arranges them; it decides nothing about the model.
- **A part no system holds is said to be so**, under "Uncategorized" (filed by type like the rest), never
  filed into a system by its name or package.
- **A choice that is optional offers what none means** as the first row ("Anything outside it"), and a part that
  cannot be chosen says why on hover rather than being hidden.
- **No separate system select beside a part picker**: the systems are the picker's first level, and it opens at
  the workspace chosen in the header.
- **It is built for thousands of parts.** The search has the keyboard when the page opens; it matches every
  word against the name, kind and short id, lists names that start with the search first, and shows at most
  `SEARCH_LIMIT` rows with how many more there are. A type folder or level of more than `GROUP_OVER` parts is grouped by the
  package each is declared in (a `package` folder), unless they all share one. Only open folders are drawn.
- **What a question returns can be long too**: the Interfaces page leads with the part's description and a count
  of its ports by type, connected and not, before the port table, and its preview describes at most `PREVIEW_LIMIT` ports; the document holds
  all. The page shows what memo-tools writes (`interfacesDocument`, `readPort`): what a port carries and the verb
  for its direction come from the port type's items and `@MemoDirectionWords` in the ontology, never from a list
  in the app. The Port type choice lists only the types the chosen part holds (`portTypesOfPart`).

## Guided Pathways

Every Guided Pathways page, the map and each layer, opens with `GuidedHeading`
(`components/GuidedHeading.tsx`), in the same place: a small line naming Guided Pathways and the
layer's axis, the layer's label as the method declares it as the page's one `h1`, the layer's
purpose under it, and on the right the system the work is for with the page's own buttons. A page
inside a layer never draws a second `h1`: its own title is an `h2`, and a title that only repeats
the layer's label is left out. The breadcrumb draws no trail on these pages, so the heading does
not move. The feature has one name, Guided Pathways, in the menu, the heading and the text.

## Interaction

- **Hover and focus are CSS**, never `onMouseEnter`/`onMouseLeave` writing `style`. Every interactive
  element has a visible `:focus-visible` outline.
- **Every button has a name**: its text, an `aria-label` or a `title` (the sidebar test checks this).
  A toggle sets `aria-expanded`; the current item sets `aria-current`.
- **Use real controls**: `<button type="button">` for actions, `<a>` for navigation to another URL,
  `<label>` around a checkbox and its text. No click handlers on `div`s.
- **No nested buttons.** A row with a second action places the second button beside the first
  (absolutely positioned inside a `position: relative` wrapper), as `.sb-folding` and `.sb-layer` do.
- **Nothing re-fits, re-zooms, scrolls or expands on its own** after an add, a selection or a
  navigation. The person decides what is open.

## Words

- Sentence case for labels and buttons ("Filter technologies", "Show all"); upper case only for
  sidebar section headings, done by CSS.
- Say what the thing is in the reader's words: "Model Explorer", "Traceability Matrix", not
  internal ids or SysML construct names. A kind is shown by its ontology label (`ROS node`), never its
  definition name (`RosNode`).
- Empty states say why it is empty and what to do: "Nothing in this system uses ROS 2. Choose Whole
  model in Settings to see it."
- Never name a customer, its company or its products, in UI text, examples or tests (workspace
  `AGENTS.md`, "Never mention a customer model").

## Checking a UI change

Before saying a UI change is done:

1. **Look at it next to its neighbours.** Take a screenshot that includes the controls around the
   change and compare: same chevron, same alignment, same font size, same colours, same spacing.
2. **Fold, unfold, hover, focus and choose** each new control; check the current-page marking.
3. **Try it with a workspace chosen and with Whole model**, so counts and empty states are right.
4. **Run the web tests** (`pnpm run test:web`) and the type check; add a test for the behaviour, not
   the markup.
5. **Search for the old pattern** you replaced or copied, and either move the other uses onto the
   shared component or record them under "Known debt" below.

## Known debt

What does not follow this page yet. Do not copy it; move it onto the shared pattern when you are
working in that file.

| Where | What | Shared pattern |
|---|---|---|
| `components/`, `views/` | ~2,100 hex colour literals; ~3,200 inline `style={{…}}` | tokens, CSS classes |
| 25 places | hover written in `onMouseEnter` | CSS `:hover` |
| `ExplorerPanel.tsx` "Filter element types" and ~20 other `<details>` filters | hand-written filter markup | `FilterSection` |
| `views/DiagramCanvas.tsx` (~5,700 lines), `components/ExplorerPanel.tsx` (~4,000 lines) | one component doing many jobs | split per [frontend-architecture.md](frontend-architecture.md) |
| 8 count badges | different pills for the same thing | `ExplorerCountBadge` / `.sb-count` |

### A percentage is a donut

A share of a whole shown on its own (Completeness on the Home) is drawn with `components/ui/Donut.tsx`: a ring filled to the share, the number in its middle, coloured by the card's tone. Never a bare "96%" in a stat card, and never a page's own ring.

### A number's history is a sparkline

A number that has a history (the Home's four, at each merge to the project's main line, then now) shows its change since the last merge in a chip beside its label (green when it got better; fewer problems is better) and its line through the merges with `components/ui/Sparkline.tsx`. The numbers, now and then, are counted by memo-tools' `healthNumbers` and nowhere else, so a change compares like with like. A merge that could not be built is not on the line: an unmeasured number is not a zero. The history is recorded in a MEMO yaml file and read from its versions at each merge to the branch the project's settings name as its main line; MEMO names none, and the screen says the branch the history names (on the board: KANBAN.md, "Home numbers over time").
