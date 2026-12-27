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
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { useModelStore } from '../store/model-store';
import { requestBomImport, requestSbomImport } from '../store/ws-client';
import { hardwareBill, type BillRow } from '../lib/hierarchy-explore';
import { layerMember } from '../lib/layer-read-view';
import { attributeLabel } from '../lib/ontology-labels';
import { inSystem } from '../lib/system-scope';
import { generateSbomSysml, parseCycloneDxJson, type ParsedCycloneDxSbom } from '../lib/cyclonedx';
import {
    flattenHardwareBom,
    generateHardwareBomSysml,
    parseHardwareBomJson,
    type FlatHardwareBomItem,
    type ParsedHardwareBom,
} from '../lib/hardware-bom';
import { TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { SystemSelect } from '../components/ui/SystemSelect';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { GLYPHS } from '../components/ui/Cards';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';
import { DataSheet, FilterToolbar, type SheetColumn } from '../components/ui-core';
import { ModelSheetTable, type ModelColumn } from '../components/widgets/ModelSheetTable';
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

const SBOM_ENTRY_COLUMNS = ['componentName', 'version', 'supplier', 'licenseExpression', 'packageUrl', 'checksum'] as const;

const SBOM_MODEL_COLUMNS: readonly ModelColumn[] = [
    {
        id: 'componentName',
        label: attributeLabel('componentName'),
        value: entry => entry.attributes?.componentName || entry.name,
    },
    { attribute: 'version' },
    { attribute: 'supplier' },
    { attribute: 'licenseExpression' },
    { attribute: 'packageUrl' },
    { attribute: 'checksum' },
];

type PreviewEntry = ParsedCycloneDxSbom['entries'][number];
const PREVIEW_COLUMNS: readonly SheetColumn<PreviewEntry>[] = [
    { id: 'componentName', label: attributeLabel('componentName'), value: e => e.componentName },
    { id: 'version', label: attributeLabel('version'), value: e => e.version },
    { id: 'supplier', label: attributeLabel('supplier'), value: e => e.supplier },
    { id: 'licenseExpression', label: attributeLabel('licenseExpression'), value: e => e.licenseExpression },
    { id: 'packageUrl', label: attributeLabel('packageUrl'), value: e => e.packageUrl },
    { id: 'checksum', label: attributeLabel('checksum'), value: e => e.checksum },
];

const HW_PREVIEW_COLUMNS: readonly SheetColumn<FlatHardwareBomItem>[] = [
    { id: 'name', label: 'Part', value: e => (e.depth > 0 ? `${'  '.repeat(e.depth)}↳ ${e.name}` : e.name) },
    { id: 'kind', label: 'Kind', value: e => e.kind },
    { id: 'partNumber', label: attributeLabel('partNumber'), value: e => e.partNumber },
    { id: 'revision', label: 'Rev', value: e => e.revision },
    { id: 'quantity', label: 'Qty', align: 'right', value: e => e.quantity },
    { id: 'supplier', label: attributeLabel('supplier'), value: e => e.supplier },
    { id: 'parent', label: 'Parent', value: e => e.parentName },
];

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

    const systemScope = useSystemScopedElements({ scope: 'sos-and-system', defaultToMostPopulated: false });
    const [selectedSystem, setSelectedSystem] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [hwView, setHwView] = useState<'table' | 'tiles' | 'diagram'>('table');
    const [draft, setDraft] = useState<{ parsed: ParsedCycloneDxSbom } | null>(null);
    const [hwDraft, setHwDraft] = useState<{ parsed: ParsedHardwareBom; flat: FlatHardwareBomItem[] } | null>(null);
    const [importError, setImportError] = useState<string | null>(null);
    const [importStatus, setImportStatus] = useState<string | null>(null);
    /** The save was refused because an earlier import has the file; the message offers to replace it. */
    const [replacing, setReplacing] = useState(false);
    const [saving, setSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const hwFileInputRef = useRef<HTMLInputElement>(null);

    const bill = BILLS[family];
    const writable = connected && !pinned;

    const activeSystemId = selectedSystem !== null
        ? selectedSystem
        : (headerWorkspace && systemScope.choices.some(c => c.value === headerWorkspace) ? headerWorkspace : '');
    const activeSystemChoice = systemScope.choices.find(c => c.value === activeSystemId);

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
        setReplacing(false);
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
        ? generateSbomSysml(draft.parsed, activeSystemChoice ? { id: activeSystemChoice.value, name: activeSystemChoice.label } : undefined)
        : null;

    const saveCycloneDx = async (replace = false) => {
        if (!draft || !generated || !writable || saving || !activeSystemChoice) return;
        setSaving(true);
        setImportError(null);
        setReplacing(false);
        setImportStatus(null);
        try {
            const res = await requestSbomImport(generated.fileName, generated.sysml, replace);
            if (res.error) {
                setImportError(res.error);
                setReplacing(res.exists !== undefined);
            } else {
                setImportStatus(`Saved ${draft.parsed.entries.length} SBOM entries for ${activeSystemChoice.label} to ${res.path ?? generated.fileName}. Rebuilding model…`);
                setDraft(null);
            }
        } catch (err) {
            setImportError(err instanceof Error ? err.message : String(err));
        } finally {
            setSaving(false);
        }
    };

    const onPickHardwareBom = async (file: File | undefined) => {
        if (!file) return;
        setImportError(null);
        setReplacing(false);
        setImportStatus(null);
        try {
            const text = await file.text();
            const parsed = parseHardwareBomJson(text, file.name);
            setHwDraft({ parsed, flat: flattenHardwareBom(parsed.items) });
        } catch (err) {
            setHwDraft(null);
            setImportError(err instanceof Error ? err.message : String(err));
        }
    };

    const generatedHw = hwDraft
        ? generateHardwareBomSysml(hwDraft.parsed, activeSystemChoice ? { id: activeSystemChoice.value, name: activeSystemChoice.label } : undefined)
        : null;

    const saveHardwareBom = async (replace = false) => {
        if (!hwDraft || !generatedHw || !writable || saving) return;
        setSaving(true);
        setImportError(null);
        setReplacing(false);
        setImportStatus(null);
        try {
            const res = await requestBomImport(generatedHw.fileName, generatedHw.sysml, replace);
            if (res.error) {
                setImportError(res.error);
                setReplacing(res.exists !== undefined);
            } else {
                const scopeNote = activeSystemChoice ? ` for ${activeSystemChoice.label}` : '';
                setImportStatus(`Saved ${hwDraft.parsed.totalCount} BOM part${hwDraft.parsed.totalCount === 1 ? '' : 's'}${scopeNote} to ${res.path ?? generatedHw.fileName}. Rebuilding model…`);
                setHwDraft(null);
            }
        } catch (err) {
            setImportError(err instanceof Error ? err.message : String(err));
        } finally {
            setSaving(false);
        }
    };

    const term = search.trim().toLowerCase();
    const belongsToActive = activeSystemId ? inSystem(model, activeSystemId, { includeShared: true }) : null;

    if (family === 'software') {
        const membership = model.workspaceMembership?.membership ?? {};
        const scopedDeclared = activeSystemId
            ? declared.filter(({ bill: doc }) => {
                const holders = membership[doc.id] ?? [];
                return belongsToActive!(doc) || holders.length === 0;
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
                        <>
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
                            <FilterToolbar
                                label="SBOM filters"
                                picker={
                                    <SystemSelect
                                        tree
                                        label="System"
                                        leading={[{ value: '', label: 'All systems' }]}
                                        choices={systemScope.choices}
                                        value={activeSystemId}
                                        onChange={next => setSelectedSystem(next)}
                                    />
                                }
                                search={totalEntries > 0 ? { value: search, onChange: setSearch, placeholder: 'Find an SBOM component, supplier, purl…' } : undefined}
                                actions={[
                                    { label: 'Import CycloneDX SBOM', onClick: () => fileInputRef.current?.click() },
                                    {
                                        label: 'Open SOUP (direct dependencies)',
                                        onClick: () => {
                                            const state = useModelStore.getState();
                                            state.setActiveMode('dashboard');
                                            state.setActiveView({ type: 'soup' });
                                            navigate('/soup');
                                        },
                                    },
                                ]}
                            />
                        </>
                    }
                >
                    {importError && (
                        <p role="alert" style={{ fontSize: FONT.sm, color: '#B42318', margin: '0 0 12px' }}>
                            {importError}
                            {replacing && <>{' '}<button type="button" disabled={saving} onClick={() => void saveCycloneDx(true)}
                                style={{ border: 0, padding: 0, background: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontSize: FONT.sm }}>
                                Replace the earlier import
                            </button></>}
                        </p>
                    )}
                    {importStatus && <p role="status" style={{ fontSize: FONT.sm, color: '#1B7F4B', margin: '0 0 12px' }}>{importStatus}</p>}

                    {draft && generated && (
                        <PageSection
                            title={`CycloneDX import preview · ${draft.parsed.title}`}
                            note={`CycloneDX ${draft.parsed.specVersion} · ${draft.parsed.entries.length} ${draft.parsed.entries.length === 1 ? 'component' : 'components'}${activeSystemChoice ? ` · System: ${activeSystemChoice.label}` : ''}`}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                                <button
                                    type="button"
                                    disabled={!writable || saving || !activeSystemChoice}
                                    onClick={() => void saveCycloneDx()}
                                    style={{
                                        padding: '7px 14px', borderRadius: 8, border: 0,
                                        background: writable && activeSystemChoice ? COLOR.accent : COLOR.border, color: '#fff',
                                        fontSize: FONT.xs, fontWeight: 600, cursor: writable && !saving && activeSystemChoice ? 'pointer' : 'not-allowed',
                                    }}
                                >
                                    {saving ? 'Saving…' : activeSystemChoice ? `Save for ${activeSystemChoice.label} (model/sbom/${generated.fileName})` : 'Select a System above to save'}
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
                                {!activeSystemChoice && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Choose a System above first so the SBOM is associated with that system.</span>}
                                {!writable && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Connect to a writable project to save into the model.</span>}
                            </div>
                            <DataSheet
                                label="CycloneDX import preview"
                                columns={PREVIEW_COLUMNS}
                                rows={draft.parsed.entries.slice(0, 50)}
                                rowId={entry => `${entry.bomReference || entry.componentName}:${entry.version}:${entry.packageUrl}`}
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
                                <ModelSheetTable
                                    label={`${document.name} entries`}
                                    elements={entries}
                                    columns={SBOM_MODEL_COLUMNS}
                                    onOpen={entry => open(entry.id)}
                                    exportName={document.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
                                />
                            </PageSection>
                        ))
                    )}
                </PageFrame>
            </div>
        );
    }

    // Hardware Bill of Materials (BOM)
    const scopedHwRows = activeSystemId
        ? hwRows.filter(row => {
            const target = model.elements[row.targetId] ?? model.elements[row.id];
            return row.targetId === activeSystemId || (target ? belongsToActive!(target) : false);
        })
        : hwRows;
    const value = (row: BillRow, column: string) => (column === 'version' ? row.version ?? '' : row.attributes[column] ?? '');
    const columns = bill.columns.filter(column => scopedHwRows.some(row => value(row, column)));
    const counted = scopedHwRows.some(row => row.qty > 1);
    const shown = term
        ? scopedHwRows.filter(row => [row.name, row.kindLabel, row.shortId, row.parentName, ...columns.map(column => value(row, column))].some(text => text?.toLowerCase().includes(term)))
        : scopedHwRows;

    const hwSheetColumns: SheetColumn<BillRow>[] = [
        { id: 'name', label: bill.part, value: row => row.name },
        { id: 'kind', label: 'Kind', value: row => row.kindLabel },
        ...(counted ? [{ id: 'qty', label: 'Usages', align: 'right' as const, value: (row: BillRow) => row.qty }] : []),
        ...columns.map((column): SheetColumn<BillRow> => ({
            id: column,
            label: attributeLabel(column),
            value: row => value(row, column),
        })),
        { id: 'parent', label: 'Part of', value: row => row.parentName },
        { id: 'doc', label: 'Description', value: row => row.doc },
    ];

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
                    <>
                        <input
                            ref={hwFileInputRef}
                            type="file"
                            accept=".json,.bom.json,.cdx.json,application/json"
                            style={{ display: 'none' }}
                            onChange={e => {
                                void onPickHardwareBom(e.target.files?.[0]);
                                e.target.value = '';
                            }}
                        />
                        <FilterToolbar
                            label="BOM filters"
                            picker={systemScope.choices.length > 0 && (
                                <SystemSelect
                                    tree
                                    label="System"
                                    leading={[{ value: '', label: 'Whole model' }]}
                                    choices={systemScope.choices}
                                    value={activeSystemId}
                                    onChange={next => setSelectedSystem(next)}
                                />
                            )}
                            search={scopedHwRows.length > 0 ? { value: search, onChange: setSearch, placeholder: 'Find a part, part number, kind…' } : undefined}
                            actions={[
                                { label: 'Import BOM JSON', onClick: () => hwFileInputRef.current?.click() },
                            ]}
                            end={scopedHwRows.length > 0 && (
                                <ViewSwitch
                                    views={['table', 'tiles', 'diagram'] as const}
                                    labels={{ table: 'Table', tiles: 'Tiles', diagram: 'Tree' }}
                                    value={hwView}
                                    onChange={setHwView}
                                />
                            )}
                        />
                    </>
                }
            >
                {importError && (
                    <p role="alert" style={{ fontSize: FONT.sm, color: '#B42318', margin: '0 0 12px' }}>
                        {importError}
                        {replacing && <>{' '}<button type="button" disabled={saving} onClick={() => void saveHardwareBom(true)}
                            style={{ border: 0, padding: 0, background: 'none', color: 'inherit', textDecoration: 'underline', cursor: 'pointer', fontSize: FONT.sm }}>
                            Replace the earlier import
                        </button></>}
                    </p>
                )}
                {importStatus && <p role="status" style={{ fontSize: FONT.sm, color: '#1B7F4B', margin: '0 0 12px' }}>{importStatus}</p>}

                {hwDraft && generatedHw && (
                    <PageSection
                        title={`Hardware BOM JSON preview · ${hwDraft.parsed.title}`}
                        note={`${hwDraft.parsed.format === 'cyclonedx' ? 'CycloneDX' : 'JSON'} · ${hwDraft.parsed.totalCount} ${hwDraft.parsed.totalCount === 1 ? 'part' : 'parts'}${activeSystemChoice ? ` · System: ${activeSystemChoice.label}` : ''}`}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
                            <button
                                type="button"
                                disabled={!writable || saving}
                                onClick={() => void saveHardwareBom()}
                                style={{
                                    padding: '7px 14px', borderRadius: 8, border: 0,
                                    background: writable ? COLOR.accent : COLOR.border, color: '#fff',
                                    fontSize: FONT.xs, fontWeight: 600, cursor: writable && !saving ? 'pointer' : 'not-allowed',
                                }}
                            >
                                {saving ? 'Saving…' : activeSystemChoice ? `Save for ${activeSystemChoice.label} (model/bom/${generatedHw.fileName})` : `Save to model/bom/${generatedHw.fileName}`}
                            </button>
                            <button
                                type="button"
                                onClick={() => setHwDraft(null)}
                                style={{
                                    padding: '7px 12px', borderRadius: 8, border: `1px solid ${COLOR.border}`,
                                    background: COLOR.surface, color: COLOR.secondary, fontSize: FONT.xs, cursor: 'pointer',
                                }}
                            >
                                Cancel
                            </button>
                            {!writable && <span style={{ fontSize: FONT.xs, color: COLOR.muted }}>Connect to a writable project to save into the model.</span>}
                        </div>
                        <DataSheet
                            label="Hardware BOM JSON preview"
                            columns={HW_PREVIEW_COLUMNS}
                            rows={hwDraft.flat.slice(0, 50)}
                            rowId={entry => entry.path}
                        />
                        {hwDraft.flat.length > 50 && (
                            <p style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 8 }}>
                                Showing first 50 of {hwDraft.flat.length} parts. All {hwDraft.flat.length} will be saved.
                            </p>
                        )}
                    </PageSection>
                )}

                {!scopedHwRows.length && !hwDraft ? (
                    <PageEmpty title={activeSystemChoice ? `No hardware parts in ${activeSystemChoice.label}.` : bill.none} />
                ) : !shown.length ? (
                    <PageEmpty title="Nothing matches that search." />
                ) : (
                    <PageSection title="Parts" note={shown.length === scopedHwRows.length ? String(scopedHwRows.length) : `${shown.length} of ${scopedHwRows.length}`}>
                        {hwView === 'table' ? (
                            <DataSheet
                                label="Hardware bill of materials"
                                columns={hwSheetColumns}
                                rows={shown}
                                rowId={row => row.id}
                                onOpen={row => open(row.targetId)}
                                exportName="hardware-bom"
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
                                rootLabel={activeSystemChoice ? `${activeSystemChoice.label} BOM` : 'Hardware BOM'}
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
