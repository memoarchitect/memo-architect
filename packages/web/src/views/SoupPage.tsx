// ─── SOUP ────────────────────────────────────────────────────────────────────
//
// Two places on one page:
//   - SOUP library: every SOUP item on the left, its details, version cards (shipped status, releases,
//     supplier defects) and "Used by" links on the right.
//   - SOUP in a system: one system and one release, four summary numbers at the top, and three ways in:
//     By SOUP (shipped version, requirements, tests, evidence, and risk in that system),
//     By requirement, and DHF documents.
//
// Computed in lib/soup-page.ts, reusing release and design-history logic.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { useModelStore, type ActiveView } from '../store/model-store';
import { useNavigation } from '../navigation/use-navigation';
import { readReleaseDhf, requestReleaseDhf } from '../store/ws-client';
import { ShownSystem } from '../components/ShownSystem';
import { SearchField, Segmented } from '../components/ui/Controls';
import { TileList, ViewSwitch } from '../components/TileViews';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { DataSheet, FilterToolbar, type SheetColumn } from '../components/ui-core';
import { DocumentSheetReader, type SheetDocumentMeta } from './DocumentSheetReader';
import { attributeLabel } from '../lib/ontology-labels';
import type { DocumentRow, DocumentState, ReleaseDhf } from '../lib/design-history-view';
import { isReleased, type ReleaseRecordRow } from '../lib/releases-view';
import {
    filterSoupLibrary,
    soupForSystem,
    soupLibrary,
    type SoupCall,
    type SoupEntry,
    type SoupFunction,
    type SoupPageData,
    type SoupRequirement,
    type SoupSystemItem,
    type SoupSystemView,
} from '../lib/soup-page';
import { SOUP_KIND, type SoupLink } from '../lib/soup-view';
import { NewElementForm } from './NewElementForm';
import { PageEmpty } from '../components/ui/PageFrame';
import { COLOR } from '../styles/tokens';
import './design-history.css';
import './soup-page.css';

type SoupTab = NonNullable<Extract<ActiveView, { type: 'soup' }>['tab']>;
type SystemSection = NonNullable<Extract<ActiveView, { type: 'soup' }>['section']>;

const TOP_TABS: readonly { value: SoupTab; label: string; title: string }[] = [
    { value: 'library', label: 'SOUP library', title: 'Every SOUP item, its versions, and supplier defects' },
    { value: 'system', label: 'SOUP in a system', title: 'One system and one release: versions, verification, risk and DHF documents' },
];

const SYSTEM_SECTIONS: readonly { value: SystemSection; label: string; title: string }[] = [
    { value: 'by-soup', label: 'By SOUP', title: 'Each SOUP, its shipped version, requirements, tests, evidence, and risk (IEC 62304 §8.1.2)' },
    { value: 'by-requirement', label: 'SOUP requirements', title: 'Each SOUP functional, performance, and hardware/software requirement (IEC 62304 §5.3.3)' },
    { value: 'defects', label: 'SOUP defects', title: 'Published supplier anomalies and defect evaluations (IEC 62304 §7.1.3, §8.1.2)' },
    { value: 'traceability', label: 'Traceability', title: 'SOUP requirement → SOUP component → SOUP API / function → unit & verification tests (IEC 62304 §5.3.3, §5.5.5, §5.6)' },
    { value: 'risk', label: 'Risk & segregation', title: 'Safety classification, integration/segregation, failure modes, risk controls and acceptance (IEC 62304 §5.3.5, §7.1.2, §7.1.3)' },
    { value: 'dhf', label: 'DHF documents', title: 'The SOUP documents in this system’s design history (IEC 62304 §8.1)' },
];

const DOC_STATE: Record<DocumentState, string> = {
    recorded: 'Recorded',
    built: 'Built by MEMO',
    buildable: 'Not built yet',
    missing: 'No revision yet',
};

const releaseOptionLabel = (record: ReleaseRecordRow) => [
    record.label,
    record.revision && `rev ${record.revision}`,
    !isReleased(record) && (record.status || 'in preparation'),
].filter(Boolean).join(' · ');

export function SoupPage({
    tab = 'library',
    initialSystem,
    initialItem,
    initialSection,
}: {
    tab?: SoupTab;
    initialSystem?: string;
    initialItem?: string;
    initialSection?: SystemSection;
}) {
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const { show } = useNavigation();
    const data = useMemo(() => (model ? soupLibrary(model) : null), [model]);

    const [selectedItemId, setSelectedItemId] = useState<string | null>(initialItem ?? null);
    const [systemId, setSystemId] = useState<string | null>(initialSystem ?? null);
    const [releaseId, setReleaseId] = useState<string | null>(null);
    const [section, setSection] = useState<SystemSection>(initialSection ?? 'by-soup');
    const [focusedSoupId, setFocusedSoupId] = useState<string | null>(initialItem ?? null);
    const [openDoc, setOpenDoc] = useState<{ meta: SheetDocumentMeta; content?: string } | null>(null);
    const connected = useModelStore(s => s.connected);
    /** The new-SOUP form is open: the one form every "+ <kind>" opens, held to the ontology's SOUP kind. */
    const [adding, setAdding] = useState(false);
    const [addingVersion, setAddingVersion] = useState(false);

    const systemScope = useSystemScopedElements({
        scope: 'sos-and-system',
        systemId: systemId ?? undefined,
        onSystem: id => { setSystemId(id); setReleaseId(null); setFocusedSoupId(null); },
    });

    useEffect(() => {
        if (initialSystem) {
            setSystemId(initialSystem);
            setReleaseId(null);
        }
    }, [initialSystem]);
    useEffect(() => {
        if (initialItem) {
            setSelectedItemId(initialItem);
            setFocusedSoupId(initialItem);
        }
    }, [initialItem]);
    useEffect(() => {
        if (initialSection) setSection(initialSection);
    }, [initialSection]);

    if (!model || !data) return <div style={{ padding: 40, color: COLOR.muted }}>Loading the model…</div>;

    const concreteIds = new Set(systemScope.choices.map(c => c.value));
    const scopedSystems = concreteIds.size > 0
        ? data.systems.filter(s => concreteIds.has(s.id))
        : data.systems;
    const effectiveSystems = scopedSystems.length > 0 ? scopedSystems : data.systems;
    const scopedData: SoupPageData = effectiveSystems === data.systems ? data : { ...data, systems: effectiveSystems };

    const activeSystemId =
        effectiveSystems.find(s => s.id === systemId)?.id
        ?? effectiveSystems.find(s => s.id === systemScope.systemId && (s.soupCount > 0 || s.releases.length > 0))?.id
        ?? effectiveSystems.find(s => s.soupCount > 0 && s.releases.length > 0)?.id
        ?? effectiveSystems.find(s => s.soupCount > 0)?.id
        ?? effectiveSystems.find(s => s.releases.length > 0)?.id
        ?? effectiveSystems[0]?.id
        ?? null;

    const openInSystem = (targetSystemId: string, soupId: string) => {
        setSystemId(targetSystemId);
        setReleaseId(null);
        setFocusedSoupId(soupId);
        setSection('by-soup');
        show({ type: 'soup', tab: 'system', system: targetSystemId, item: soupId, section: 'by-soup' });
    };

    if (openDoc) {
        return (
            <div className="soup-shell" data-testid="soup-page">
                <DocumentSheetReader
                    meta={openDoc.meta}
                    content={openDoc.content}
                    backLabel="Back to SOUP DHF documents"
                    onBack={() => setOpenDoc(null)}
                    testId="soup-document-reader"
                />
            </div>
        );
    }

    return (
        <div className="soup-shell" data-testid="soup-page">
            <ShownSystem id={tab === 'system' ? activeSystemId : null} />
            <div className="soup-top">
                <h1>SOUP</h1>
                <Segmented
                    label="SOUP view"
                    options={TOP_TABS}
                    value={tab}
                    onChange={next => show({ type: 'soup', ...(next === 'library' ? {} : { tab: next }) })}
                />
                <button type="button" className="ui-pill soup-add" disabled={!connected || !model || adding} onClick={() => { setAdding(true); setAddingVersion(false); }}
                    title={connected ? 'Declare a SOUP item in the model' : 'Connect to the project to add SOUP'}>Add SOUP</button>
                <button type="button" className="ui-pill soup-add" disabled={!connected || !model || addingVersion} onClick={() => { setAddingVersion(true); setAdding(false); }}
                    title={connected ? 'Declare a SOUP version record in the model' : 'Connect to the project to add a SOUP version'}>Add SOUP version</button>
            </div>
            {adding && model && (
                <div className="soup-adding">
                    <NewElementForm model={model} kinds={[SOUP_KIND]} addLabel="Add SOUP" inside={workspace ?? undefined} initiallyOpen
                        onCreated={id => { setAdding(false); setSelectedItemId(id); show({ type: 'soup', item: id }); }} onCancel={() => setAdding(false)} />
                </div>
            )}
            {addingVersion && model && (
                <div className="soup-adding">
                    <NewElementForm model={model} kinds={['SOUPVersion']} addLabel="Add SOUP version" inside={workspace ?? undefined} initiallyOpen
                        onCreated={() => { setAddingVersion(false); }} onCancel={() => setAddingVersion(false)} />
                </div>
            )}

            {data.entries.length === 0 ? (
                <div style={{ padding: '28px 36px' }}>
                    <PageEmpty title="The model has no SOUP yet"
                        text="SOUP is software of unknown provenance: a library or component the device uses but did not develop. Add each one with Add SOUP, then link the software that depends on it." />
                </div>
            ) : tab === 'library' ? (
                <SoupLibraryPane
                    entries={data.entries}
                    selectedId={selectedItemId}
                    onSelect={setSelectedItemId}
                    onOpenInSystem={openInSystem}
                />
            ) : (
                <SoupSystemPane
                    data={scopedData}
                    systemId={activeSystemId}
                    releaseId={releaseId}
                    section={section}
                    focusedSoupId={focusedSoupId}
                    onSystemChange={next => { systemScope.setSystem(next); }}
                    onReleaseChange={next => setReleaseId(next)}
                    onSectionChange={setSection}
                    onOpenDoc={setOpenDoc}
                />
            )}
        </div>
    );
}

// ─── Place 1: SOUP library ───────────────────────────────────────────────────

function SoupLibraryPane({
    entries,
    selectedId,
    onSelect,
    onOpenInSystem,
}: {
    entries: SoupEntry[];
    selectedId: string | null;
    onSelect: (id: string) => void;
    onOpenInSystem: (systemId: string, soupId: string) => void;
}) {
    const [search, setSearch] = useState('');
    const [viewMode, setViewMode] = useState<'tiles' | 'table' | 'explorer' | 'diagram'>('explorer');
    const filtered = useMemo(() => filterSoupLibrary(entries, search), [entries, search]);
    const selected = filtered.find(e => e.id === selectedId) ?? filtered[0] ?? null;

    const openDetail = (id: string) => {
        onSelect(id);
        setViewMode('explorer');
    };

    const treeBranches: DecompositionNode[] = useMemo(() => filtered.map(entry => ({
        id: entry.id,
        label: entry.name,
        meta: [
            entry.ref,
            `${entry.versions.length} version${entry.versions.length === 1 ? '' : 's'}`,
            entry.systems.length ? `${entry.systems.length} system${entry.systems.length === 1 ? '' : 's'}` : 'unused',
        ].filter((v): v is string => Boolean(v)),
        children: entry.versions.map(v => ({
            id: v.id,
            label: v.revision,
            meta: [
                v.shipped ? 'Shipped' : 'Not shipped',
                v.defects.length ? `${v.defects.length} defect${v.defects.length === 1 ? '' : 's'}` : undefined,
            ].filter((x): x is string => Boolean(x)),
        })),
    })), [filtered]);

    const libraryColumns = useMemo<SheetColumn<SoupEntry>[]>(() => [
        { id: 'name', label: 'SOUP', value: entry => entry.name },
        { id: 'ref', label: 'ID', value: entry => entry.ref ?? '—' },
        { id: 'versions', label: 'Versions', value: entry => entry.versions.map(v => v.revision).join(', ') || 'None' },
        { id: 'shipped', label: 'Shipped', align: 'right', value: entry => entry.versions.filter(v => v.shipped).length },
        { id: 'systems', label: 'Used by systems', value: entry => entry.systems.map(s => s.name).join(', ') || 'Unused' },
    ], []);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }} data-testid="soup-library">
            <div style={{ padding: '10px 18px', borderBottom: '1px solid var(--color-border, #e2e8f0)', background: 'var(--color-surface, #fff)' }}>
                <FilterToolbar
                    label="SOUP library filters"
                    search={{ value: search, onChange: setSearch, placeholder: 'Find SOUP, version, supplier…' }}
                    end={
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                            <span className="soup-list-count" style={{ margin: 0 }}>
                                {filtered.length === entries.length
                                    ? `${entries.length} SOUP item${entries.length === 1 ? '' : 's'}`
                                    : `${filtered.length} of ${entries.length} SOUP items`}
                            </span>
                            <ViewSwitch
                                views={['tiles', 'table', 'explorer', 'diagram'] as const}
                                labels={{ tiles: 'Tiles', table: 'Table', explorer: 'Detailed', diagram: 'Tree' }}
                                value={viewMode}
                                onChange={setViewMode}
                            />
                        </div>
                    }
                />
            </div>

            {viewMode === 'explorer' ? (
                <div className="soup-library" style={{ flex: 1, minHeight: 0 }}>
                    <aside className="soup-list-pane" aria-label="SOUP items">
                        <div className="soup-list-items">
                            {filtered.length === 0 ? (
                                <p className="dh-muted" style={{ padding: '12px 8px' }}>No SOUP matches that search.</p>
                            ) : filtered.map(entry => {
                                const active = selected?.id === entry.id;
                                const shippedCount = entry.versions.filter(v => v.shipped).length;
                                return (
                                    <button
                                        key={entry.id}
                                        type="button"
                                        data-testid="soup-library-item"
                                        className={active ? 'soup-list-row soup-list-row--active' : 'soup-list-row'}
                                        aria-current={active ? 'true' : undefined}
                                        onClick={() => onSelect(entry.id)}
                                    >
                                        <div className="soup-list-row-head">
                                            <span className="soup-list-row-name">{entry.name}</span>
                                            {entry.ref && <span className="soup-code">{entry.ref}</span>}
                                        </div>
                                        <div className="soup-list-row-meta">
                                            <span>{entry.versions.length} version{entry.versions.length === 1 ? '' : 's'}</span>
                                            {shippedCount > 0 && <span>· {shippedCount} shipped</span>}
                                            <span>· {entry.systems.length === 0 ? 'unused' : `${entry.systems.length} system${entry.systems.length === 1 ? '' : 's'}`}</span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </aside>

                    <section className="soup-detail-pane" aria-label="SOUP details">
                        {!selected ? (
                            <p className="dh-muted">Select a SOUP item on the left to inspect its details and versions.</p>
                        ) : (
                            <SoupLibraryDetail entry={selected} onOpenInSystem={onOpenInSystem} />
                        )}
                    </section>
                </div>
            ) : (
                <div style={{ flex: 1, overflow: 'auto', padding: '18px 24px' }}>
                    {filtered.length === 0 ? (
                        <p className="dh-muted">No SOUP matches that search.</p>
                    ) : viewMode === 'tiles' ? (
                        <TileList
                            view="tiles"
                            label="SOUP library"
                            columns={['SOUP', 'Versions']}
                            glyph={GLYPHS.element}
                            items={filtered.map(entry => {
                                const shippedCount = entry.versions.filter(v => v.shipped).length;
                                const meta = [
                                    entry.ref,
                                    `${entry.versions.length} version${entry.versions.length === 1 ? '' : 's'}`,
                                    shippedCount ? `${shippedCount} shipped` : undefined,
                                    entry.systems.length ? `${entry.systems.length} system${entry.systems.length === 1 ? '' : 's'}` : 'unused',
                                ].filter(Boolean).join(' · ');
                                return {
                                    id: entry.id,
                                    title: entry.name,
                                    meta,
                                    glyph: GLYPHS.element,
                                    cells: [entry.name, String(entry.versions.length)],
                                    onOpen: () => openDetail(entry.id),
                                };
                            })}
                        />
                    ) : viewMode === 'table' ? (
                        <DataSheet
                            label="SOUP library"
                            columns={libraryColumns}
                            rows={filtered}
                            rowId={entry => entry.id}
                            onOpen={entry => openDetail(entry.id)}
                            exportName="soup-library"
                        />
                    ) : (
                        <DecompositionTree
                            fit
                            rootLabel="SOUP library"
                            branches={treeBranches}
                            onSelect={id => {
                                const parent = filtered.find(e => e.id === id || e.versions.some(v => v.id === id));
                                if (parent) openDetail(parent.id);
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

function SoupLibraryDetail({
    entry,
    onOpenInSystem,
}: {
    entry: SoupEntry;
    onOpenInSystem: (systemId: string, soupId: string) => void;
}) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const { show } = useNavigation();
    const [addingVersion, setAddingVersion] = useState(false);
    const inspect = useModelStore(s => s.inspectElement);

    return (
        <div className="soup-detail-inner" data-testid="soup-detail">
            <div className="soup-detail-header">
                <div>
                    <div className="soup-detail-title">
                        <h2>{entry.name}</h2>
                        {entry.ref && <span className="soup-code">{entry.ref}</span>}
                        {entry.libraryName && <code className="soup-code">{entry.libraryName}</code>}
                    </div>
                    {entry.description && <p className="soup-detail-desc">{entry.description}</p>}
                </div>
                <button type="button" className="dh-button" onClick={() => inspect(entry.id)}>Properties</button>
            </div>

            {entry.facts.length > 0 && (
                <div>
                    <h3 className="soup-section-title">Details</h3>
                    <dl className="soup-facts-grid">
                        {entry.facts.map(fact => (
                            <div key={fact.label} className={fact.value.length > 80 ? 'soup-fact--wide' : undefined}>
                                <dt>{fact.label}</dt>
                                <dd>{fact.value}</dd>
                            </div>
                        ))}
                    </dl>
                </div>
            )}

            <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 8 }}>
                    <h3 className="soup-section-title" style={{ margin: 0 }}>Versions ({entry.versions.length})</h3>
                    {connected && model && !addingVersion && (
                        <button type="button" className="ui-pill" onClick={() => setAddingVersion(true)}>+ Add SOUP version</button>
                    )}
                </div>
                {addingVersion && model && (
                    <div className="soup-adding" style={{ marginBottom: 12 }}>
                        <NewElementForm model={model} kinds={['SOUPVersion']} addLabel="Add SOUP version" inside={entry.id} initiallyOpen
                            onCreated={() => setAddingVersion(false)} onCancel={() => setAddingVersion(false)} />
                    </div>
                )}
                {entry.versions.length === 0 ? (
                    <p className="dh-muted">No version is recorded for this SOUP yet.</p>
                ) : (
                    <div data-testid="soup-versions">
                        <TileList
                            view="tiles"
                            label="Versions"
                            columns={['Version', 'Status']}
                            glyph={GLYPHS.element}
                            items={entry.versions.map(version => {
                                const hasDraftRelease = !version.shipped && version.releases.length > 0;
                                const statusLabel = version.shipped ? 'Shipped' : hasDraftRelease ? 'In preparation' : 'Not in a release';
                                const defectLabel = version.defects.length === 0
                                    ? 'No defects'
                                    : `${version.defects.length} defect${version.defects.length === 1 ? '' : 's'}`;
                                const callLabel = version.calls.length === 0
                                    ? undefined
                                    : `${version.calls.length} API call${version.calls.length === 1 ? '' : 's'}`;
                                const releaseLabel = version.releases.length === 0
                                    ? undefined
                                    : version.releases.map(r => r.name).join(', ');
                                return {
                                    id: version.id,
                                    title: version.revision,
                                    meta: [statusLabel, defectLabel, callLabel, releaseLabel].filter(Boolean).join(' · '),
                                    onOpen: () => show({ type: 'element-detail', elementId: version.id }),
                                };
                            })}
                        />
                    </div>
                )}
            </div>

            <div>
                <h3 className="soup-section-title">Used by</h3>
                {entry.systems.length === 0 ? (
                    <p className="dh-muted">Not used by any system yet.</p>
                ) : (
                    <div data-testid="soup-used-by">
                        <TileList
                            view="tiles"
                            label="Used by"
                            columns={['System', 'Usage']}
                            glyph={GLYPHS.element}
                            items={entry.systems.map(sys => ({
                                id: sys.id,
                                title: sys.name,
                                meta: [
                                    sys.versions.length > 0 ? `Version ${sys.versions.join(', ')}` : 'No version in a release',
                                    sys.software.length > 0 ? sys.software.map(s => s.name).join(', ') : undefined,
                                ].filter(Boolean).join(' · '),
                                onOpen: () => onOpenInSystem(sys.id, entry.id),
                            }))}
                        />
                    </div>
                )}
            </div>

            {(entry.components.length > 0 || entry.functions.length > 0) && (
                <div>
                    <h3 className="soup-section-title">Components &amp; functions</h3>
                    {entry.components.length > 0 && (
                        <div style={{ marginBottom: entry.functions.length > 0 ? 12 : 0 }}>
                            <div className="soup-version-label" style={{ marginBottom: 4 }}>Components</div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {entry.components.map(c => (
                                    <span key={c.id} className="soup-badge">
                                        <Open to={c} />
                                        {c.libraryName && c.libraryName !== c.name && <> ({c.libraryName})</>}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                    {entry.functions.length > 0 && (
                        <table className="dh-table soup-table">
                            <thead>
                                <tr><th>SOUP function</th><th>API functions</th></tr>
                            </thead>
                            <tbody>
                                {entry.functions.map(fn => (
                                    <tr key={fn.id}>
                                        <td>
                                            {fn.ref && <span className="soup-code">{fn.ref} </span>}
                                            <Open to={fn} strong />
                                            {fn.description && <div className="soup-muted">{fn.description}</div>}
                                        </td>
                                        <td>
                                            <Lines of={fn.apiFunctions.map(api => <ApiCall key={api.id} call={api} />)} none="—" />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
        </div>
    );
}

// ─── Place 2: SOUP in a system ───────────────────────────────────────────────

function SoupSystemPane({
    data,
    systemId,
    releaseId,
    section,
    focusedSoupId,
    onSystemChange,
    onReleaseChange,
    onSectionChange,
    onOpenDoc,
}: {
    data: SoupPageData;
    systemId: string | null;
    releaseId: string | null;
    section: SystemSection;
    focusedSoupId: string | null;
    onSystemChange: (id: string) => void;
    onReleaseChange: (id: string) => void;
    onSectionChange: (section: SystemSection) => void;
    onOpenDoc: (doc: { meta: SheetDocumentMeta; content?: string } | null) => void;
}) {
    const model = useModelStore(s => s.model)!;
    const pinned = useModelStore(s => s.pinned);
    const connected = useModelStore(s => s.connected);
    const [dhf, setDhf] = useState<ReleaseDhf | undefined>();
    const [search, setSearch] = useState('');
    const [viewMode, setViewMode] = useState<'tiles' | 'table' | 'explorer' | 'diagram'>('table');
    const [addingKind, setAddingKind] = useState<{ label: string; kinds: string[] } | null>(null);
    const navigate = useNavigate();

    const activeSystem = data.systems.find(s => s.id === systemId) ?? data.systems[0];
    const activeRelease = activeSystem
        ? ((releaseId ? activeSystem.releases.find(r => r.id === releaseId) : undefined) ?? activeSystem.releases[0])
        : undefined;

    const live = !pinned && connected;
    useEffect(() => {
        let current = true;
        setDhf(undefined);
        if (live && activeRelease) {
            const released = isReleased(activeRelease);
            readReleaseDhf(activeRelease.id).then(
                r => { if (current) setDhf(released && r.dhf?.draft ? undefined : r.dhf); },
                () => undefined,
            );
        }
        return () => { current = false; };
    }, [activeRelease?.id, live]);

    const view = useMemo(
        () => (activeSystem ? soupForSystem(model, data, activeSystem.id, activeRelease?.id, dhf) : null),
        [model, data, activeSystem?.id, activeRelease?.id, dhf],
    );

    if (data.systems.length === 0 || !view) {
        return (
            <div className="soup-system-scroll">
                <p className="dh-muted">No system in this model uses SOUP or has a release yet.</p>
            </div>
        );
    }

    const { summary } = view;
    const missingVersions = summary.soupTotal - summary.soupPinned;
    const unverifiedReqs = summary.requirementsTotal - summary.requirementsWithEvidence;
    const unevaluatedDefects = summary.defectsTotal - summary.defectsEvaluated;
    const missingDocs = summary.documentsTotal - summary.documentsWithRevision;
    const activeViewMode = section === 'by-soup'
        ? viewMode
        : (viewMode === 'tiles' ? 'tiles' : 'table');

    const contextualAdd: { label: string; kinds: string[] } | null =
        section === 'by-soup' ? { label: 'Add SOUP', kinds: [SOUP_KIND, 'OTSSoftwareModule'] }
        : section === 'by-requirement' ? { label: 'Add SOUP requirement', kinds: ['SoftwareRequirement', 'Requirement'] }
        : section === 'defects' ? { label: 'Add SOUP defect', kinds: ['FailureCause', 'ChangeRequest'] }
        : section === 'risk' ? { label: 'Add failure mode', kinds: ['FailureMode'] }
        : null;
    const openAddRelease = () => {
        const state = useModelStore.getState();
        state.setActiveMode('dashboard');
        state.setActiveView({ type: 'releases' });
        navigate(`/releases?system=${encodeURIComponent(view.system.id)}&create=1`);
    };

    return (
        <div className="soup-system-scroll" data-testid="soup-system-view">
            <div className="soup-system-inner">
                <div className="soup-system-bar">
                    <label>
                        <span>System</span>
                        <SystemSelect
                            tree
                            label="System"
                            searchable
                            choices={data.systems.map(sys => {
                                const hasSos = data.systems.some(s => s.scope === 'sos');
                                const tags = [
                                    sys.soupCount === 0 ? '0 SOUP' : `${sys.soupCount} SOUP`,
                                    ...(sys.releases.length === 0 ? ['no release'] : []),
                                ];
                                return {
                                    key: sys.id,
                                    value: sys.id,
                                    label: sys.name,
                                    depth: hasSos && sys.scope !== 'sos' ? 1 : 0,
                                    tag: tags.join(' · '),
                                };
                            })}
                            value={view.system.id}
                            onChange={onSystemChange}
                        />
                    </label>

                    <label>
                        <span>Release</span>
                        {view.system.releases.length === 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                                <span className="soup-badge soup-badge--gap" data-testid="soup-no-release-badge">No release yet</span>
                                <button
                                    type="button"
                                    onClick={openAddRelease}
                                    style={{
                                        border: 'none', background: 'none', padding: 0, cursor: 'pointer',
                                        color: COLOR.accent, fontSize: '13px', fontWeight: 600,
                                    }}
                                >
                                    Add release →
                                </button>
                            </span>
                        ) : (
                            <select
                                data-testid="soup-release-select"
                                value={view.release?.id ?? ''}
                                onChange={e => onReleaseChange(e.target.value)}
                            >
                                {view.system.releases.map(rel => (
                                    <option key={rel.id} value={rel.id}>{releaseOptionLabel(rel)}</option>
                                ))}
                            </select>
                        )}
                    </label>
                </div>

                {!view.release && (
                    <div className="soup-banner" data-testid="soup-no-release-banner">
                        <strong>{view.system.name} has no release record yet.</strong>{' '}
                        {view.items.length === 0
                            ? 'No SOUP is linked to this system’s software either.'
                            : `${view.items.length} SOUP item${view.items.length === 1 ? ' is' : 's are'} used by its software, but none can be pinned to a shipped version until a release record exists.`}{' '}
                        <button
                            type="button"
                            onClick={openAddRelease}
                            style={{
                                border: 'none', background: 'none', padding: 0, cursor: 'pointer',
                                color: COLOR.accent, font: 'inherit', fontWeight: 600, textDecoration: 'underline',
                            }}
                        >
                            Create a release for {view.system.name} →
                        </button>
                    </div>
                )}

                <div className="soup-kpi-grid" data-testid="soup-kpis">
                    <button type="button" className="soup-kpi" onClick={() => onSectionChange('by-soup')}>
                        <span className="soup-kpi-label">SOUP versions pinned</span>
                        <span className="soup-kpi-value">{summary.soupPinned} / {summary.soupTotal}</span>
                        <span className={missingVersions > 0 || !view.release ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub soup-kpi-sub--ok'}>
                            {summary.soupTotal === 0 ? 'No SOUP used'
                                : !view.release ? 'No release yet'
                                : missingVersions === 0 ? 'All versions pinned'
                                : `${missingVersions} missing version`}
                        </span>
                    </button>

                    <button type="button" className="soup-kpi" onClick={() => onSectionChange('by-requirement')}>
                        <span className="soup-kpi-label">Requirements with evidence</span>
                        <span className="soup-kpi-value">{summary.requirementsWithEvidence} / {summary.requirementsTotal}</span>
                        <span className={unverifiedReqs > 0 ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub soup-kpi-sub--ok'}>
                            {summary.requirementsTotal === 0 ? 'No requirements linked'
                                : unverifiedReqs === 0 ? 'All have evidence'
                                : `${unverifiedReqs} without evidence`}
                        </span>
                    </button>

                    <button type="button" className="soup-kpi" onClick={() => onSectionChange('defects')}>
                        <span className="soup-kpi-label">Supplier defects evaluated</span>
                        <span className="soup-kpi-value">{summary.defectsEvaluated} / {summary.defectsTotal}</span>
                        <span className={!view.release || unevaluatedDefects > 0 ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub soup-kpi-sub--ok'}>
                            {!view.release ? 'Needs a release'
                                : summary.defectsTotal === 0 ? 'None on shipped versions'
                                : unevaluatedDefects === 0 ? 'All evaluated'
                                : `${unevaluatedDefects} not evaluated`}
                        </span>
                    </button>

                    <button type="button" className="soup-kpi" onClick={() => onSectionChange('dhf')}>
                        <span className="soup-kpi-label">DHF documents</span>
                        <span className="soup-kpi-value">{summary.documentsWithRevision} / {summary.documentsTotal}</span>
                        <span className={summary.documentsTotal === 0 || missingDocs > 0 ? 'soup-kpi-sub soup-kpi-sub--gap' : 'soup-kpi-sub soup-kpi-sub--ok'}>
                            {summary.documentsTotal === 0 ? 'No SOUP documents listed'
                                : missingDocs === 0 ? 'All have revisions'
                                : `${missingDocs} without revision`}
                        </span>
                    </button>
                </div>

                <div className="soup-subbar">
                    <Segmented
                        label="System SOUP view"
                        options={SYSTEM_SECTIONS}
                        value={section}
                        onChange={next => { setAddingKind(null); onSectionChange(next); }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <ViewSwitch
                            views={section === 'by-soup' ? (['tiles', 'table', 'explorer', 'diagram'] as const) : (['tiles', 'table'] as const)}
                            labels={section === 'by-soup'
                                ? { tiles: 'Tiles', table: 'Table', explorer: 'Detailed cards', diagram: 'Tree' }
                                : { tiles: 'Tiles', table: 'Table' }}
                            value={activeViewMode}
                            onChange={setViewMode}
                        />
                        {contextualAdd && connected && model && (
                            <button
                                type="button"
                                className="ui-pill"
                                onClick={() => setAddingKind(contextualAdd)}
                            >
                                + {contextualAdd.label}
                            </button>
                        )}
                        {section !== 'dhf' && (
                            <div className="soup-search">
                                <SearchField
                                    value={search}
                                    onChange={setSearch}
                                    placeholder={section === 'by-requirement' ? 'Find requirement or SOUP…' : 'Find SOUP, requirement, risk…'}
                                />
                            </div>
                        )}
                    </div>
                </div>

                {addingKind && model && (
                    <div className="soup-adding" style={{ marginBottom: 14 }}>
                        <NewElementForm
                            model={model}
                            kinds={addingKind.kinds}
                            addLabel={addingKind.label}
                            inside={view.system.id}
                            initiallyOpen
                            onCreated={() => setAddingKind(null)}
                            onCancel={() => setAddingKind(null)}
                        />
                    </div>
                )}

                {section === 'by-soup' && (
                    <SystemBySoup view={view} search={search} focusedSoupId={focusedSoupId} mode={activeViewMode} />
                )}
                {section === 'by-requirement' && (
                    <SystemByRequirement view={view} search={search} mode={activeViewMode === 'tiles' ? 'tiles' : 'table'} />
                )}
                {section === 'defects' && (
                    <SystemSoupDefects view={view} search={search} mode={activeViewMode === 'tiles' ? 'tiles' : 'table'} />
                )}
                {section === 'traceability' && (
                    <SystemSoupTraceability view={view} search={search} mode={activeViewMode === 'tiles' ? 'tiles' : 'table'} />
                )}
                {section === 'risk' && (
                    <SystemSoupRisk view={view} search={search} mode={activeViewMode === 'tiles' ? 'tiles' : 'table'} />
                )}
                {section === 'dhf' && (
                    <SystemDhfDocuments
                        systemName={view.system.name}
                        release={view.release}
                        live={live}
                        dhf={dhf}
                        onDhfChange={setDhf}
                        documents={view.documents}
                        onOpenDoc={onOpenDoc}
                        mode={activeViewMode === 'tiles' ? 'tiles' : 'table'}
                    />
                )}
            </div>
        </div>
    );
}

function SystemBySoup({
    view,
    search,
    focusedSoupId,
    mode,
}: {
    view: SoupSystemView;
    search: string;
    focusedSoupId: string | null;
    mode: 'tiles' | 'table' | 'explorer' | 'diagram';
}) {
    const { show } = useNavigation();
    const openElement = (id: string) => show({ type: 'element-detail', elementId: id });
    const term = search.trim().toLowerCase();
    const matches = (item: SoupSystemItem) => {
        if (!term) return true;
        const texts = [
            item.entry.name,
            item.entry.libraryName,
            item.entry.ref,
            ...item.shippedVersions.map(v => v.revision),
            ...item.requirements.flatMap(r => [r.name, r.ref, r.text, ...r.tests.map(t => t.name)]),
            ...item.failureModes.flatMap(fm => [fm.name, fm.ref, fm.effect]),
            ...item.defects.flatMap(d => [d.defect.name, d.defect.ref]),
        ];
        return texts.some(t => t?.toLowerCase().includes(term));
    };

    const shown = view.items.filter(matches);
    if (view.items.length === 0) {
        return <p className="dh-muted">No SOUP is used by {view.system.name} yet.</p>;
    }
    if (shown.length === 0) {
        return <p className="dh-muted">Nothing in {view.system.name} matches that search.</p>;
    }

    const treeBranches: DecompositionNode[] = shown.map(item => {
        const versionText = item.shippedVersions.length > 0
            ? item.shippedVersions.map(v => `v${v.revision}`).join(', ')
            : (view.release ? 'No version' : 'No release');
        const componentNodes: DecompositionNode[] = item.entry.components.map(comp => ({
            id: comp.id,
            label: comp.name,
            meta: comp.libraryName ? [comp.libraryName] : ['SOUP component'],
        }));
        const fnNodes: DecompositionNode[] = item.entry.functions.map(fn => ({
            id: fn.id,
            label: fn.name,
            meta: fn.apiFunctions.length > 0 ? [`${fn.apiFunctions.length} API`] : ['Function'],
            children: fn.apiFunctions.map(api => ({ id: api.id, label: api.name, meta: ['SOUP API', ...api.versions.map(revision => `v${revision}`)] })),
        }));
        return {
            id: item.entry.id,
            label: item.entry.name,
            meta: [
                versionText,
                `${item.requirements.length} req`,
                ...(item.defects.length > 0 ? [`${item.defects.length} defect${item.defects.length === 1 ? '' : 's'}`] : []),
            ],
            children: [...componentNodes, ...fnNodes],
        };
    });

    return (
        <div data-testid="soup-by-soup">
            {mode === 'diagram' ? (
                <DecompositionTree
                    fit
                    rootLabel={view.system.name}
                    branches={treeBranches}
                    onSelect={id => openElement(id)}
                />
            ) : mode === 'tiles' ? (
                <div data-testid="soup-tiles">
                    <TileList
                        view="tiles"
                        label="SOUP"
                        columns={['SOUP', 'Summary']}
                        glyph={GLYPHS.element}
                        items={shown.map(item => {
                            const versionText = item.shippedVersions.length > 0
                                ? item.shippedVersions.map(v => `v${v.revision}`).join(', ')
                                : (view.release ? 'No version in release' : 'No release yet');
                            return {
                                id: item.entry.id,
                                title: item.entry.name,
                                meta: [
                                    item.entry.ref,
                                    versionText,
                                    `${item.requirements.length} req${item.requirements.length === 1 ? '' : 's'}`,
                                    `${item.defects.length} defect${item.defects.length === 1 ? '' : 's'}`,
                                ].filter(Boolean).join(' · '),
                                onOpen: () => openElement(item.entry.id),
                            };
                        })}
                    />
                </div>
            ) : mode === 'table' ? (
                <div data-testid="soup-by-soup-table">
                    <DataSheet
                        label="SOUP in system"
                        columns={[
                            { id: 'name', label: 'SOUP', value: (item: SoupSystemItem) => item.entry.name },
                            { id: 'ref', label: 'Ref', value: (item: SoupSystemItem) => item.entry.ref ?? '' },
                            { id: 'library', label: 'Library', value: (item: SoupSystemItem) => item.entry.libraryName ?? '' },
                            {
                                id: 'version',
                                label: 'Shipped version',
                                value: (item: SoupSystemItem) => item.shippedVersions.length > 0
                                    ? item.shippedVersions.map(v => `v${v.revision}`).join(', ')
                                    : (view.release ? 'No version' : 'No release yet'),
                            },
                            { id: 'software', label: 'Used by', value: (item: SoupSystemItem) => item.software.map(s => s.name).join(', ') },
                            { id: 'requirements', label: 'Requirements', align: 'right', value: (item: SoupSystemItem) => item.requirements.length },
                            { id: 'defects', label: 'Defects', align: 'right', value: (item: SoupSystemItem) => item.defects.length },
                            { id: 'failureModes', label: 'Failure modes', align: 'right', value: (item: SoupSystemItem) => item.failureModes.length },
                        ]}
                        rows={shown}
                        rowId={item => item.entry.id}
                        onOpen={item => openElement(item.entry.id)}
                        exportName={`soup-${view.system.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                    />
                </div>
            ) : (
        <div className="soup-cards">
            {shown.map(item => {
                const focused = item.entry.id === focusedSoupId;
                const shippedRevs = item.shippedVersions.map(v => v.revision);
                return (
                    <article
                        key={item.entry.id}
                        data-testid="soup-system-card"
                        className={focused ? 'soup-card soup-card--focused' : 'soup-card'}
                    >
                        <div className="soup-card-head">
                            <div className="soup-card-head-left">
                                <Open to={item.entry} strong />
                                {item.entry.ref && <span className="soup-code">{item.entry.ref}</span>}
                                {item.entry.libraryName && <code className="soup-code">{item.entry.libraryName}</code>}
                                {item.software.length > 0 && (
                                    <span className="soup-muted">used by {item.software.map(s => s.name).join(', ')}</span>
                                )}
                            </div>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                {item.shippedVersions.length > 0 ? (
                                    item.shippedVersions.map(v => (
                                        <span key={v.id} className={view.release && isReleased(view.release) ? 'soup-badge soup-badge--ok' : 'soup-badge soup-badge--warn'}>
                                            v{v.revision}
                                        </span>
                                    ))
                                ) : (
                                    <span className="soup-badge soup-badge--gap">
                                        {view.release ? 'No version in this release' : 'No release yet'}
                                    </span>
                                )}
                            </div>
                        </div>

                        <div className="soup-card-body">
                            <div className="soup-card-subsection">
                                <h4>Requirements, tests &amp; evidence ({item.requirements.length})</h4>
                                {item.requirements.length === 0 ? (
                                    <p className="dh-muted">No requirement linked to this SOUP.</p>
                                ) : (
                                    <table className="dh-table soup-table">
                                        <thead>
                                            <tr><th>Requirement</th><th>Test</th><th>Evidence</th></tr>
                                        </thead>
                                        <tbody>
                                            {item.requirements.flatMap(req => testRows(req.id, req, shippedRevs, rowSpan => (
                                                <td rowSpan={rowSpan}>
                                                    <RequirementLabel of={req} />
                                                </td>
                                            ), true))}
                                        </tbody>
                                    </table>
                                )}
                            </div>

                            <div className="soup-card-subsection">
                                <h4>Risk in {view.system.name}</h4>
                                {item.failureModes.length === 0 && item.defects.length === 0 ? (
                                    <p className="dh-muted">No failure modes or supplier defects on this release.</p>
                                ) : (
                                    <div className="soup-risk-list">
                                        {item.failureModes.map(fm => (
                                            <div key={fm.id} className="soup-risk-row" data-testid="soup-failure-mode">
                                                <div className="soup-risk-row-head">
                                                    <div>
                                                        {fm.ref && <span className="soup-code">{fm.ref} </span>}
                                                        <Open to={fm} strong />
                                                        {fm.kind && <Muted> · {fm.kind}</Muted>}
                                                    </div>
                                                    {fm.mitigations.length > 0 ? (
                                                        <span className="soup-badge soup-badge--ok">
                                                            Mitigated by {fm.mitigations.map(m => m.name).join(', ')}
                                                        </span>
                                                    ) : (
                                                        <span className="soup-badge soup-badge--gap">No mitigation linked</span>
                                                    )}
                                                </div>
                                                {fm.effect && <div className="soup-muted">Effect: {fm.effect}</div>}
                                                {fm.functions.length > 0 && (
                                                    <div className="soup-muted">
                                                        Function: {fm.functions.map(f => f.name).join(', ')}
                                                    </div>
                                                )}
                                            </div>
                                        ))}

                                        {item.defects.map(({ defect, versions, evaluations }) => (
                                            <div key={defect.id} className="soup-risk-row" data-testid="soup-defect-eval">
                                                <div className="soup-risk-row-head">
                                                    <div>
                                                        <span className="soup-muted">Supplier defect: </span>
                                                        {defect.ref && <span className="soup-code">{defect.ref} </span>}
                                                        <Open to={defect} strong />
                                                        {versions.length > 0 && <Muted> (affects v{versions.join(', v')})</Muted>}
                                                    </div>
                                                    {evaluations.length === 0 ? (
                                                        <span className="soup-badge soup-badge--gap">Not evaluated in {view.system.name}</span>
                                                    ) : (
                                                        evaluations.map(ev => (
                                                            <span
                                                                key={ev.id}
                                                                className={ev.defectStatus?.toLowerCase() === 'closed' ? 'soup-badge soup-badge--ok' : 'soup-badge soup-badge--warn'}
                                                            >
                                                                {[ev.decision, ev.defectStatus].filter(Boolean).join(' · ') || 'Evaluated'}
                                                            </span>
                                                        ))
                                                    )}
                                                </div>
                                                {evaluations.map(ev => (
                                                    <div key={ev.id} className="soup-muted">
                                                        Evaluation: <Open to={ev} />
                                                        {ev.causes.length > 0 && <> · causes {ev.causes.map(c => c.name).join(', ')}</>}
                                                    </div>
                                                ))}
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </article>
                );
            })}
        </div>
            )}
        </div>
    );
}

function SystemByRequirement({ view, search, mode }: { view: SoupSystemView; search: string; mode: 'tiles' | 'table' }) {
    const { show } = useNavigation();
    const term = search.trim().toLowerCase();
    const versionBySoup = new Map(view.items.map(i => [i.entry.id, i.shippedVersions.map(v => v.revision)]));
    const shown = view.requirements.filter(req => {
        if (!term) return true;
        return [req.name, req.ref, req.text, ...req.soup.map(s => s.name), ...req.tests.map(t => t.name)]
            .some(t => t?.toLowerCase().includes(term));
    });

    if (view.requirements.length === 0) {
        return <p className="dh-muted">No requirement is linked to the SOUP of {view.system.name}.</p>;
    }
    if (shown.length === 0) {
        return <p className="dh-muted">No requirement matches that search.</p>;
    }

    if (mode === 'tiles') {
        return (
            <div data-testid="soup-by-requirement-tiles">
                <TileList
                    view="tiles"
                    label="SOUP requirements"
                    columns={['Requirement', 'Summary']}
                    glyph={GLYPHS.page}
                    items={shown.map(req => ({
                        id: req.id,
                        title: req.ref ? `${req.ref} ${req.name}` : req.name,
                        meta: [
                            req.soup.map(s => s.name).join(', '),
                            req.tests.length === 0 ? 'No test' : `${req.tests.length} test${req.tests.length === 1 ? '' : 's'}`,
                        ].filter(Boolean).join(' · '),
                        onOpen: () => show({ type: 'element-detail', elementId: req.id }),
                    }))}
                />
            </div>
        );
    }

    return (
        <table className="dh-table soup-table" data-testid="soup-by-requirement">
            <thead>
                <tr><th>Requirement</th><th>SOUP (version)</th><th>Test</th><th>Evidence</th></tr>
            </thead>
            <tbody>
                {shown.flatMap(req => {
                    const revs = req.soup.flatMap(s => versionBySoup.get(s.id) ?? []);
                    return testRows(req.id, req, revs, rowSpan => (
                        <>
                            <td rowSpan={rowSpan}>
                                <RequirementLabel of={req} />
                                {req.text && <div className="soup-muted soup-text">{req.text}</div>}
                            </td>
                            <td rowSpan={rowSpan}>
                                <Lines
                                    of={req.soup.map(s => {
                                        const v = versionBySoup.get(s.id) ?? [];
                                        return (
                                            <span key={s.id}>
                                                <Open to={s} />{' '}
                                                <Muted>{v.length > 0 ? `v${v.join(', v')}` : '(no version)'}</Muted>
                                            </span>
                                        );
                                    })}
                                    none="—"
                                />
                            </td>
                        </>
                    ), true);
                })}
            </tbody>
        </table>
    );
}

function SystemDhfDocuments({
    systemName,
    release,
    live,
    dhf,
    onDhfChange,
    documents,
    onOpenDoc,
    mode,
}: {
    systemName: string;
    release?: ReleaseRecordRow;
    live: boolean;
    dhf?: ReleaseDhf;
    onDhfChange: (next: ReleaseDhf | undefined) => void;
    documents: DocumentRow[];
    onOpenDoc: (doc: { meta: SheetDocumentMeta; content?: string } | null) => void;
    mode: 'tiles' | 'table';
}) {
    const writtenDocs = useModelStore(s => s.dhfDocuments);
    const { show } = useNavigation();
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        setProblem(null);
    }, [release?.id, systemName]);

    const build = async () => {
        if (!release) return;
        setBusy(true);
        setProblem(null);
        try {
            const result = await requestReleaseDhf(release.id);
            if (result.success) onDhfChange(result.dhf);
            else setProblem(result.error ?? 'The documents could not be built.');
        } catch (error) {
            setProblem(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };

    const writtenById = useMemo(() => new Map(writtenDocs.map(d => [d.id, d])), [writtenDocs]);

    const read = useCallback(async (doc: DocumentRow) => {
        if (!release || !doc.builtId) return;
        const rev = doc.revisions[0];
        const written = doc.templateId ? writtenById.get(doc.templateId) : undefined;
        const meta: SheetDocumentMeta = {
            id: doc.builtId,
            documentNumber: doc.number,
            title: doc.title,
            revision: rev?.revision || release.revision || undefined,
            author: rev?.author || doc.author,
            releaseDate: rev?.releaseDate,
            project: systemName,
            workbenchDocId: written?.id,
        };
        onOpenDoc({ meta });
        setProblem(null);
        try {
            const result = await readReleaseDhf(release.id, doc.builtId);
            if (result.success) onOpenDoc({ meta, content: result.content ?? '' });
            else {
                onOpenDoc(null);
                setProblem(result.error ?? 'The document could not be read.');
            }
        } catch (error) {
            onOpenDoc(null);
            setProblem(error instanceof Error ? error.message : String(error));
        }
    }, [release?.id, release?.revision, systemName, writtenById, onOpenDoc]);

    if (documents.length === 0) {
        return (
            <p className="dh-muted" data-testid="soup-dhf-empty">
                No SOUP documents are on the design history list of {systemName} yet.
            </p>
        );
    }

    const canBuild = live && Boolean(release) && documents.some(d => Boolean(d.templateId));
    const hasRelease = Boolean(release);

    return (
        <div data-testid="soup-dhf-documents">
            <div className="dh-bar" style={{ marginTop: 0 }}>
                <span className="dh-muted">
                    {dhf
                        ? `Built ${new Date(dhf.generated).toLocaleString()} from ${dhf.draft ? 'the working model (draft)' : `commit ${dhf.commit.slice(0, 7)}`}.`
                        : `${documents.length} SOUP document${documents.length === 1 ? '' : 's'} on the design history list.`}
                </span>
                {canBuild && (
                    <button
                        type="button"
                        className="dh-button"
                        data-testid="soup-build-documents"
                        disabled={busy}
                        onClick={() => void build()}
                    >
                        {busy ? 'Building…' : dhf ? 'Build again' : 'Build documents'}
                    </button>
                )}
                <button
                    type="button"
                    className="dh-button"
                    onClick={() => show({ type: 'releases' })}
                >
                    Design History
                </button>
            </div>

            {problem && <p className="dh-problem">{problem}</p>}

            {mode === 'tiles' ? (
                <div data-testid="soup-dhf-tiles">
                    <TileList
                        view="tiles"
                        label="DHF documents"
                        columns={['Document', 'Status']}
                        glyph={GLYPHS.book}
                        items={documents.map(doc => {
                            const hasRevision = doc.revisions.length > 0;
                            const stateLabel = hasRevision ? DOC_STATE.recorded : DOC_STATE[doc.state];
                            const revText = hasRevision ? doc.revisions.map(r => r.revision).join(', ') : (hasRelease ? 'No revision yet' : 'No release yet');
                            return {
                                id: doc.id,
                                title: doc.number ? `${doc.number} ${doc.title}` : doc.title,
                                meta: [doc.kind ? attributeLabel(doc.kind) : undefined, revText, stateLabel].filter(Boolean).join(' · '),
                                onOpen: () => {
                                    if (doc.builtId) void read(doc);
                                    else show({ type: 'element-detail', elementId: doc.id });
                                },
                            };
                        })}
                    />
                </div>
            ) : (
            <table className="dh-table soup-table">
                <thead>
                    <tr><th>Number</th><th>Document</th><th>Kind</th><th>Revision</th><th>Status</th><th>State</th><th></th></tr>
                </thead>
                <tbody>
                    {documents.map(doc => {
                        const rev = doc.revisions[0];
                        const hasRevision = doc.revisions.length > 0;
                        const written = doc.templateId ? writtenById.get(doc.templateId) : undefined;
                        return (
                            <tr key={doc.id} data-testid="soup-dhf-row">
                                <td>{doc.number ?? <Muted>—</Muted>}</td>
                                <td>
                                    <Open to={{ id: doc.id, name: doc.title }} strong />
                                    {!doc.listed && <Muted> (not on the system’s list)</Muted>}
                                    {doc.templateId && <div className="soup-code">{doc.templateId}</div>}
                                </td>
                                <td>{doc.kind ? attributeLabel(doc.kind) : <Muted>—</Muted>}</td>
                                <td>
                                    {hasRevision ? (
                                        doc.revisions.map(r => (
                                            <span key={r.id}>
                                                <Open to={{ id: r.id, name: r.revision }} />
                                            </span>
                                        ))
                                    ) : (
                                        <Muted>{hasRelease ? 'No revision yet' : 'No release yet'}</Muted>
                                    )}
                                </td>
                                <td>{rev?.status ? attributeLabel(rev.status) : <Muted>—</Muted>}</td>
                                <td>
                                    <span className={hasRevision || doc.state === 'built' ? 'soup-badge soup-badge--ok' : doc.state === 'buildable' ? 'soup-badge soup-badge--warn' : 'soup-badge soup-badge--gap'}>
                                        {hasRevision ? DOC_STATE.recorded : DOC_STATE[doc.state]}
                                    </span>
                                </td>
                                <td className="dh-actions">
                                    {rev?.uri && /^https?:\/\//i.test(rev.uri) && (
                                        <a className="dh-button" href={rev.uri} target="_blank" rel="noreferrer">Open</a>
                                    )}
                                    {doc.builtId && (
                                        <button
                                            type="button"
                                            className="dh-button"
                                            data-testid={`soup-read-${doc.name}`}
                                            onClick={() => void read(doc)}
                                        >
                                            Read
                                        </button>
                                    )}
                                    {written && (
                                        <button
                                            type="button"
                                            className="dh-button"
                                            onClick={() => show({ type: 'dhf-document', docId: written.id })}
                                        >
                                            Edit
                                        </button>
                                    )}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            )}
        </div>
    );
}

// ─── Shared helpers ──────────────────────────────────────────────────────────

/** An API call with the versions it was checked against, and a warning when a release ships another one. */
function ApiCall({ call, shipped = [] }: { call: SoupCall; shipped?: readonly string[] }) {
    const missing = shipped.filter(revision => !call.versions.includes(revision));
    return (
        <>
            <Open to={call} />{' '}
            <span className="soup-muted">
                {call.versions.length > 0 ? call.versions.map(revision => `v${revision}`).join(', ') : 'No version stated'}
            </span>
            {call.versions.length > 0 && missing.length > 0 && (
                <> <span className="soup-badge soup-badge--gap">Not checked against {missing.map(revision => `v${revision}`).join(', ')}</span></>
            )}
        </>
    );
}

function Open({ to, strong }: { to: SoupLink; strong?: boolean }) {
    const inspect = useModelStore(s => s.inspectElement);
    return (
        <button
            type="button"
            className={strong ? 'soup-open soup-open--strong' : 'soup-open'}
            title="Show its properties"
            onClick={() => inspect(to.id)}
        >
            {to.name}
        </button>
    );
}

const Muted = ({ children }: { children: ReactNode }) => <span className="soup-muted">{children}</span>;
const Lines = ({ of, none }: { of: readonly ReactNode[]; none: string }) => (
    of.length === 0 ? <Muted>{none}</Muted> : <>{of.map((line, at) => <div key={at}>{line}</div>)}</>
);
const RequirementLabel = ({ of }: { of: SoupRequirement }) => (
    <>{of.ref && <span className="soup-code">{of.ref} </span>}<Open to={of} /></>
);

function testRows(
    key: string,
    requirement: SoupRequirement,
    shippedRevisions: readonly string[],
    before: (rowSpan: number) => ReactNode,
    starts: boolean,
) {
    const tests = requirement.tests.length > 0 ? requirement.tests : [undefined];
    return tests.map((test, at) => (
        <tr key={`${key} ${test?.id ?? 'none'}`} data-testid="soup-trace" className={at > 0 || !starts ? 'soup-more' : undefined}>
            {at === 0 && before(tests.length)}
            <td>{test ? <Open to={test} /> : <span className="soup-badge soup-badge--gap">No test</span>}</td>
            <td>
                {test && (
                    test.evidence.length === 0 ? (
                        <span className="soup-badge soup-badge--gap">No evidence</span>
                    ) : (
                        test.evidence.map(run => {
                            const versionMismatch = Boolean(
                                run.version && shippedRevisions.length > 0 && !shippedRevisions.includes(run.version),
                            );
                            return (
                                <div key={run.id}>
                                    <Open to={run} />
                                    <div className="soup-muted">
                                        {[
                                            run.verdict || 'no verdict',
                                            run.version && `v${run.version}${versionMismatch ? ' (different from release)' : ''}`,
                                        ].filter(Boolean).join(' · ')}
                                    </div>
                                </div>
                            );
                        })
                    )
                )}
            </td>
        </tr>
    ));
}

function SystemSoupDefects({ view, search, mode }: { view: SoupSystemView; search: string; mode: 'tiles' | 'table' }) {
    const { show } = useNavigation();
    const term = search.trim().toLowerCase();
    const rows = view.items.flatMap(item =>
        item.defects.map(d => ({ item, ...d })),
    ).filter(({ item, defect, versions, evaluations }) => {
        if (!term) return true;
        return [
            item.entry.name, item.entry.ref, defect.name, defect.ref, defect.description,
            ...versions, ...evaluations.flatMap(e => [e.name, e.decision, e.defectStatus, ...e.causes.map(c => c.name)]),
        ].some(t => t?.toLowerCase().includes(term));
    });

    if (rows.length === 0) {
        return <p className="dh-muted">{term ? 'No SOUP defect matches that search.' : `No supplier anomalies or defects recorded for ${view.system.name}.`}</p>;
    }

    if (mode === 'tiles') {
        return (
            <div data-testid="soup-defects-tiles">
                <TileList
                    view="tiles"
                    label="SOUP defects"
                    columns={['Defect', 'Status']}
                    glyph={GLYPHS.element}
                    items={rows.map(({ item, defect, versions, evaluations }) => {
                        const status = evaluations.length === 0
                            ? 'Not evaluated'
                            : evaluations.map(ev => [ev.decision, ev.defectStatus].filter(Boolean).join(' · ') || 'Evaluated').join(', ');
                        return {
                            id: `${item.entry.id}:${defect.id}`,
                            title: defect.ref ? `${defect.ref} ${defect.name}` : defect.name,
                            meta: [item.entry.name, versions.length > 0 ? `v${versions.join(', v')}` : undefined, status].filter(Boolean).join(' · '),
                            onOpen: () => show({ type: 'element-detail', elementId: defect.id }),
                        };
                    })}
                />
            </div>
        );
    }

    return (
        <div className="soup-card" data-testid="soup-defects-table">
            <table className="dh-table soup-table">
                <thead>
                    <tr>
                        <th>SOUP</th>
                        <th>Affected version(s)</th>
                        <th>Supplier defect / anomaly</th>
                        <th>Evaluation &amp; status (IEC 62304 §7.1.3)</th>
                        <th>Linked causes / risks</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map(({ item, defect, versions, evaluations }) => (
                        <tr key={`${item.entry.id}:${defect.id}`}>
                            <td>
                                <Open to={item.entry} strong />
                                {item.entry.ref && <div className="soup-code">{item.entry.ref}</div>}
                            </td>
                            <td>
                                {versions.length > 0 ? versions.map(v => `v${v}`).join(', ') : <span className="soup-muted">—</span>}
                            </td>
                            <td>
                                {defect.ref && <span className="soup-code">{defect.ref} </span>}
                                <Open to={defect} strong />
                                {defect.description && <div className="soup-muted">{defect.description}</div>}
                            </td>
                            <td>
                                {evaluations.length === 0 ? (
                                    <span className="soup-badge soup-badge--gap">Not evaluated</span>
                                ) : (
                                    evaluations.map(ev => (
                                        <div key={ev.id}>
                                            <span className={ev.defectStatus?.toLowerCase() === 'closed' ? 'soup-badge soup-badge--ok' : 'soup-badge soup-badge--warn'}>
                                                {[ev.decision, ev.defectStatus].filter(Boolean).join(' · ') || 'Evaluated'}
                                            </span>
                                            <div className="soup-muted"><Open to={ev} /></div>
                                        </div>
                                    ))
                                )}
                            </td>
                            <td>
                                {evaluations.flatMap(e => e.causes).length === 0 ? (
                                    <span className="soup-muted">—</span>
                                ) : (
                                    evaluations.flatMap(e => e.causes).map(cause => (
                                        <div key={cause.id}><Open to={cause} /></div>
                                    ))
                                )}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function SystemSoupTraceability({ view, search, mode }: { view: SoupSystemView; search: string; mode: 'tiles' | 'table' }) {
    const { show } = useNavigation();
    const term = search.trim().toLowerCase();
    const rows = view.items.flatMap(item => {
        const components = item.entry.components.length > 0 ? item.entry.components : [item.entry];
        const apiFunctions = item.entry.functions.flatMap((fn): (SoupCall | SoupFunction)[] =>
            fn.apiFunctions.length > 0 ? fn.apiFunctions : [fn],
        );
        const shippedRevs = item.shippedVersions.map(v => v.revision);
        return item.requirements.map(req => ({ item, req, components, apiFunctions, shippedRevs }));
    }).filter(({ item, req, components, apiFunctions }) => {
        if (!term) return true;
        return [
            item.entry.name, item.entry.ref, req.name, req.ref, req.text,
            ...components.map(c => c.name),
            ...apiFunctions.map(f => f.name),
            ...req.tests.map(t => t.name),
        ].some(t => t?.toLowerCase().includes(term));
    });

    if (rows.length === 0) {
        return <p className="dh-muted">{term ? 'No traceability row matches that search.' : `No SOUP requirements linked in ${view.system.name} yet.`}</p>;
    }

    if (mode === 'tiles') {
        return (
            <div data-testid="soup-traceability-tiles">
                <TileList
                    view="tiles"
                    label="SOUP traceability"
                    columns={['Requirement', 'Coverage']}
                    glyph={GLYPHS.workflow}
                    items={rows.map(({ item, req, apiFunctions }) => ({
                        id: `${item.entry.id}:${req.id}`,
                        title: req.ref ? `${req.ref} ${req.name}` : req.name,
                        meta: [
                            item.entry.name,
                            apiFunctions.length > 0 ? `${apiFunctions.length} API` : 'No API',
                            req.tests.length > 0 ? `${req.tests.length} test${req.tests.length === 1 ? '' : 's'}` : 'No test',
                        ].join(' · '),
                        onOpen: () => show({ type: 'element-detail', elementId: req.id }),
                    }))}
                />
            </div>
        );
    }

    return (
        <div className="soup-card" data-testid="soup-traceability-table">
            <table className="dh-table soup-table">
                <thead>
                    <tr>
                        <th>SOUP requirement</th>
                        <th>SOUP component</th>
                        <th>SOUP API / function</th>
                        <th>Unit / verification tests</th>
                        <th>Evidence</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.flatMap(({ item, req, components, apiFunctions, shippedRevs }) =>
                        testRows(`${item.entry.id}:${req.id}`, req, shippedRevs, rowSpan => (
                            <>
                                <td rowSpan={rowSpan}><RequirementLabel of={req} /></td>
                                <td rowSpan={rowSpan}>
                                    <Open to={item.entry} strong />
                                    {components.filter(c => c.id !== item.entry.id).map(comp => (
                                        <div key={comp.id} className="soup-muted"><Open to={comp} /></div>
                                    ))}
                                </td>
                                <td rowSpan={rowSpan}>
                                    {apiFunctions.length === 0 ? (
                                        <span className="soup-badge soup-badge--gap">No API / function</span>
                                    ) : (
                                        apiFunctions.map(fn => (
                                            <div key={fn.id}>{'versions' in fn ? <ApiCall call={fn} shipped={shippedRevs} /> : <Open to={fn} />}</div>
                                        ))
                                    )}
                                </td>
                            </>
                        ), true),
                    )}
                </tbody>
            </table>
        </div>
    );
}

function SystemSoupRisk({ view, search, mode }: { view: SoupSystemView; search: string; mode: 'tiles' | 'table' }) {
    const { show } = useNavigation();
    const term = search.trim().toLowerCase();
    const factOf = (item: SoupSystemItem, pattern: RegExp) =>
        item.entry.facts.find(f => pattern.test(f.label))?.value;

    const failureRows = view.items.flatMap(item =>
        item.failureModes.map(fm => ({
            item,
            fm,
            safetyClass: factOf(item, /safety class/i),
            integration: factOf(item, /integration/i),
            acceptance: factOf(item, /risk acceptance/i),
        })),
    ).filter(({ item, fm, safetyClass, integration, acceptance }) => {
        if (!term) return true;
        return [
            item.entry.name, item.entry.ref, fm.name, fm.ref, fm.effect,
            safetyClass, integration, acceptance,
            ...fm.mitigations.map(m => m.name),
        ].some(t => t?.toLowerCase().includes(term));
    });

    const unclassifiedCount = view.items.filter(item => !factOf(item, /safety class/i)).length;
    const withoutRiskCount = view.items.filter(item => item.failureModes.length === 0).length;

    if (failureRows.length === 0) {
        return (
            <div data-testid="soup-risk-empty">
                <p className="dh-muted">
                    {term
                        ? 'No SOUP failure mode or risk matches that search.'
                        : `No SOUP failure modes recorded in ${view.system.name} yet.`}
                </p>
                {!term && view.items.length > 0 && (
                    <p className="soup-muted">
                        {withoutRiskCount} of {view.items.length} SOUP item{view.items.length === 1 ? '' : 's'} have no failure mode linked; {unclassifiedCount} have no safety class set. Use <strong>+ Add failure mode</strong> above to record SOUP failure modes and risk controls (IEC 62304 §7.1.2).
                    </p>
                )}
            </div>
        );
    }

    if (mode === 'tiles') {
        return (
            <div data-testid="soup-risk-tiles">
                <TileList
                    view="tiles"
                    label="SOUP failure modes & risks"
                    columns={['Failure mode', 'Summary']}
                    glyph={GLYPHS.element}
                    items={failureRows.map(({ item, fm, safetyClass }) => ({
                        id: `${item.entry.id}:${fm.id}`,
                        title: fm.ref ? `${fm.ref} ${fm.name}` : fm.name,
                        meta: [
                            item.entry.name,
                            safetyClass,
                            fm.mitigations.length > 0 ? `${fm.mitigations.length} mitigation${fm.mitigations.length === 1 ? '' : 's'}` : 'No mitigation',
                        ].filter(Boolean).join(' · '),
                        onOpen: () => show({ type: 'element-detail', elementId: fm.id }),
                    }))}
                />
                {withoutRiskCount > 0 && (
                    <p className="soup-muted" style={{ marginTop: 12 }}>
                        {withoutRiskCount} other SOUP item{withoutRiskCount === 1 ? '' : 's'} in {view.system.name} have no failure modes recorded yet.
                    </p>
                )}
            </div>
        );
    }

    return (
        <div className="soup-card" data-testid="soup-risk-table">
            <table className="dh-table soup-table">
                <thead>
                    <tr>
                        <th>Failure mode (IEC 62304 §7.1.2)</th>
                        <th>SOUP</th>
                        <th>Safety class &amp; segregation (§5.3.5)</th>
                        <th>Mitigations / risk controls</th>
                        <th>Risk acceptance</th>
                    </tr>
                </thead>
                <tbody>
                    {failureRows.map(({ item, fm, safetyClass, integration, acceptance }) => (
                        <tr key={`${item.entry.id}:${fm.id}`}>
                            <td>
                                {fm.ref && <span className="soup-code">{fm.ref} </span>}
                                <Open to={fm} strong />
                                {fm.effect && <div className="soup-muted">{fm.effect}</div>}
                            </td>
                            <td>
                                <Open to={item.entry} strong />
                                {item.entry.ref && <div className="soup-code">{item.entry.ref}</div>}
                            </td>
                            <td>
                                {!safetyClass && !integration ? (
                                    <span className="soup-badge soup-badge--gap">Not classified</span>
                                ) : (
                                    <div>
                                        {safetyClass && <div><strong>{safetyClass}</strong></div>}
                                        {integration && <div className="soup-muted">{integration}</div>}
                                    </div>
                                )}
                            </td>
                            <td>
                                {fm.mitigations.length === 0 ? (
                                    <span className="soup-badge soup-badge--gap">No mitigation</span>
                                ) : (
                                    fm.mitigations.map(m => <div key={m.id}><Open to={m} /></div>)
                                )}
                            </td>
                            <td>{acceptance || <span className="soup-muted">—</span>}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {withoutRiskCount > 0 && (
                <p className="soup-muted" style={{ marginTop: 10 }}>
                    {withoutRiskCount} other SOUP item{withoutRiskCount === 1 ? '' : 's'} in {view.system.name} have no failure modes recorded yet.
                </p>
            )}
        </div>
    );
}
