// ─── What a SPECTRA assessment reads from the model ──────────────────────────
//
// The information that crosses each link, and the assets, with what the model states about how each is protected. They
// are the ones the export writes: read from MEMO's own flows, interfaces, ports and assets, and never entered here.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from 'react';
import { spectraTables, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink } from '../components/TileViews';
import { PageEmpty, PageSection } from '../components/ui/PageFrame';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import { BoundaryRow, useBoundary } from './assessed-boundary';
import { NOTE } from './triage-save';

const word = (value: unknown) => value ? attributeLabel(String(value).split('::').pop()!) : '';
const stated = (value: boolean | undefined) => value === undefined ? 'Not stated' : value ? 'Yes' : 'No';

export function SpectraAssertionsView({ items, systemId, term, onOpen }: { items: MemoElement[]; systemId: string; term: string; onOpen: (id: string) => void }) {
    const model = useModelStore(s => s.model)!;
    const boundary = useBoundary(items, systemId), { subject } = boundary;
    const made = useMemo(() => subject ? spectraTables(model, subject) : undefined, [model, subject]);
    const name = (id: string) => model.elements[id]?.name ?? id.split('::').pop()!;
    const has = (...texts: (string | undefined)[]) => !term || texts.some(text => text?.toLowerCase().includes(term.trim().toLowerCase()));
    const link = (id: string) => <TableLink key={id} onOpen={() => onOpen(id)}>{name(id)}</TableLink>;

    if (!made) return <><BoundaryRow {...boundary} /><PageEmpty title="Choose a system" text="The SPECTRA tables are worked out for one system at a time." /></>;
    if (!made.tables.length) return <PageEmpty title="No SPECTRA mapping" text={made.gaps[0]?.text ?? ''} />;

    const exchanges = made.exchanges.filter(row => has(name(row.fromId), name(row.toId), row.itemName, row.linkName, row.protocol, word(row.classification)));
    const assets = made.assets.map(({ element, kinds, boundaryIds }) => ({
        element, kinds: kinds.map(kind => ontologyLabel(model.registries, kind)).join(', '), zones: boundaryIds.map(name).join(', '),
        needs: (['confidentialityNeed', 'integrityNeed', 'availabilityNeed'] as const).map(need => word(element.attributes?.[need]) || 'Not stated'),
    })).filter(row => has(row.element.name, row.element.shortId, row.kinds, row.zones));

    return (
        <>
            <BoundaryRow {...boundary} />
            <PageSection title="Information exchanged" note={String(exchanges.length)}>
                {exchanges.length === 0 ? <p style={NOTE}>{made.exchanges.length ? 'None matches the filter.' : 'No link of this system says what it carries. Give its ports an item, or draw a flow.'}</p>
                    : <Table columns={['From', 'To', 'Item', 'Over', 'Protocol', 'Classification', 'Encrypted', 'Authenticated', 'Boundary']} rows={exchanges.map(row => ({
                        id: [row.linkId, row.fromId, row.toId, row.itemId, ...row.flowIds].join(' '),
                        cells: [link(row.fromId), link(row.toId), model.elements[row.itemId] ? link(row.itemId) : row.itemName, row.linkName,
                            row.protocol || 'Not stated', word(row.classification) || 'Not stated', stated(row.encrypted), stated(row.authenticated), row.crossesBoundary ? 'Crosses it' : 'Inside'],
                    }))} />}
            </PageSection>
            <PageSection title="Assets" note={String(assets.length)}>
                {assets.length === 0 ? <p style={NOTE}>{made.assets.length ? 'None matches the filter.' : 'No cybersecurity asset in this system yet.'}</p>
                    : <Table columns={['ID', 'Asset', 'Held by or in', 'Trust boundary', 'Confidentiality', 'Integrity', 'Availability']} rows={assets.map(({ element, kinds, zones, needs }) => ({
                        id: element.id, onOpen: () => onOpen(element.id),
                        cells: [element.shortId ?? '—', link(element.id), kinds || 'Not stated', zones || 'Not stated', ...needs],
                    }))} />}
            </PageSection>
        </>
    );
}
