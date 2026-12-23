// ─── SBOM and BOM ────────────────────────────────────────────────────────────
//
// Software bill of materials (SBOM): declared SoftwareBillOfMaterials records
// and their SBOMEntry inventory (CycloneDX / SPDX), with CycloneDX JSON import.
// Distinct from SOUP (/soup), which tracks direct third-party dependencies with
// IEC 62304 anomaly and risk properties.
//
// Bill of materials (BOM): hardware parts roll-up across the model.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { relationshipsOfType, type MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { requestSbomImport } from '../store/ws-client';
import { hardwareBill, type BillRow } from '../lib/hierarchy-explore';
import { layerMember } from '../lib/layer-read-view';
import { attributeLabel } from '../lib/ontology-labels';
import type { PartFamily } from '../lib/part-families';
import { generateSbomSysml, parseCycloneDxJson, type ParsedCycloneDxSbom } from '../lib/cyclonedx';
import { Table, TableLink, TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SearchField } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { COLOR, FONT } from '../styles/tokens';

const BILLS: Record<'software' | 'hardware', { title: string; about: string; part: string; columns: string[]; none: string }> = {
    software: {
        title: 'Software bill of materials (SBOM)',
        part: 'Component',
        columns: ['version', 'supplier', 'licenseExpression', 'packageUrl'],
        about: 'Declared Software Bill of Materials (CycloneDX / SPDX) inventory entries. Direct third-party SOUP dependencies are managed separately on the SOUP page.',
        none: 'No SBOM declared yet. Import a CycloneDX JSON file to add one to the model.',
    },
    hardware: {
        title: 'Bill of materials (BOM)',
        part: 'Part',
        columns: ['partNumber', 'supplier'],
        about: 'Every hardware part of the model, with its part number and how many of it the model uses.',
        none: 'The model declares no hardware.',
    },
};

const SBOM_ENTRY_COLUMNS = ['componentName', 'version', 'supplier', 'licenseExpression', 'packageUrl', 'checksum'];

/** The software bills of materials the model declares, each with its entries. */
function declaredBills(model: MemoModelDTO) {
    const isBill = layerMember(model, ['SoftwareBillOfMaterials']), isEntry = layerMember(model, ['SBOMEntry']);
    const parts = relationshipsOfType(model, 'composes');
    return Object.values(model.elements).filter(isBill).map(bill => ({
        bill,
        entries: parts
            .filter(link => link.sourceId === bill.id)
            .map(link => model.elements[link.targetId])
            .filter(entry => entry && isEntry(entry)),
    })).filter(({ entries }) => entries.length);
}

export function BillOfMaterials({ family }: { family: 'software' | 'hardware' }) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const headerWorkspace = useModelStore(s => s.workspace);
    const navigate = useNavigate();
    const [search, setSearch] = useState('');
    const [selectedSystem, setSelectedSystem] = useState<string>('');
    const [hwView, setHwView] = useState<'table' | 'tiles' | 'diagram'>('table');
    const [draft, setDraft] = useState<{ parsed: ParsedCycloneDxSbom } | null>(null);
    const [importError, setImportError] = useState<string | null>(null);
    const [importStatus, setImportStatus] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const bill = BILLS[family];
    const writable = connected && !pinned;

    const realSystems = useMemo(() => {
        const ws = model?.workspaceMembership?.workspaces ?? [];
        return ws
            .filter(w => w.scope !== 'virtual' && Boolean(model?.elements[w.root]))
            .sort((x, y) => Number(y.scope === 'sos') - Number(x.scope === 'sos') || x.name.localeCompare(y.name, undefined, { numeric: true }));
    }, [model]);

    const activeSystemId = selectedSystem || (headerWorkspace && realSystems.some(w => w.root === headerWorkspace) ? headerWorkspace : '');
    const activeSystem = realSystems.find(w => w.root === activeSystemId);

    const hwRows = useMemo<BillRow[]>(() => {
        if (!model || family !== 'hardware') return [];
        return hardwareBill(model, Object.keys(model.elements));
    }, [model, family]);

    const declared = useMemo(() => (model && family === 'software' ? declaredBills(model) : []), [model, family]);
    if (!model) return <p role="status">Loading the bill of materials…</p>;

    const open = (id: string) => {
        const state = useModelStore.getState();
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'explore', nodeId: id });
        navigate(`/explore?node=${encodeURIComponent(id)}`);
    };

    const onPickCycloneDx = async (file: File | undefined) => {
        if (!file) return;
        setImportError(null);
        setImportStatus(null);
        try {
            const text = await file.text();
            const parsed = parseCycloneDxJson(text, file.name);
            setDraft({ parsed });
        } catch (err) {
            setDraft(null);
            setImportError(err instanceof Error ? err.message : String(err));
        }
    };

    const generated = draft
        ? generateSbomSysml(draft.parsed, activeSystem ? { id: activeSystem.root, name: activeSystem.name } : undefined)
        : null;

    const saveCycloneDx = async () => {
        if (!draft || !generated || !writable || saving || !activeSystem) return;
        setSaving(true);
        setImportError(null);
        setImportStatus(null);
        try {
            const res = await requestSbomImport(generated.fileName, generated.sysml);
            if (res.error) {
                setImportError(res.error);
            } else {
                setImportStatus(`Saved ${draft.parsed.entries.length} SBOM entries for ${activeSystem.name} to ${res.path ?? generated.fileName}. Rebuilding model…`);
                setDraft(null);
            }
        } catch (err) {
            setImportError(err instanceof Error ? err.message : String(err));
        } finally {
            setSaving(false);
        }
    };

    const term = search.trim().toLowerCase();

    if (family === 'software') {
        const membership = model.workspaceMembership?.membership ?? {};
        const scopedDeclared = activeSystemId
            ? declared.filter(({ bill: doc }) => {
                const holders = membership[doc.id] ?? [];
                return holders.includes(activeSystemId) || holders.length === 0;
            })
            : declared;

        const filteredDeclared = scopedDeclared.map(({ bill: doc, entries }) => ({
            bill: doc,
            entries: term
                ? entries.filter(entry =>
                    [entry.name, ...SBOM_ENTRY_COLUMNS.map(col => entry.attributes?.[col] ?? '')]
                        .some(v => v.toLowerCase().includes(term)),
                )
                : entries,
        })).filter(({ entries }) => entries.length > 0 || !term);

        const totalEntries = scopedDeclared.reduce((sum, item) => sum + item.entries.length, 0);

        return (
            <div data-testid="sbom-page" style={{ display: 'contents' }}>
                <PageFrame
                    wide
                    title={bill.title}
                    about={bill.about}
                    tools={
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <SystemSelect
                                tree
                                label="System"
                                leading={[{ value: '', label: 'All systems' }]}
                                choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                                value={activeSystemId}
                                onChange={setSelectedSystem}
                            />
                            {totalEntries > 0 && (
                                <SearchField value={search} onChange={setSearch} placeholder="Find an SBOM component, supplier, purl…" />
                            )}
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".json,.cdx.json,application/json"
                                style={{ display: 'none' }}
                                onChange={e => {
                                    void onPickCycloneDx(e.target.files?.[0]);
                                    e.target.value = '';
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                style={{
                                    padding: '7px 14px', borderRadius: 8, border: `1px solid ${COLOR.accent}`,
                                    background: COLOR.accent, color: '#fff', fontSize: FONT.xs, fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                Import CycloneDX SBOM
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const state = useModelStore.getState();
                                    state.setActiveMode('dashboard');
                                    state.setActiveView({ type: 'soup' });
                                    navigate('/soup');
                                }}
                                style={{
                                    padding: '7px 12px', borderRadius: 8, border: `1px solid ${COLOR.border}`,
                                    background: COLOR.surface, color: COLOR.primary, fontSize: FONT.xs, fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                Open SOUP (direct dependencies)
                            </button>
                        </div>
                    }
                >
                    {importError && <p role="alert" style={{ fontSize: FONT.sm, color: '#B42318', margin: '0 0 12px' }}>{importError}</p>}
                    {importStatus && <p role="status" style={{ fontSize: FONT.sm, color: '#1B7F4B', margin: '0 0 12px' }}>{importStatus}</p>}

                    {draft && generated && (
                        <PageSection
                            title={`CycloneDX import preview · ${draft.parsed.title}`}
                            note={`CycloneDX ${draft.parsed.specVersion} · ${draft.parsed.entries.length} ${draft.parsed.entries.length === 1 ? 'component' : 'components'}${activeSystem ? ` · System: ${activeSystem.name}` : ''}`}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    disabled={!writable || saving || !activeSystem}
                                    onClick={() => void saveCycloneDx()}
                                    style={{
                                        padding: '7px 14px', borderRadius: 8, border: 0,
                                        background: writable && activeSystem ? COLOR.accent : COLOR.border, color: '#fff',
                                        fontSize: FONT.xs, fontWeight: 600, cursor: writable && !saving && activeSystem ? 'pointer' : 'not-allowed',
                                    }}
                                >
                                    {saving ? 'Saving…' : activeSystem ? `Save for ${activeSystem.name} (model/sbom/${generated.fileName})` : 'Select a System above to save'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDraft(null)}
                                    style={{
                                        padding: '7px 12px', borderRadius: 8, border: `1px solid ${COLOR.border}`,
                                        background: COLOR.surface, color: COLOR.secondary, fontSize: FONT.xs, cursor: 'pointer',
                                    }}
                                >
                                    Cancel
                                </button>
                                {!activeSystem && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Choose a System above first so the SBOM is associated with that system.</span>}
                                {!writable && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Connect to a writable project to save into the model.</span>}
                            </div>
                            <Table
                                columns={SBOM_ENTRY_COLUMNS.map(attributeLabel)}
                                rows={draft.parsed.entries.slice(0, 50).map((entry, idx) => ({
                                    id: `${entry.bomReference || entry.componentName}-${idx}`,
                                    cells: [entry.componentName, entry.version, entry.supplier, entry.licenseExpression, entry.packageUrl, entry.checksum],
                                }))}
                            />
                            {draft.parsed.entries.length > 50 && (
                                <p style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 8 }}>
                                    Showing first 50 of {draft.parsed.entries.length} components. All {draft.parsed.entries.length} will be saved.
                                </p>
                            )}
                        </PageSection>
                    )}

                    {declared.length === 0 && !draft ? (
                        <PageEmpty title="No SBOM declared yet" text={bill.none} />
                    ) : filteredDeclared.length === 0 ? (
                        <PageEmpty title="Nothing matches that search." />
                    ) : (
                        filteredDeclared.map(({ bill: document, entries }) => (
                            <PageSection
                                key={document.id}
                                title={document.name}
                                note={`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}${document.attributes?.specVersion ? ` · CycloneDX ${document.attributes.specVersion}` : ''}`}
                            >
                                <Table
                                    columns={SBOM_ENTRY_COLUMNS.map(attributeLabel)}
                                    rows={entries.map(entry => ({
                                        id: entry.id,
                                        onOpen: () => open(entry.id),
                                        cells: SBOM_ENTRY_COLUMNS.map((column, index) =>
                                            index
                                                ? entry.attributes?.[column]
                                                : <TableLink onOpen={() => open(entry.id)}>{entry.attributes?.[column] || entry.name}</TableLink>,
                                        ),
                                    }))}
                                />
                            </PageSection>
                        ))
                    )}
                </PageFrame>
            </div>
        );
    }

    // Hardware Bill of Materials (BOM)
    const membership = model.workspaceMembership?.membership ?? {};
    const scopedHwRows = activeSystemId
        ? hwRows.filter(row => {
            const holders = membership[row.targetId] ?? membership[row.id] ?? [];
            return holders.includes(activeSystemId) || row.targetId === activeSystemId;
        })
        : hwRows;
    const value = (row: BillRow, column: string) => (column === 'version' ? row.version ?? '' : row.attributes[column] ?? '');
    const columns = bill.columns.filter(column => scopedHwRows.some(row => value(row, column)));
    const counted = scopedHwRows.some(row => row.qty > 1);
    const shown = term
        ? scopedHwRows.filter(row => [row.name, row.kindLabel, row.shortId, row.parentName, ...columns.map(column => value(row, column))].some(text => text?.toLowerCase().includes(term)))
        : scopedHwRows;

    const hwTreeBranches: DecompositionNode[] = hwView !== 'diagram' ? [] : (() => {
        const byId = new Map(shown.map(r => [r.targetId, r]));
        const childrenOf = new Map<string, BillRow[]>();
        const hasParent = new Set<string>();
        for (const rel of relationshipsOfType(model, 'composes')) {
            const parent = byId.get(rel.sourceId);
            const child = byId.get(rel.targetId);
            if (parent && child && parent.targetId !== child.targetId) {
                const list = childrenOf.get(parent.targetId) ?? [];
                if (!list.some(item => item.targetId === child.targetId)) list.push(child);
                childrenOf.set(parent.targetId, list);
                hasParent.add(child.targetId);
            }
        }
        const toNode = (row: BillRow, seen: Set<string>): DecompositionNode => {
            const nextSeen = new Set([...seen, row.targetId]);
            const kids = (childrenOf.get(row.targetId) ?? [])
                .filter(child => !nextSeen.has(child.targetId))
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
            const meta = [
                row.kindLabel,
                row.qty > 1 ? `×${row.qty}` : undefined,
                value(row, 'partNumber') || undefined,
            ].filter((x): x is string => Boolean(x));
            return {
                id: row.targetId,
                label: row.name,
                meta,
                children: kids.map(child => toNode(child, nextSeen)),
            };
        };
        return shown
            .filter(row => !hasParent.has(row.targetId))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
            .map(row => toNode(row, new Set()));
    })();

    return (
        <div data-testid="bom-page" style={{ display: 'contents' }}>
            <PageFrame
                wide
                title={bill.title}
                about={bill.about}
                tools={
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', width: '100%', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            {realSystems.length > 0 && (
                                <SystemSelect
                                    tree
                                    label="System"
                                    leading={[{ value: '', label: 'Whole model' }]}
                                    choices={realSystems.map(w => ({ key: w.root, value: w.root, label: w.name, depth: w.scope === 'sos' ? 0 : 1 }))}
                                    value={activeSystemId}
                                    onChange={setSelectedSystem}
                                />
                            )}
                            {scopedHwRows.length > 0 && (
                                <SearchField value={search} onChange={setSearch} placeholder="Find a part, part number, kind…" />
                            )}
                        </div>
                        {scopedHwRows.length > 0 && (
                            <ViewSwitch
                                views={['table', 'tiles', 'diagram'] as const}
                                labels={{ table: 'Table', tiles: 'Tiles', diagram: 'Tree' }}
                                value={hwView}
                                onChange={setHwView}
                            />
                        )}
                    </div>
                }
            >
                {!scopedHwRows.length ? (
                    <PageEmpty title={activeSystem ? `No hardware parts in ${activeSystem.name}.` : bill.none} />
                ) : !shown.length ? (
                    <PageEmpty title="Nothing matches that search." />
                ) : (
                    <PageSection title="Parts" note={shown.length === scopedHwRows.length ? String(scopedHwRows.length) : `${shown.length} of ${scopedHwRows.length}`}>
                        {hwView === 'table' ? (
                            <Table
                                columns={[bill.part, 'Kind', ...(counted ? ['Usages'] : []), ...columns.map(attributeLabel), 'Part of', 'Description']}
                                rows={shown.map(row => ({
                                    id: row.id,
                                    onOpen: () => open(row.targetId),
                                    cells: [<TableLink onOpen={() => open(row.targetId)}>{row.name}</TableLink>, row.kindLabel, ...(counted ? [row.qty] : []), ...columns.map(column => value(row, column)), row.parentName, row.doc],
                                }))}
                            />
                        ) : hwView === 'tiles' ? (
                            <TileList
                                view="tiles"
                                label="Hardware parts"
                                columns={[bill.part, 'Kind']}
                                glyph={GLYPHS.element}
                                items={shown.map((row): TileItem => ({
                                    id: row.id,
                                    title: row.name,
                                    meta: [row.kindLabel, row.qty > 1 ? `×${row.qty}` : undefined, value(row, 'partNumber') || undefined, row.parentName || undefined].filter(Boolean).join(' · '),
                                    glyph: GLYPHS.element,
                                    cells: [row.name, row.kindLabel],
                                    onOpen: () => open(row.targetId),
                                }))}
                            />
                        ) : (
                            <DecompositionTree
                                fit
                                rootLabel={activeSystem ? `${activeSystem.name} BOM` : 'Hardware BOM'}
                                branches={hwTreeBranches}
                                onSelect={open}
                            />
                        )}
                    </PageSection>
                )}
            </PageFrame>
        </div>
    );
}
