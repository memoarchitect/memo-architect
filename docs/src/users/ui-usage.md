# Use the Workbench

Start with a question, not a canvas. Architect is most useful when you can say
what you need to review—"which control mitigates this hazard?" or "does this
requirement have verification evidence?"—and then choose the smallest view that
answers it.

## Orient yourself

| Area | Where | Use it for |
|---|---|---|
| **Apps & Tools** | Top bar | Open any page. **All apps & guide** describes each one |
| **Books** | Contents panel in a book | Search chapters and sections or switch to Tiles |
| **Main view** | Centre | Read the selected diagram, table, matrix or document |
| **Properties** | Right side, when something is selected | Attributes, relationships, the views an element appears in |
| **Problems** | Button in the top bar; the list opens at the bottom | Validation and consistency findings |
| **Top bar** | Top | Search, project status, branch and active tool |

See the [Feature Tour](features.md) for every page in the menu.

## Read a system book

Open **Books**, choose the system of systems, a system or a subsystem, then
choose a linked book. **Tiles** lets you scan its viewpoints. **Book** opens
the contents and write-ups. Each viewpoint is a chapter and each view is a
section. Select **Edit view** to work on the diagram.

If a book is missing, check its system ID in `dashboards/`. A view that
mentions another system does not attach the book to that system.

## A five-minute review

Use the GPCA reference model (`memo-architect --example gpca`) and follow one
patient-bolus concern.

1. Open **Model Explorer › Assurance**, filter to `Need`, and select
   `needSafeTherapy`.
2. Read its relationships in the Properties panel: what derives from it, and
   what it is validated by.
3. Open **Books → GPCA Safety and Verification** and choose a requirements
   view to see the design response.
4. Switch to the risk viewpoint to find the related hazard and its controls.
5. Open **Apps & Tools › Traceability**, choose the quick trace
   *Requirement → Test case*, and filter to **Missing** to see what has no
   verification yet.

If a view becomes crowded, go back to the selected element and ask a narrower
question. A crowded diagram is a sign to change the lens, not to add another
copy of the model.

## The Model Explorer

- Elements are grouped by **kind** first. Requirements are grouped by
  requirement type, use cases by declared level.
- **Show packages as folders** (the switch beside the collapse button, or
  Settings) adds the package level under each kind.
- **Filter element types** and **Filter systems** narrow the tree. Both are
  searchable lists with counts.
- In **Architecture**, the allocation switch beside the collapse button steps
  through three states: all elements, only those allocated to a system, and
  only those allocated to no system. Systems never become folders: the tree is
  by kind in every state.
- Explorer rows show display names; the id appears beside them.

How the explorer's kind folders relate to modeling layers is explained in
[Layers](../modeling/layers/index.md).

## Find dependencies and gaps

**Apps & Tools › Design Structure Matrix** highlights dependency patterns. Use
it to prepare a technical discussion, then go to the connected elements to
understand the engineering reason for each dependency.

![DSM Matrix](../images/screenshots/dsm-matrix.png)

The **Problems** list reports validation and consistency findings. Treat each
finding as a review prompt: inspect the affected source and decide whether to
add missing information, correct a relationship, or record an explicit scope
boundary.

![Consistency Panel](../images/screenshots/consistency-panel.png)

## Explore the vocabulary

**Apps & Tools › Ontology** shows the element kinds and
relationships the project's ontology provides. It is a reference, not a second
place to author project meaning. For a guided description of the same
vocabulary, read the [Modeling](../modeling/index.md) section.

![Ontology Viewer](../images/screenshots/ontology-viewer.png)

## Settings

**Apps & Tools › Settings** groups settings by what they act on:

- **Model**, **Methodology** and **Rules** — show packages as folders, the layers and
  extensions the model uses, and which rules apply, by layer.
- **Compiler** — the compiler that reads the model.
- **Explorer** and **Colors** — how elements are listed and colored.
- **Features** — switch off a feature you do not use.
- **Documents** and **AI assistant** — document export and LLM provider
  settings.
- **Jupyter and AI tools** — the programs Architect starts or connects to.

See [Command Line Usage](cli-usage.md) for compiler selection.

## Optional assistance

Where a provider is configured, **AI Tools** can answer questions about the model and draft SysML. The assistant
cannot write to the model on its own: suggested edits are staged as proposals
and written only when you approve them. Review generated text as carefully as
any other engineering input; assistance does not approve a requirement, a risk
control or an evidence claim.

See [Intelligence and AI](ai-features.md), and
[AI Coding Tools (MCP)](mcp-cursor.md) to use the model from Cursor or Claude
Code.
