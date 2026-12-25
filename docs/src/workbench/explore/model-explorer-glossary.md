<div class="memo-page-head" markdown><span class="memo-tile-icon" style="background:#5F8A00"><svg viewBox="0 0 24 24"><path d="M3 6h6v4H3zM15 4h6v4h-6zM15 16h6v4h-6z"/><path d="M9 8h3v10h3M12 6h3"/></svg></span><h1>Model Explorer &amp; Glossary <span class="memo-route-pill">/catalog</span> <span class="memo-route-pill">/glossary</span></h1></div>

**Model Explorer** is the complete, filterable inventory of every compiled SysML v2 element in your project. **Glossary & Acronyms** extracts every domain term, acronym, and definition into one shared reference page.

## Model Explorer

![Model Explorer](../../images/screenshots/explore-model-explorer.png)

### How It Works

- Elements are grouped automatically by **layer** (Operational Analysis, Requirements, Functional Analysis, Logical Architecture, Implementation, Realization, Assurance, Vocabulary) and **ontology kind**.
- Filter by **Architecture**, **Assurance**, **Vocabulary**, **Selector**, **technology**, or free-text search.
- Click **Open** on any kind card (for example `Requirement` or `Logical component`) to inspect every element of that kind, its ID, description, and relationships.

---

## Glossary & Acronyms

![Glossary & Acronyms](../../images/screenshots/glossary.png)

### How It Works

- Automatically aggregates ubiquitous language terms and acronyms from the live compiled model—no separate wiki or spreadsheet to keep in sync.
- Switch between **Glossary** and **Acronyms**, filter alphabetically (`A`–`Z`) or by **layer**, search across terms and definitions, or click **Copy as Markdown** to paste the glossary straight into a DHF document.
- AI assistants can query the exact same index over MCP via `memo_domain_glossary`.
