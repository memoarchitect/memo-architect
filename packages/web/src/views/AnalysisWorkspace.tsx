import { useEffect, useMemo, useState } from 'react';
import { alertDialog, askConfirm, askText } from '../components/AppDialogs';
import { useModelStore } from '../store/model-store';
import { useScopedModel } from '../store/scoped-model';
import { MemoBrandMark } from '../components/MemoBrandMark';
import {
    ensureJupyter, jupyterHeaders, jupyterIsManaged, jupyterNotebookLink, JupyterUnavailableError,
    type JupyterConnection,
} from '../analysis/jupyter-client';
import { ExplorerShell, NewButton } from '../components/ExplorerShell';
import { ExplorerActionRow, ExplorerCaption, ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerFolderRow } from '../components/ExplorerFolderRow';
import { usePlaceName } from '../navigation/place-name';
import { COLOR, FONT } from '../styles/tokens';

type Folder = { id: string; name: string };
type StarterTemplate = 'custom' | 'part-inventory' | 'requirements-review' | 'ownership-tree' | 'sysml-part-api';
type Notebook = { id: string; title: string; folderId: string; createdAt: number; template: StarterTemplate };
type AnalysisLibrary = { folders: Folder[]; notebooks: Notebook[] };

const STORAGE_KEY = 'memo.analysis.notebooks.v1';
const ROOT_FOLDER = 'root';

const DEFAULT_LIBRARY: AnalysisLibrary = {
    folders: [{ id: ROOT_FOLDER, name: 'Notebooks' }],
    notebooks: [],
};

function loadLibrary(): AnalysisLibrary {
    try {
        const value = localStorage.getItem(STORAGE_KEY);
        if (!value) return DEFAULT_LIBRARY;
        const parsed = JSON.parse(value) as AnalysisLibrary;
        if (!Array.isArray(parsed.folders) || !Array.isArray(parsed.notebooks)) return DEFAULT_LIBRARY;
        // A notebook saved under the SysML model starter's former id.
        const notebooks = parsed.notebooks.map(notebook => (notebook.template as string) === 'syside-part-api'
            ? { ...notebook, template: 'sysml-part-api' as const }
            : notebook);
        return { ...parsed, notebooks };
    } catch {
        return DEFAULT_LIBRARY;
    }
}

const STARTERS: { template: Exclude<StarterTemplate, 'custom'>; title: string; description: string; icon: string }[] = [
    { template: 'part-inventory', title: 'Part inventory', description: 'List part usages and their owners.', icon: '▦' },
    { template: 'requirements-review', title: 'Requirements review', description: 'List requirements and their declared text.', icon: '☑' },
    { template: 'ownership-tree', title: 'Ownership tree', description: 'Print the model hierarchy for review.', icon: '⌘' },
    { template: 'sysml-part-api', title: 'SysML v2 model API', description: 'Query PartUsage elements of the SysML v2 model, compiled by the model\'s selected compiler.', icon: '⌁' },
];

function templateCells(template: StarterTemplate): string[] {
    switch (template) {
        case 'part-inventory': return [
            '# Part inventory from the current MEMO model snapshot\n',
            "parts = [element for element in elements if 'part' in (element.get('kind', '') + ' ' + element.get('construct', '')).lower()]\n",
            "[(part.get('shortId'), part.get('name'), part.get('kind')) for part in parts[:100]]\n",
        ];
        case 'requirements-review': return [
            '# Requirements review from the current MEMO model snapshot\n',
            "requirements = [element for element in elements if 'requirement' in element.get('kind', '').lower()]\n",
            "[(requirement.get('shortId'), requirement.get('name'), requirement.get('documentation', ''))\n",
            ' for requirement in requirements[:100]]\n',
        ];
        case 'ownership-tree': return [
            '# Ownership/containment relationships in the current model\n',
            "ownership = [relationship for relationship in relationships\n",
            "             if any(term in relationship.get('type', '').lower() for term in ('contain', 'own', 'compose'))]\n",
            "[(relationship.get('sourceId'), relationship.get('targetId'), relationship.get('type'))\n",
            ' for relationship in ownership[:100]]\n',
        ];
        case 'sysml-part-api': return [
            "# The SysML v2 model, compiled by the project's selected compiler (toolchain.compiler)\n",
            'import sys\n',
            'from pathlib import Path\n',
            '\n',
            "# memo_model.py sits in the project's analysis/ folder, above this notebook.\n",
            "sys.path.insert(0, str(next(d for d in (Path.cwd(), *Path.cwd().parents) if (d / 'memo_model.py').is_file())))\n",
            'import memo_model\n',
            '\n',
            'sysml_model = memo_model.load()\n',
            "part_usages = sysml_model.elements('PartUsage')\n",
            "print(f'{len(sysml_model.documents)} documents compiled by {sysml_model.compiler}: {len(part_usages)} PartUsage elements')\n",
            '[(part.name, part.owner.name if part.owner else None) for part in part_usages[:100]]\n',
        ];
        default: return [
            '# Query the current MEMO model snapshot\n',
            "[(element.get('shortId'), element.get('name'), element.get('kind')) for element in elements[:100]]\n",
        ];
    }
}

function notebookDocument(title: string, template: StarterTemplate, modelSnapshot: unknown) {
    const bytes = new TextEncoder().encode(JSON.stringify(modelSnapshot));
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    const snapshotBase64 = btoa(binary);
    return {
        nbformat: 4,
        nbformat_minor: 5,
        metadata: {
            kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
            language_info: { name: 'python', version: '3.12' },
        },
        cells: [
            {
                cell_type: 'markdown', metadata: {}, source: [
                    `# ${title}\n`,
                    '\n',
                    'This live notebook was generated by MEMO Architect with a snapshot of the currently loaded model. The starter cells require only Python and run without a commercial license.\n',
                    '\n',
                    "> For the SysML v2 model itself, as the project's selected compiler builds it, start from the SysML v2 model API template (`analysis/memo_model.py`).\n",
                ],
            },
            {
                cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: [
                    'import base64\n',
                    'import json\n',
                    '\n',
                    `model = json.loads(base64.b64decode('${snapshotBase64}').decode('utf-8'))\n`,
                    "elements = list(model.get('elements', {}).values())\n",
                    "relationships = list(model.get('relationships', []))\n",
                    "print(f'Loaded {len(elements)} elements and {len(relationships)} relationships')\n",
                ],
            },
            { cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: templateCells(template) },
        ],
    };
}

function notebookFileName(notebook: Notebook): string {
    return `${notebook.title.replace(/[^a-z0-9_-]+/gi, '-') || 'memo-analysis'}.ipynb`;
}

async function saveLiveNotebook(connection: JupyterConnection, notebook: Notebook, modelSnapshot: unknown) {
    const name = notebookFileName(notebook);
    const content = notebookDocument(notebook.title, notebook.template ?? 'custom', modelSnapshot);
    const response = await fetch(`${connection.url}/api/contents/${encodeURIComponent(name)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', ...jupyterHeaders(connection) },
        body: JSON.stringify({ type: 'notebook', format: 'json', content }),
    });
    if (!response.ok) throw new JupyterUnavailableError(`JupyterLab is not available at ${connection.url}.`, 'unreachable');
}

async function liveNotebookExists(connection: JupyterConnection, notebook: Notebook): Promise<boolean> {
    const response = await fetch(`${connection.url}/api/contents/${encodeURIComponent(notebookFileName(notebook))}?content=0`, {
        headers: jupyterHeaders(connection),
    });
    if (response.status === 404) return false;
    if (!response.ok) throw new JupyterUnavailableError(`JupyterLab is not available at ${connection.url}.`, 'unreachable');
    return true;
}

/** Make sure the notebook exists in the live Jupyter, starting Jupyter first when Architect can. */
async function prepareLiveNotebook(notebook: Notebook, modelSnapshot: unknown, create: boolean): Promise<JupyterConnection> {
    const connection = await ensureJupyter();
    if (create || !(await liveNotebookExists(connection, notebook))) await saveLiveNotebook(connection, notebook, modelSnapshot);
    return connection;
}

/**
 * Notebook management stays client-side until a project exposes a notebook
 * filesystem. Export is explicit: it produces a portable .ipynb over a
 * snapshot of the loaded model, or over the SysML v2 model the project's
 * selected compiler builds (`analysis/memo_model.py`). It never writes to the
 * model unless a notebook author deliberately adds such a cell.
 */
export function AnalysisWorkspace() {
    const place = usePlaceName('Analysis');
    const model = useScopedModel();
    const [library, setLibrary] = useState<AnalysisLibrary>(loadLibrary);
    const [selectedFolder, setSelectedFolder] = useState(ROOT_FOLDER);
    const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(
        () => loadLibrary().notebooks.at(-1)?.id ?? null,
    );
    const [liveError, setLiveError] = useState<{ message: string; kind: JupyterUnavailableError['kind'] } | null>(null);
    const [connection, setConnection] = useState<JupyterConnection | null>(null);
    const [liveReadyId, setLiveReadyId] = useState<string | null>(null);

    useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(library)); }, [library]);

    const visibleNotebooks = useMemo(
        () => library.notebooks.filter(notebook => notebook.folderId === selectedFolder),
        [library.notebooks, selectedFolder],
    );
    const selectedNotebook = library.notebooks.find(notebook => notebook.id === selectedNotebookId) ?? null;

    function issueOf(error: unknown) {
        return {
            message: error instanceof Error ? error.message : 'JupyterLab is not available.',
            kind: error instanceof JupyterUnavailableError ? error.kind : 'unreachable' as const,
        };
    }

    // Opening the view starts Jupyter, when Architect can, before any notebook is chosen.
    useEffect(() => {
        void ensureJupyter().then(setConnection).catch(error => setLiveError(issueOf(error)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    function connectNotebook(notebook: Notebook, create: boolean) {
        setLiveReadyId(null);
        setLiveError(null);
        void prepareLiveNotebook(notebook, model, create)
            .then(ready => { setConnection(ready); setLiveReadyId(notebook.id); })
            .catch(error => setLiveError(issueOf(error)));
    }

    useEffect(() => {
        if (selectedNotebook) connectNotebook(selectedNotebook, false);
    // Save once per notebook selection. Model updates must not create a
    // save/rebuild loop through the project file watcher.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedNotebookId]);

    async function addFolder() {
        const name = await askText('Folder name');
        if (!name?.trim()) return;
        const folder: Folder = { id: `folder-${crypto.randomUUID()}`, name: name.trim() };
        setLibrary(current => ({ ...current, folders: [...current.folders, folder] }));
        setSelectedFolder(folder.id);
    }

    async function addNotebook(template: StarterTemplate = 'custom', suggestedTitle = 'Model analysis', askForTitle = true) {
        const enteredTitle = askForTitle ? await askText('Notebook title', suggestedTitle) : suggestedTitle;
        if (!enteredTitle?.trim()) return;
        const title = enteredTitle.trim();
        const duplicateCount = library.notebooks.filter(notebook => notebook.title === title).length;
        const uniqueTitle = duplicateCount ? `${title} ${duplicateCount + 1}` : title;
        const notebook: Notebook = {
            id: `notebook-${crypto.randomUUID()}`,
            title: uniqueTitle,
            folderId: selectedFolder,
            createdAt: Date.now(),
            template,
        };
        setLibrary(current => ({ ...current, notebooks: [...current.notebooks, notebook] }));
        setSelectedNotebookId(notebook.id);
        connectNotebook(notebook, true);
    }

    function retryLiveNotebook() {
        if (selectedNotebook) connectNotebook(selectedNotebook, false);
    }

    const buttonStyle: React.CSSProperties = {
        border: '1px solid #BFE6D9', background: '#F2FCF8', color: '#176B55', borderRadius: 6,
        padding: '7px 10px', cursor: 'pointer', fontSize: 12, fontWeight: 600,
    };

    return (
        <div className="flex flex-1 overflow-hidden" style={{ background: '#F7F7F5' }}>
            <ExplorerShell title={place} label="Jupyter notebooks" actions={<NewButton label="New folder" onClick={addFolder} />}>
                <div style={{ padding: '0 16px 16px' }}>
                <div style={{ fontSize: 12, color: '#71889A', margin: '0 0 14px' }}>{jupyterIsManaged() ? (liveError ? 'JupyterLab unavailable' : connection ? 'JupyterLab running' : 'Starting JupyterLab…') : 'Python analysis workspace'}</div>
                <div role="tree" aria-label="Notebook folders" style={{ margin: '0 -16px 14px' }}>
                    {library.folders.map(folder => {
                        const open = selectedFolder === folder.id;
                        return (
                            <div key={folder.id}>
                                <ExplorerFolderRow
                                    id={folder.id}
                                    label={folder.name}
                                    count={library.notebooks.filter(notebook => notebook.folderId === folder.id).length}
                                    expanded={open}
                                    onToggle={() => setSelectedFolder(folder.id)}
                                />
                                {open && visibleNotebooks.map(notebook => (
                                    <ExplorerTreeRow
                                        key={notebook.id}
                                        id={notebook.id}
                                        label={notebook.title}
                                        depth={1}
                                        hasChildren={false}
                                        expanded={false}
                                        selected={selectedNotebookId === notebook.id}
                                        onClick={() => setSelectedNotebookId(notebook.id)}
                                    />
                                ))}
                                {open && visibleNotebooks.length === 0 && <div style={{ color: COLOR.faint, fontSize: FONT.xs, padding: '4px 8px 4px 40px' }}>No notebooks in this folder yet.</div>}
                                {open && <ExplorerActionRow label="New notebook" depth={1} onClick={() => addNotebook()} />}
                            </div>
                        );
                    })}
                    <ExplorerCaption label="Starter examples" />
                    {STARTERS.map(starter => (
                        <ExplorerTreeRow
                            key={starter.template}
                            id={`starter:${starter.template}`}
                            label={starter.title}
                            title={starter.description}
                            depth={0}
                            hasChildren={false}
                            expanded={false}
                            selected={false}
                            icon={<span aria-hidden="true" style={{ color: COLOR.accentDark, width: 14, textAlign: 'center' }}>{starter.icon}</span>}
                            onClick={() => addNotebook(starter.template, starter.title, false)}
                        />
                    ))}
                </div>
                </div>
            </ExplorerShell>

            <main style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: '32px clamp(24px, 5vw, 72px)' }}>
                <div style={{ maxWidth: 960 }}>
                    <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 20, marginBottom: 26 }}>
                        <div>
                            <div style={{ color: '#2D8D70', fontSize: 12, fontWeight: 700, letterSpacing: '.08em' }}>Model analysis</div>
                            <h1 style={{ color: '#173B4E', fontSize: 28, margin: '6px 0 8px' }}>Analysis</h1>
                            <p style={{ color: '#587487', margin: 0, lineHeight: 1.55, maxWidth: 620 }}>Create live Jupyter notebooks that query the currently loaded MEMO model with Python. The SysML v2 model API template reads the model its selected compiler builds.</p>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}><MemoBrandMark size={118} /><button onClick={() => addNotebook()} style={{ ...buttonStyle, whiteSpace: 'nowrap' }}>+ New notebook</button></div>
                    </div>

                    <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, marginBottom: 24 }}>
                        {[
                            ['Elements', Object.keys(model?.elements ?? {}).length],
                            ['Relationships', model?.relationships?.length ?? 0],
                            ['Kernel', 'Python 3.12'],
                        ].map(([label, value]) => <div key={String(label)} style={{ background: '#FFF', border: '1px solid #D9E6E9', borderRadius: 10, padding: '15px 17px' }}><div style={{ color: '#7892A1', fontSize: 11, fontWeight: 700, letterSpacing: '.06em' }}>{label}</div><div style={{ color: '#173B4E', fontSize: 20, fontWeight: 700, marginTop: 5 }}>{value}</div></div>)}
                    </section>

                    <section style={{ marginBottom: 24 }}>
                        <div style={{ color: '#587487', fontSize: 12, fontWeight: 700, letterSpacing: '.06em', marginBottom: 9 }}>Starter notebooks</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                            {STARTERS.map(starter => <button key={starter.template} onClick={() => addNotebook(starter.template, starter.title, false)} style={{ textAlign: 'left', background: '#FFF', border: '1px solid #D9E6E9', borderRadius: 10, padding: 16, cursor: 'pointer', color: '#173B4E' }}>
                                <div style={{ fontSize: 20, color: '#2D8D70', marginBottom: 8 }}>{starter.icon}</div>
                                <div style={{ fontWeight: 700, fontSize: 14 }}>{starter.title}</div>
                                <div style={{ color: '#7892A1', fontSize: 12, lineHeight: 1.45, marginTop: 4 }}>{starter.description}</div>
                            </button>)}
                        </div>
                    </section>

                    <section style={{ background: '#FFF', border: '1px solid #D9E6E9', borderRadius: 10, padding: 20 }}>
                        {selectedNotebook ? <>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'center' }}><div><h2 style={{ margin: 0, color: '#173B4E', fontSize: 18 }}>{selectedNotebook.title}</h2><div style={{ color: '#7892A1', fontSize: 12, marginTop: 5 }}>{liveReadyId === selectedNotebook.id ? 'Saved and ready in local JupyterLab' : jupyterIsManaged() ? 'Starting JupyterLab and preparing the notebook…' : 'Preparing live notebook…'}</div></div>{liveReadyId === selectedNotebook.id ? <a href={jupyterNotebookLink(connection!, notebookFileName(selectedNotebook))} target="_blank" rel="noopener noreferrer" style={{ ...buttonStyle, textDecoration: 'none' }}>▶ Open live JupyterLab</a> : <button disabled style={{ ...buttonStyle, opacity: .55, cursor: 'wait' }}>Preparing…</button>}</div>
                            {liveError && <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 7, background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400E', fontSize: 12, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>
                                {jupyterIsManaged()
                                    ? <><strong>{liveError.kind === 'not-installed' ? 'JupyterLab is not installed.' : 'Architect could not start JupyterLab.'}</strong> {liveError.message}</>
                                    : <><strong>Start JupyterLab first.</strong> This viewer cannot start it. From the model’s <code style={{ padding: '1px 4px', borderRadius: 3, background: '#FEF3C7' }}>analysis</code> folder, run <code style={{ padding: '1px 4px', borderRadius: 3, background: '#FEF3C7' }}>jupyter lab --port 8888</code>, then return here and retry.</>}
                                <button onClick={retryLiveNotebook} style={{ marginLeft: 8, border: 'none', background: 'none', color: '#176B55', fontWeight: 700, cursor: 'pointer' }}>Retry connection</button></div>}
                            <pre style={{ whiteSpace: 'pre-wrap', margin: '18px 0 0', padding: 14, borderRadius: 7, background: '#102A3A', color: '#BDEFE1', fontSize: 12, lineHeight: 1.55 }}>{`elements = list(model.get('elements', {}).values())\nparts = [e for e in elements if 'part' in (e.get('kind', '') + ' ' + e.get('construct', '')).lower()]\n[(p.get('shortId'), p.get('name'), p.get('kind')) for p in parts[:100]]`}</pre>
                        </> : <div style={{ color: '#587487', lineHeight: 1.6 }}><strong style={{ color: '#173B4E' }}>Start an analysis notebook.</strong><br />Choose a starter to create it instantly, then open it in live JupyterLab.</div>}
                    </section>
                </div>
            </main>
        </div>
    );
}
