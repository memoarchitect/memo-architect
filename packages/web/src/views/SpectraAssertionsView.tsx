// ─── OMG SPECTRA Core Assertions view ────────────────────────────────────────
//
// Shows SPECTRA-CA assertions on the Cybersecurity page:
//   - Assets & Component Nature (componentNature, trustZone, CIA needs)
//   - SPECTRA Data Flows (dataClassification, protocol, encryption, boundary)
//   - One-click Export SPECTRA-CA JSON for automated threat-modeling tools
// ─────────────────────────────────────────────────────────────────────────────

import type { MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { Table, TableLink } from '../components/TileViews';
import { PageSection } from '../components/ui/PageFrame';
import { ontologyLabel } from '../lib/ontology-labels';
import { COLOR, FONT } from '../styles/tokens';

const enumWord = (val: unknown): string => (val == null || val === '' ? '' : String(val).split('::').pop() ?? '');

export interface SpectraViewContext {
    items: MemoElement[];
    systemId: string;
    term: string;
    onOpen: (id: string) => void;
}

export function SpectraAssertionsView({ items, systemId, term, onOpen }: SpectraViewContext) {
    const model = useModelStore(s => s.model);
    if (!model) return null;
    const systemName = systemId ? (model.elements[systemId]?.name ?? systemId) : 'Whole model';
    const q = term.trim().toLowerCase();
    const filtered = q
        ? items.filter(el => [el.shortId, el.name, el.kind, el.doc, el.attributes?.componentNature, el.attributes?.trustZone, el.attributes?.protocol]
            .some(v => v && String(v).toLowerCase().includes(q)))
        : items;
    const assets = filtered.filter(el => el.kind === 'CybersecurityAsset' || Boolean(el.attributes?.componentNature));
    const flows = filtered.filter(el => el.kind === 'SpectraDataFlow' || Boolean(el.attributes?.dataClassification));
    const surfaces = filtered.filter(el => el.kind === 'AttackSurface' || el.kind === 'TrustBoundary');
    const threats = filtered.filter(el => el.kind === 'Threat' || el.kind === 'CyberHazard' || el.kind === 'CyberRisk');
    const vulns = filtered.filter(el => el.kind === 'Vulnerability');

    const exportJson = () => {
        const payload = {
            schema: 'OMG-SPECTRA-CA/1.0',
            generatedAt: new Date().toISOString(),
            scope: systemName ?? 'Whole model',
            assets: assets.map(el => ({
                id: el.shortId ?? el.id,
                qualifiedName: el.id,
                name: el.name,
                kind: el.kind,
                componentNature: enumWord(el.attributes?.componentNature) || undefined,
                trustZone: el.attributes?.trustZone || undefined,
                confidentialityNeed: enumWord(el.attributes?.confidentialityNeed) || undefined,
                integrityNeed: enumWord(el.attributes?.integrityNeed) || undefined,
                availabilityNeed: enumWord(el.attributes?.availabilityNeed) || undefined,
            })),
            dataFlows: flows.map(el => ({
                id: el.shortId ?? el.id,
                qualifiedName: el.id,
                name: el.name,
                dataClassification: enumWord(el.attributes?.dataClassification) || undefined,
                protocol: el.attributes?.protocol || undefined,
                encryptedInTransit: el.attributes?.encryptedInTransit ?? undefined,
                authenticated: el.attributes?.authenticated ?? undefined,
                crossesTrustBoundary: el.attributes?.crossesTrustBoundary ?? undefined,
            })),
            attackSurfacesAndBoundaries: surfaces.map(el => ({
                id: el.shortId ?? el.id,
                qualifiedName: el.id,
                name: el.name,
                kind: el.kind,
                exposureLevel: el.attributes?.exposureLevel || undefined,
            })),
            threats: threats.map(el => ({
                id: el.shortId ?? el.id,
                qualifiedName: el.id,
                name: el.name,
                kind: el.kind,
                threatCategory: enumWord(el.attributes?.threatCategory) || undefined,
            })),
            vulnerabilities: vulns.map(el => ({
                id: el.shortId ?? el.id,
                qualifiedName: el.id,
                name: el.name,
                cve: el.attributes?.cveReference || undefined,
                cwe: el.attributes?.cweReference || undefined,
                cvssBaseScore: el.attributes?.cvssBaseScore ?? undefined,
                disposition: enumWord(el.attributes?.vulnerabilityDisposition) || undefined,
            })),
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `spectra-ca-${(systemName ?? 'model').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
        link.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div style={{ display: 'grid', gap: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 12, border: `1px solid ${COLOR.border}`, background: COLOR.surface }}>
                <div>
                    <strong style={{ fontSize: FONT.sm, color: COLOR.primary }}>OMG SPECTRA Core Assertions (SPECTRA-CA)</strong>
                    <div style={{ fontSize: FONT.xs, color: COLOR.muted, marginTop: 2 }}>
                        {assets.length} asset{assets.length === 1 ? '' : 's'} · {flows.length} data flow{flows.length === 1 ? '' : 's'} · {surfaces.length} surface/boundary · {threats.length} threat{threats.length === 1 ? '' : 's'} · {vulns.length} vulnerabilit{vulns.length === 1 ? 'y' : 'ies'}
                    </div>
                </div>
                <button type="button" className="ui-pill" onClick={exportJson}>
                    Export SPECTRA-CA JSON
                </button>
            </div>

            <PageSection title="Assets & Component Nature" note={String(assets.length)}>
                {assets.length === 0 ? (
                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted }}>No CybersecurityAsset or SPECTRA-tagged components in this scope yet.</p>
                ) : (
                    <Table
                        columns={['ID', 'Asset', 'Kind', 'Component Nature', 'Trust Zone', 'CIA']}
                        rows={assets.map(el => ({
                            id: el.id,
                            onOpen: () => onOpen(el.id),
                            cells: [
                                el.shortId ?? '—',
                                <TableLink key="n" onOpen={() => onOpen(el.id)}>{el.name}</TableLink>,
                                ontologyLabel(model.registries, el.kind),
                                enumWord(el.attributes?.componentNature) || '—',
                                el.attributes?.trustZone ? String(el.attributes.trustZone) : '—',
                                [
                                    el.attributes?.confidentialityNeed ? `C:${enumWord(el.attributes.confidentialityNeed)}` : '',
                                    el.attributes?.integrityNeed ? `I:${enumWord(el.attributes.integrityNeed)}` : '',
                                    el.attributes?.availabilityNeed ? `A:${enumWord(el.attributes.availabilityNeed)}` : '',
                                ].filter(Boolean).join(' · ') || '—',
                            ],
                        }))}
                    />
                )}
            </PageSection>

            <PageSection title="SPECTRA Data Flows" note={String(flows.length)}>
                {flows.length === 0 ? (
                    <p style={{ margin: 0, fontSize: FONT.sm, color: COLOR.muted }}>No SpectraDataFlow elements modeled in this scope yet.</p>
                ) : (
                    <Table
                        columns={['ID', 'Flow', 'Classification', 'Protocol', 'Encrypted', 'Crosses Boundary']}
                        rows={flows.map(el => ({
                            id: el.id,
                            onOpen: () => onOpen(el.id),
                            cells: [
                                el.shortId ?? '—',
                                <TableLink key="n" onOpen={() => onOpen(el.id)}>{el.name}</TableLink>,
                                enumWord(el.attributes?.dataClassification) || '—',
                                el.attributes?.protocol ? String(el.attributes.protocol) : '—',
                                el.attributes?.encryptedInTransit === 'true' ? 'Yes' : 'No',
                                el.attributes?.crossesTrustBoundary === 'true' ? 'Yes' : 'No',
                            ],
                        }))}
                    />
                )}
            </PageSection>
        </div>
    );
}
