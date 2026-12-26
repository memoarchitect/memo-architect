// ─── Catalog Home Page ────────────────────────────────────────────────────────
//
// Renders at /catalog — shows a summary of all element families.
// Each family card links to /catalog/:family.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useScopedModel } from '../store/scoped-model';
import { LAYER_LABELS, LAYER_ORDER } from '../constants';
import { FONT, COLOR } from '../styles/tokens';
import { familyUrl } from '../router';
import { PageFrame, PageSection } from '../components/ui/PageFrame';
import { GLYPHS, ListRow } from '../components/ui/Cards';
import { SystemArtwork } from './SystemArtwork';
import { ontologyLabel } from '../lib/ontology-labels';
import { layerColor } from '../lib/element-colors';

type FamilyInfo = { count: number; kinds: Set<string>; layer: string };

function layerLabel(layer: string): string {
    if (LAYER_LABELS[layer]) return LAYER_LABELS[layer];
    if (!layer) return 'Other';
    return layer.split(/[_-]/).map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
}

export function CatalogHomePage() {
    const model = useScopedModel();
    const navigate = useNavigate();

    const familiesByLayer = useMemo(() => {
        if (!model) return [];
        const map: Record<string, FamilyInfo> = {};
        for (const el of Object.values(model.elements)) {
            // The family is decided when the model is compiled, from the ontology kind; the collection page
            // filters on the same field.
            const family = el.idFamily;
            if (!family) continue;
            if (!map[family]) {
                map[family] = { count: 0, kinds: new Set(), layer: el.layer };
            }
            map[family].count++;
            map[family].kinds.add(el.kind);
        }

        const byLayer = new Map<string, [string, FamilyInfo][]>();
        for (const entry of Object.entries(map)) {
            const layer = entry[1].layer;
            if (!byLayer.has(layer)) byLayer.set(layer, []);
            byLayer.get(layer)!.push(entry);
        }
        for (const families of byLayer.values()) {
            families.sort((a, b) => b[1].count - a[1].count);
        }

        const layerOrder = new Map<string, number>(LAYER_ORDER.map((layer, index) => [layer, index]));
        return [...byLayer.entries()].sort(([a], [b]) => {
            const orderA = layerOrder.get(a) ?? LAYER_ORDER.length;
            const orderB = layerOrder.get(b) ?? LAYER_ORDER.length;
            return orderA !== orderB ? orderA - orderB : a.localeCompare(b);
        });
    }, [model]);

    const families = useMemo(() => familiesByLayer.flatMap(([, entries]) => entries), [familiesByLayer]);

    if (!model) {
        return (
            <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F7F7F5' }}>
                <p style={{ color: COLOR.muted, fontSize: FONT.sm }}>Loading…</p>
            </div>
        );
    }

    const total = Object.keys(model.elements).length;

    return (
        <PageFrame title="Model Explorer" tone={0} art={<SystemArtwork compact variant={0} />}
            about={`Everything the model holds, by layer and kind: ${total} elements in ${families.length} kinds. Open a kind to list its elements.`}>
            {familiesByLayer.map(([layer, entries]) => (
                <PageSection key={layer || '__none'} title={layerLabel(layer)}>
                    <div className="pf-grid" style={{ '--item': layerColor(layer, model) } as CSSProperties}>{entries.map(([family, info]) => {
                        const names = [...info.kinds].map(kind => ontologyLabel(model.registries, kind));
                        return <ListRow key={family} icon={GLYPHS.element}
                            title={names.slice(0, 2).join(', ') + (names.length > 2 ? ` and ${names.length - 2} more` : '')}
                            caption={`${info.count} element${info.count === 1 ? '' : 's'} · ${family}`} onOpen={() => navigate(familyUrl(family))} />;
                    })}</div>
                </PageSection>
            ))}
        </PageFrame>
    );
}
