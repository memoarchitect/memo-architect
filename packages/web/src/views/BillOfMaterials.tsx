// ─── SBOM and BOM ────────────────────────────────────────────────────────────
//
// The bill of the whole model: the software bill of materials (every software element and SOUP item) and the bill of
// materials (every physical element), one row for each part with how many the model uses. It is the roll-up the System
// page's Software and Hardware tabs show for one system (lib/hierarchy-explore.ts). A column is shown when a row has a
// value for it. A software bill of materials the model declares is listed as declared, above the roll-up.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { relationshipsOfType, type MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { hardwareBill, softwareBill, type BillRow } from '../lib/hierarchy-explore';
import { layerMember } from '../lib/layer-read-view';
import { attributeLabel } from '../lib/ontology-labels';
import type { PartFamily } from '../lib/part-families';
import { soupLibrary } from '../lib/soup-page';
import { Table, TableLink } from '../components/TileViews';
import { SearchField } from '../components/ui/Controls';
import { PageEmpty, PageFrame, PageSection } from '../components/ui/PageFrame';

const BILLS: Record<PartFamily, { title: string; about: string; part: string; columns: string[]; none: string }> = {
    software: { title: 'Software bill of materials (SBOM)', part: 'Component', columns: ['version', 'supplier', 'licenseExpression', 'packageUrl', 'integrationKind', 'documentationLevel'],
        about: 'Externally developed, OTS, and SOUP software components in the model, with their version, supplier, license and package URL.', none: 'The model declares no externally developed or SOUP software components.' },
    hardware: { title: 'Bill of materials (BOM)', part: 'Part', columns: ['partNumber', 'supplier'],
        about: 'Every hardware part of the model, with its part number and how many of it the model uses.', none: 'The model declares no hardware.' },
};
const SBOM_ENTRY_COLUMNS = ['componentName', 'version', 'supplier', 'licenseExpression', 'packageUrl', 'checksum'];
const EXTERNAL_SW_KINDS = ['SOUPSoftwareModule', 'OTSSoftwareModule', 'OTSSoftwareComponent', 'SBOMEntry'] as const;

/** Whether a software element is externally developed (SOUP, OTS, SBOM entry, or explicitly marked not internally developed). */
function isExternalSoftware(model: MemoModelDTO): (id: string) => boolean {
    const isExternalKind = layerMember(model, EXTERNAL_SW_KINDS);
    return id => {
        const el = model.elements[id];
        if (!el) return false;
        if (isExternalKind(el)) return true;
        const internal = el.attributes?.internallyDeveloped;
        return internal !== undefined && String(internal).toLowerCase() === 'false';
    };
}

/** The software bills of materials the model declares, each with its entries. */
function declaredBills(model: MemoModelDTO) {
    const isBill = layerMember(model, ['SoftwareBillOfMaterials']), isEntry = layerMember(model, ['SBOMEntry']);
    const parts = relationshipsOfType(model, 'composes');
    return Object.values(model.elements).filter(isBill).map(bill => ({
        bill, entries: parts.filter(link => link.sourceId === bill.id).map(link => model.elements[link.targetId]).filter(entry => entry && isEntry(entry)),
    })).filter(({ entries }) => entries.length);
}

export function BillOfMaterials({ family }: { family: PartFamily }) {
    const model = useModelStore(s => s.model);
    const navigate = useNavigate();
    const [search, setSearch] = useState('');
    const bill = BILLS[family];
    const rows = useMemo<BillRow[]>(() => {
        if (!model) return [];
        const ids = Object.keys(model.elements);
        if (family === 'hardware') return hardwareBill(model, ids);
        // SBOM lists only externally developed, OTS, and SOUP components — never internal software modules.
        const external = isExternalSoftware(model);
        // A SOUP item's version is a release of it, so it is read where the SOUP page reads it.
        const versions = new Map(soupLibrary(model).entries.map(entry => [entry.id, entry.versions.map(version => version.revision).filter(Boolean).join(', ')]));
        return softwareBill(model, ids)
            .filter(row => external(row.id) || external(row.targetId))
            .map(row => ({ ...row, version: row.version || versions.get(row.targetId) || versions.get(row.id) || undefined }));
    }, [model, family]);
    const declared = useMemo(() => model && family === 'software' ? declaredBills(model) : [], [model, family]);
    if (!model) return <p role="status">Loading the bill of materials…</p>;

    const open = (id: string) => {
        const state = useModelStore.getState();
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'explore', nodeId: id });
        navigate(`/explore?node=${encodeURIComponent(id)}`);
    };
    const value = (row: BillRow, column: string) => column === 'version' ? row.version ?? '' : row.attributes[column] ?? '';
    const columns = bill.columns.filter(column => rows.some(row => value(row, column)));
    const counted = rows.some(row => row.qty > 1);
    const term = search.trim().toLowerCase();
    const shown = term ? rows.filter(row => [row.name, row.kindLabel, row.shortId, row.parentName, ...columns.map(column => value(row, column))].some(text => text?.toLowerCase().includes(term))) : rows;

    return <div data-testid={family === 'software' ? 'sbom-page' : 'bom-page'} style={{ display: 'contents' }}>
        <PageFrame wide title={bill.title} about={bill.about}
            tools={rows.length > 0 && <SearchField value={search} onChange={setSearch} placeholder={family === 'software' ? 'Find a component, supplier, license…' : 'Find a part, part number, kind…'} />}>
            {declared.map(({ bill: document, entries }) => <PageSection key={document.id} title={document.name} note={`${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`}>
                <Table columns={SBOM_ENTRY_COLUMNS.map(attributeLabel)} rows={entries.map(entry => ({
                    id: entry.id, onOpen: () => open(entry.id),
                    cells: SBOM_ENTRY_COLUMNS.map((column, index) => index ? entry.attributes?.[column] : <TableLink onOpen={() => open(entry.id)}>{entry.attributes?.[column] || entry.name}</TableLink>),
                }))} />
            </PageSection>)}
            {!rows.length ? <PageEmpty title={bill.none} />
                : !shown.length ? <PageEmpty title="Nothing matches that search." />
                : <PageSection title={family === 'software' ? 'Components' : 'Parts'} note={shown.length === rows.length ? String(rows.length) : `${shown.length} of ${rows.length}`}>
                    <Table columns={[bill.part, 'Kind', ...(counted ? ['Usages'] : []), ...columns.map(attributeLabel), 'Part of', 'Description']} rows={shown.map(row => ({
                        id: row.id, onOpen: () => open(row.targetId),
                        cells: [<TableLink onOpen={() => open(row.targetId)}>{row.name}</TableLink>, row.kindLabel, ...(counted ? [row.qty] : []), ...columns.map(column => value(row, column)), row.parentName, row.doc],
                    }))} />
                </PageSection>}
        </PageFrame>
    </div>;
}
