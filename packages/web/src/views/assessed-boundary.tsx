// ─── What a security view is about: a system, or a boundary the model draws ──
//
// The attack surface and the SPECTRA tables are worked out for the same thing, so both choose it here and both export it.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { indexKinds, kindConformsTo, spectraFileName, spectraJson, spectraSysml, spectraTables, spectraZip, SPECTRA_BASIS, type MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table } from '../components/TileViews';
import { Sheet } from '../components/ui/Sheet';
import { downloadFile } from '../dhf/document-export';
import { FONT } from '../styles/tokens';
import { NOTE } from './triage-save';

export function useBoundary(items: MemoElement[], systemId: string) {
    const model = useModelStore(s => s.model)!;
    const [chosen, choose] = useState('');
    const scopes = useMemo(() => {
        const registry = indexKinds(model.registries?.kinds ?? []);
        return items.filter(item => kindConformsTo(item.kind, 'SecurityAssessmentScope', registry));
    }, [model, items]);
    // With no system chosen, the only boundary the model draws is the one to show.
    const scope = scopes.find(item => item.id === chosen) ?? (!systemId && scopes.length === 1 ? scopes[0] : undefined);
    return { scopes, scopeId: scope?.id, systemId, subject: scope?.id ?? systemId, choose };
}

/** The boundaries to choose from, and the export of the chosen one. */
export function BoundaryRow({ scopes, scopeId, systemId, subject, choose }: ReturnType<typeof useBoundary>) {
    const [exporting, setExporting] = useState(false);
    if (!subject && !scopes.length) return null;
    return (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div role="group" aria-label="Boundary" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {scopes.length > 0 && systemId && <button type="button" className="op-pill" aria-pressed={!scopeId} onClick={() => choose('')}>Whole system</button>}
                {scopes.map(item => <button key={item.id} type="button" className="op-pill" aria-pressed={scopeId === item.id} onClick={() => choose(item.id)}>{item.name}</button>)}
            </div>
            {subject && <button type="button" className="ui-pill" onClick={() => setExporting(true)}>Export SPECTRA tables…</button>}
            {exporting && subject && <SpectraSheet subjectId={subject} onClose={() => setExporting(false)} />}
        </div>
    );
}

const FORMATS = [{ id: 'csv', label: 'CSV tables (ZIP)' }, { id: 'json', label: 'JSON' }, { id: 'sysml', label: 'SysML' }] as const;

/** The tables an assessment starts from, in one download. */
function SpectraSheet({ subjectId, onClose }: { subjectId: string; onClose: () => void }) {
    const model = useModelStore(s => s.model)!;
    const [format, setFormat] = useState<typeof FORMATS[number]['id']>('csv');
    const made = useMemo(() => spectraTables(model, subjectId), [model, subjectId]);
    const sysml = useMemo(() => format === 'sysml' ? spectraSysml(made, model.registries?.kinds ?? [], { comments: [`A draft made by MEMO Architect, based on ${SPECTRA_BASIS}. It does not claim conformance.`] }) : undefined, [made, model, format]);
    const filled = made.tables.filter(table => table.rows.length > 0 && (format !== 'csv' || !table.added));
    const download = () => {
        const name = spectraFileName(made, format);
        if (format === 'csv') downloadFile(name, spectraZip(made) as BlobPart, 'application/zip');
        else if (format === 'json') downloadFile(name, spectraJson(made, new Date().toISOString()), 'application/json');
        else downloadFile(name, sysml!.sysml, 'text/plain');
        onClose();
    };
    return (
        <Sheet title="Export SPECTRA tables" note={model.elements[subjectId]?.name ?? ''} onClose={onClose}>
            <p style={NOTE}>A draft based on {SPECTRA_BASIS}: the units, links, information and controls an assessment starts from. It is made here and sent nowhere.</p>
            <div role="group" aria-label="Format" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {FORMATS.map(({ id, label }) => <button key={id} type="button" className="op-pill" aria-pressed={format === id} onClick={() => setFormat(id)}>{label}</button>)}
            </div>
            <div style={{ flexShrink: 0 }}><Table columns={['Table', 'Rows']} rows={filled.map(table => ({ id: table.name, cells: [table.name.replace(/([a-z])([A-Z])/g, '$1 $2'), String(table.rows.length)] }))} /></div>
            <h3 style={{ fontSize: FONT.md, margin: '16px 0 6px' }}>Not stated</h3>
            <ul style={{ ...NOTE, paddingLeft: 18 }}>{[...made.gaps, ...sysml?.left ?? []].map(gap => <li key={gap.table + gap.text}>{gap.table}: {gap.text}</li>)}</ul>
            <button type="button" className="pathway-button pathway-button--primary" disabled={!filled.length} onClick={download}>Download</button>
        </Sheet>
    );
}
