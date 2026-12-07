# Design History File (DHF) Workbench

The MEMO DHF Workbench provides a centralized, model-driven environment for generating and managing regulated documentation for medical device development.

> **Terminology note:** "DHF" comes from the FDA's legacy Quality System Regulation (21 CFR 820.30(j)). FDA's QMSR (Quality Management System Regulation, effective February 2026) replaces most of Part 820 by incorporating ISO 13485:2016 by reference, and ISO 13485 §7.3.10 calls the equivalent record the **"design and development file"** rather than "DHF." MEMO keeps "DHF" as the primary term throughout the UI and codebase because it remains the term practitioners and eQMS tooling use day to day — but be aware the current regulation text itself says "design and development file."

![DHF Dashboard](../images/screenshots/dhf-dashboard.png)
*The DHF Dashboard showing completeness metrics across 18 document types.*

## Core Concepts

In MEMO, a document is not a static file but a specialized **View** into the semantic model. As your SysML model evolves, your documents update automatically.

### 1. The 18 DHF Document Types
MEMO includes built-in templates for the 18 essential documents required by ISO 13485, ISO 14971, and IEC 62304.

| Group | Key Documents | Standards |
|---|---|---|
| **Risk** | RMP, Hazard Analysis (HAR), FMEA, FTA | ISO 14971 |
| **Design** | System Arch (SAD), Software Design (SDS), SOUP List | IEC 62304, ISO 13485 |
| **Traceability** | Requirements Traceability Matrix (RTM) | ISO 13485 |
| **Compliance** | Software Dev Plan (SDP), Usability (UER), Cybersecurity | IEC 62366, IEC 81001-5-1 |

### 2. Snapshots & Change Tracking
Regulatory standards require you to maintain a history of changes. 
- **Snapshot:** Captures the current state of a document as a baseline.
- **Diff:** Compares your current model against a previous snapshot to show additions, deletions, and modifications.
- **Redlining:** Automatically generates a "tracked changes" version of a document (HTML or DOCX).

## Workflow

### Documents and templates

The DHF explorer lists only documents that currently exist in the project
under `dhf/documents/`. Methodology bindings and template definitions do not
appear as documents.

Use **+ New Document** to create a document from a built-in meMO template, a
reusable project template, or a blank page. Project templates live separately
under `dhf/templates/`. Choose **Add new template** in the creation wizard to
save a reusable Markdown template there and create the first document from it.
Templates remain reusable and can create more than one document.

### Reviewing Status
Open **Sidebar › Model › Documents** to see the status of your entire file.
- **Complete:** All required sections have been populated with model data.
- **Partial:** Some required sections are empty or have validation errors.
- **Empty:** No model data has been allocated to this document type yet.

### Generating Documents
You can generate documents individually or as a "Review Packet."

**Using the UI:**
1. Click a document card in the DHF Dashboard.
2. Review the live preview.
3. Click **Export** and choose your format (HTML, DOCX, or PDF).

**Using the CLI:**
```bash
# Export one document, by the id the workbench shows, to Word or PDF
memo-architect export doc DOC-ICD-001 -f docx
memo-architect export doc DOC-ICD-001 -f pdf -o ./out

# Export the Risk Management Plan to Word
memo-architect export dhf --target rmp --format docx

# Generate a full review packet for a design review
memo-architect dhf review-packet --output ./v1-baseline
```

### Interfaces in a document

A `memo-query` block with `select: interfaces` puts a part's interfaces in any section of a document:

````markdown
```memo-query
select: interfaces
of: hardware::interfaceUnit
with: hardware::generator
ports: PhysicalPort
sections: overview, ports, port-details
```
````

`of` is the qualified id of a part and is the only key required. `with`, a second part, keeps only the ports that
connect to it; `ports` keeps the ports of a port type, or of a type that specializes it, and takes several types
separated by commas (`ports: DataPort, NetworkPort`); `limit` describes at most that many ports and says how many
more there are.

The section describes the part the way an architect explains one, in six sections:

| Section | What it says |
|---|---|
| `overview` | What the part is for (the ontology's `responsibility`, then its own description), what it is and where it sits, how many ports of which types, and the parts it connects to: those within what holds it, and those across that boundary. |
| `ports` | One table of its ports, grouped by type: each port's type, direction (left out when the type already says it, as "ROS publisher" does), what it carries, and what it connects to, with parts across the boundary marked (outside). |
| `port-details` | Each port in turn, under its type. A type group opens with the description of the port definition its ports share. A port gives its own description, what it carries and to whom ("It publishes **msgs/Status** to **monitor**"), what it and its item state on one line, the item's data elements, and its connections. |
| `connected-parts` | Each part at the other end, those within what holds this part first: what it is for, what it is, whether it is across the boundary, and the ports through which it meets this part. |
| `characteristics` | What the model states about the part, as a table: each property named in words, its value, and what the ontology says it means. |
| `gaps` | **Gaps in the model**: what the model does not yet say, such as a part's responsibility, a port's description, a port connected to nothing, or a value the port's type declares. Each gap is closed in the model, not in the document; once it is, it leaves the list. |

A description that many elements share word for word (generated text such as "observed in the live graph") is
not taken as the part's purpose: the overview says so, and the gap is listed.

**Choosing what is written.** `sections` lists the sections to write, comma-separated or in brackets, in the
order given (all six by default; the older name `open-items` still means `gaps`);
`group: none` lists the port descriptions without type groups, each saying its own type. A block with one section
writes no title of its own, so a document can hold one block per section under its own heading, with your text
between them. The older `display:` key is still read: `table` is the overview and the port list, `details` the rest.

Every description comes from the model: the element's `doc`, else its definition's. Change the model and the
document follows; there is nothing to edit in the generated text.

What a port carries and how it reads come from the ontology, not from Architect. The port's type declares the
items that move through it (`out item payload : MessagingMessage`) and the ones it only names
(`ref item topic : MessagingMessage`, which the port sets to a topic). `@MemoDirectionWords` on the type says how each
direction reads: a messaging publisher "publishes", a subscriber "subscribes to", and any other port "sends",
"receives" or "exchanges". A project's port definition inherits these, or states its own. A port whose type
declares no items shows no Carries column.

Where the model has no description of a part or port, the section says so in a short line and lists it under
Gaps in the model. The preview and the Interfaces page describe the first 150 ports and say how many more the export writes;
the export writes them all. It is read from the model each time the document is opened or exported, in the app and
by `memo-architect export`, and both write the same text. A part that is not
in the model is named as an error rather than drawn as an empty table.

**Views > Interfaces** writes such a document for you (**Create interface document**): one block per section,
under the headings Overview, Ports, Port descriptions, Connected parts, Characteristics and Gaps in the model, with a
Notes section for
your own text. Move, delete or write around any of them. **Copy as memo-query** copies the whole section as one
block, for a document you already have. Its documents are filed under **Interfaces**.

PDF from the command line needs a Chromium: Architect uses the one Playwright installed, its cache,
your Chrome, or the one `MEMO_CHROMIUM` names.

## Configuration

Control which documents are enabled and what standards they target in your `memo.dhf.yaml` file:

```yaml
# memo.dhf.yaml
organization: "Acme Medical"
phase: "Design & Development"
enabled_documents:
  - rmp
  - har
  - fmea
  - sad
default_format: "html"
```
