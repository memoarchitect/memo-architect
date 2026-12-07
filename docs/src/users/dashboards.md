# Custom Dashboards

A dashboard is a markdown page with **live diagrams** in it. Write the context in
prose, reference any diagram in the model, and the diagram renders as the real
canvas — not a picture — and updates whenever the model or its layout changes.
Embedded diagrams are read-only: editing happens on the diagram's own page
through **Open diagram**. Viewing is not restricted — drag to pan, pinch or
⌘/Ctrl-scroll to zoom, and the corner controls zoom in, zoom out, fit the whole
diagram, and go full screen.

Custom dashboards live on the **Dashboard** page, under **Custom dashboards**: each is a tile, and the
**New dashboard** tile starts one in place (a title, and whether only you or the team sees it). Every
dashboard is also listed at `/dashboards`.

## Sections

Each `## Heading` of a dashboard is a section in its own light frame. Its chevron folds it; what you
fold is remembered for you alone (in `memo.user.yaml`), page by page. A section whose cards run past
the edge shows **Show all**, which lays every card out at once, and ‹ › buttons that page through them.

## Shared or only me

Every dashboard is one markdown file, in one of two places:

| Scope | File | In git? |
| --- | --- | --- |
| Shared | `dashboards/<id>.md` | committed with the project |
| Only me | `dashboards/user/<id>.md` | ignored — `dashboards/user/` is in `.gitignore` |

The id is the file name. A dashboard exists because its file exists, so adding
one by hand, or receiving one in a `git pull`, is enough — open pages update
without a reload.

The first time you save an only-me dashboard, Architect adds
`dashboards/user/` to the project's `.gitignore` (one appended line; an existing
rule for it is left alone). It also writes `dashboards/README.md`, which explains
the two folders to anyone browsing the repository. Edit that README freely — it
is only written when missing, and it is never listed as a dashboard.

**Share** moves an only-me dashboard up into `dashboards/`; **Unshare** moves it
back. When the same id exists in both folders, your own copy wins and the list
marks the shared one as hidden.

Dashboards live outside `model/` and outside viewpoint packages on purpose:
views are part of the SysML model, while a dashboard is prose that *cites*
views by id. A dashboard can therefore draw on any number of viewpoints, and
never affects what the model means.

## The home dashboard

The landing page is the dashboard with id `home`. Until someone customizes it,
MEMO Architect shows its built-in page. **Customize** copies that page into a
file you can edit — only-me by default, or shared for the whole team.
**Reset to built-in** deletes the file.

The built-in page opens with the model's name and its four numbers, then these sections: **Project
notes**, **Model health** (layer coverage and the method's next step), **Jump back in** (what you
opened last, or starred), **Viewpoints** (one section per viewpoint category, such as global and feature
viewpoints, in the category's `order`; viewpoints in no category go under **Other viewpoints**), **Feature dashboards** (Architect's own pages built from the
model, such as the traceability matrix and design review) and **Custom dashboards**. **Arrange** hides sections and puts them in
another order for you alone; once the Home is customized into a file, change its markdown instead.

## Viewpoint dashboards

Every viewpoint has a dashboard, listed first under the viewpoint in the
**Viewpoints** tree and on the **Dashboards** page. Until someone writes one,
Architect generates it from the model:

- the viewpoint's description;
- a **Stakeholders and concerns** table — filled from the viewpoint's
  `stakeholders` and `framedConcerns` when the model declares them, otherwise a
  placeholder row;
- every view that conforms to the viewpoint, embedded live, each followed by a
  **Commentary** placeholder;
- **Open questions** and **Decisions and rationale** sections to fill in.

The generated page follows the model: a new view appears on it by itself.
**Customize** writes it to `dashboards/viewpoint-<viewpoint id>.md` (the id in lower case) — shared by
default, because commentary on a viewpoint is the team's — and from then on the
file is what shows. **Reset to generated** deletes the file.

The `sysml-diagram-samples` example ships a filled-in one for its Internal Block
Diagram viewpoint.

### Viewpoint categories and ids

A viewpoint category is a `MemoViewpointCategory` part with an `idPrefix` and an optional `order`. A viewpoint
names it with `ref :>> category` and gives its own code with `idCode`; its id is the prefix, a hyphen and the code:

```sysml
part featureViewpointCategory : MemoViewpointCategory {
    @MemoIdentity { :>> label = "Feature viewpoints"; }
    attribute :>> idPrefix = "VPF";
    attribute :>> order = 2;
}
viewpoint featureViewpoint : MemoViewpoint {
    ref :>> category = featureViewpointCategory;
    attribute :>> idCode = "FEATURE";          // id VPF-FEATURE
    viewpoint pacing : MemoViewpoint { attribute :>> idCode = "PACING"; }   // id VPF-PACING
}
```

A nested viewpoint takes its parent's category. A code is letters, digits and hyphens; a code with no category,
or two viewpoints with the same id, is a model error.

## Writing a dashboard

Click **Edit** for the markdown beside a live preview. Save with the button or
<kbd>⌘</kbd>/<kbd>Ctrl</kbd>+<kbd>S</kbd>.

A diagram embed is a directive **on its own line**. **Insert diagram** writes it
for you:

```text
{{diagram:beverageMachineIBD}}
{{diagram:beverageMachineIBD height=640}}
```

The reference may be the diagram's id, short id or name. `height` is in pixels
(default 480).

The home page's sections are widgets you can place anywhere:

| Directive | Shows |
| --- | --- |
| `{{widget:header}}` | project name and date |
| `{{widget:stats}}` | element, relationship, completeness and violation counts |
| `{{widget:coverage}}` | layer coverage tiles |
| `{{widget:next-action}}` | suggested next step |
| `{{widget:next-steps}}` | suggested next step beside quick-action buttons |
| `{{widget:viewpoint-dashboards}}` | a link to every viewpoint's dashboard; `category=<name>` keeps one category's, `loose=yes` those in none |
| `{{widget:dashboards}}` | every custom dashboard, and a tile to start one |
| `{{widget:diagrams}}` | number of model views |
| `{{widget:favorites}}` | your favorites: views, viewpoints, elements, folders and packages |
| `{{widget:recent-views}}` | the views you opened last |
| `{{widget:recent-elements}}` | the elements you opened last |

The last three are yours alone. Star a view, a viewpoint or an element where it is shown,
or choose **Add to favorites** on a folder or package in the Model Explorer. Favorites and
what you opened last are kept in `memo.user.yaml` at the model root, which the model's
`.gitignore` lists, so they are never committed and differ for each person. Something you
starred that the model no longer has is shown as gone, with **Remove**. These widgets work
on dashboards only, not in DHF documents, which the team shares.

A dashboard can show a part's ports, what each carries and what each connects to, with the directive
`{{interfaces:A}}`, or only the ports that connect two parts with `{{interfaces:A | B}}`, where A and B are
qualified ids; add `| ports=PhysicalPort` to keep the ports of that type (or of types that specialize it);
several types are separated by commas. It is read from the model each time the page opens. Pages saved this way by
earlier versions of **Views > Interfaces** still open there, under **Older pages**; the page now keeps a
question as an interface document instead, which can carry your own write-up and be exported (see
[DHF Workbench](dhf-workbench.md#interfaces-in-a-document)).

Prose can carry live values too — `{{model.name}}`, `{{model.elements}}`,
`{{model.relationships}}`, `{{model.views}}` and `{{model.viewpoints}}` — and a
link to an Architect page, such as `[Traceability](/traceability)`, opens it in
place. Links to `javascript:` or `data:` URLs are shown as plain text.

Dashboards use the same markdown dialect as [DHF documents](dhf-workbench.md):
`{{ref:ID.attr}}` and `memo-query` blocks work here too, and a diagram embedded
in a DHF document renders live in its preview.
