# Design History

The design history of a release is its list of documents, and the document the release has for each. It works as a
bill of materials does: the list says what is expected, and each line says which document this release has.

Open **Sidebar › Views › Design History**. The page lists the releases of each system. Select a release to see its
design history below the table.

## Documents

| State | Meaning |
|---|---|
| Recorded | The release contains a revision of the document. Its revision, status and link are shown, and **Open** goes to where it is held. |
| Built by MEMO | Architect has built it from the model for this release. **Read** shows it. |
| Not built yet | The document names a template, and **Build documents** writes it. |
| Missing | The document is on the list and there is neither a revision nor a template for it. |

A document is held as two things:

- a **document definition**: its number, title and kind, on the list of one or more systems. Every release of a
  system has the same list.
- a **document revision**: the document itself, with its revision, its status and the link to where it is held. A
  release contains the revisions it was made with.

So a document can be on the list before anyone has written it, and Architect need not hold a document for the design
history to be complete.

**Add a document** puts a new or an existing document on the system's list. Give a revision to record the approved
document of this release at the same time. For a document already on the list, use **Record revision**. Architect
writes both to the model, in the file that already holds the list, or `design_history.sysml` beside the release
records.

**Build documents** builds every document on the list that names a template. They are built from the model at the
release's commit. A release that names no commit yet gets drafts, built from the working model. A project with no list
gets the documents in its `memo.dhf.yaml` and the Documents page instead.

From the command line:

```bash
memo-architect export dhf --release <record> -f md
```

This writes `dhf-output/<system>/<release>/`, with an `index.md` that holds the list.

## SOUP

The SOUP the release contains, each at its version, with the software of this system that uses it. An item the
software uses is listed also when the release names no version of it.

To read all SOUP items and all versions as two tables, declare a `grid` view for `SOUPSoftwareModule` and one for
`SOUPVersion` in your project. A grid view has a column for each relationship kind its query names, so a table of
versions can show the item and the releases of each.

## Contents

The releases this one contains, the features it selects, the interface revisions it implements and the verification
cases that checked it.

## Create, compare and open releases

**Create a release** writes a new release record. **Changes** compares a release with the one before it. **Open**
shows the model as it was released, read-only.
