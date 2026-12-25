// ─── Software and Hardware ───────────────────────────────────────────────────
//
// The first page of the software and of the hardware, laid out as Systems is: a title, one line on what it holds, and
// the view switch in the heading. The Tree shows each top part with what it is made of; Tiles, Table and Explorer list
// the same parts. The page covers both layers the method builds a system in, Implementation and Realization, and each
// leads to the layer's own page. A box, tile or row opens that part's page. See lib/part-families.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { isFeatureEnabled } from '../config/feature-flags';
import { useModelStore } from '../store/model-store';
import { familyParts, type FamilyPart, type PartFamily } from '../lib/part-families';
import { useGuideEvaluation } from '../lib/use-guide';
import { useSystemScopedElements } from '../hooks/useSystemScopedElements';
import { kindLabel } from '../lib/work-levels';
import { useTileView } from '../lib/tile-view';
import { resolveElementImageUrl } from '../lib/explore-images';
import { viewToPath } from '../view-routes';
import { TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { GLYPHS } from '../components/ui/Cards';
import { Shelf } from '../components/ui/Shelf';
import { DecompositionTree } from '../components/ui/DecompositionTree';
import { SystemSelect } from '../components/ui/SystemSelect';
import './explore-landing.css';
import './operational-pages.css';
import './work-reader.css';

const VIEWS = ['tiles', 'table', 'explorer', 'diagram'] as const;

const WORDS: Record<PartFamily, { title: string; lead: string; none: string }> = {
    logical: { title: 'Logical', none: 'No logical architecture elements in this system.', lead: 'Logical architecture scoped by System of Systems or constituent system: subsystems, logical components, and decomposition.' },
    software: { title: 'Software', none: 'No software elements in this system.', lead: 'Software scoped by System of Systems or constituent system: software systems, modules, and runtime environments. SOUP items and UI screens have their own pages.' },
    hardware: { title: 'Hardware', none: 'No hardware elements in this system.', lead: 'Hardware scoped by System of Systems or constituent system: assemblies, parts, processing nodes, and memory devices.' },
};

export function PartFamilyHome({ family }: { family: PartFamily }) {
    const model = useModelStore(s => s.model);
    const layers = useModelStore(s => s.guide?.layers);
    const navigate = useNavigate();
    const [view, setView] = useTileView(family, VIEWS, 'diagram');
    // null = follow systemScope (SoS / active workspace); '' = explicitly viewing All systems.
    const [explicitFilter, setExplicitFilter] = useState<string | null>(null);
    useGuideEvaluation();
    const systemScope = useSystemScopedElements({
        scope: 'sos-and-system',
        defaultToMostPopulated: false,
    });
    const hasWorkspaceHomes = Boolean(model?.workspaceMembership?.home && Object.keys(model.workspaceMembership.home).length > 0);
    // All three families are SoS/system-driven when workspace homes exist (and logical always is).
    const activeSystemId = explicitFilter !== null
        ? (explicitFilter || undefined)
        : (family === 'logical' || hasWorkspaceHomes ? systemScope.systemId : undefined);
    // The layer that nests its families apart is the design of both; the one that places by allocation is where they run.
    const design = layers?.find(layer => layer.treeKinds?.length), service = layers?.find(layer => layer.placedBy?.length);
    const parts = useMemo(() => model && familyParts(model, family, service?.placedBy, activeSystemId), [model, family, service, activeSystemId]);

    if (!model || !parts) return <p role="status">Loading {family}…</p>;
    const words = WORDS[family];
    const open = (id: string) => {
        const state = useModelStore.getState();
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'explore', nodeId: id });
        navigate(`/explore?node=${encodeURIComponent(id)}`);
    };
    const openLayer = (name: string) => {
        const state = useModelStore.getState();
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'pathway', layer: name });
        navigate(viewToPath({ type: 'pathway', layer: name })!);
    };
    const item = (part: FamilyPart): TileItem => {
        const { element } = part, held = part.children();
        return {
            id: element.id, title: element.name, element, glyph: GLYPHS.element, meta: [kindLabel(model, part.kind), ...part.notes].join(' · '),
            image: resolveElementImageUrl(model, element.id) ?? undefined,
            cells: [kindLabel(model, part.kind), part.notes.join(', '), held.length || '', element.doc?.split(/(?<=\.)\s/)[0]?.trim() ?? ''],
            onOpen: () => open(element.id),
            under: held.length ? () => held.map(item) : undefined,
        };
    };
    const list = (label: string, items: FamilyPart[], as: 'tiles' | 'table' | 'explorer') =>
        <TileList view={as} label={label} per={4.25} glyph={GLYPHS.element} columns={['Name', 'Kind', 'Linked to', 'Parts', 'Description']} items={items.map(item)} />;
    const link = (layer: { name: string; label: string } | undefined) => layer && isFeatureEnabled('guide')
        && <button type="button" className="wr-link" style={{ marginBottom: 8 }} onClick={() => openLayer(layer.name)}>Open {layer.label}</button>;
    const section = (title: string, trees: FamilyPart[], others: FamilyPart[], otherTitle: string, layer: typeof design) => trees.length + others.length > 0 && <>
        <Group title={title} count={view === 'diagram' && trees.length ? trees.length : trees.length + others.length}>
            {link(layer)}
            {view !== 'diagram' ? list(title, [...trees, ...others], view)
                : trees.length ? <PartTree model={model} root={title === words.title ? title : `${words.title} · ${title}`} parts={trees} activeSystemId={activeSystemId} onOpen={open} /> : list(title, others, 'tiles')}
        </Group>
        {view === 'diagram' && trees.length > 0 && others.length > 0 && <Group title={otherTitle} count={others.length}>{list(otherTitle, others, 'tiles')}</Group>}
    </>;
    const hosts = parts.realization.filter(part => part.children().length), idle = parts.realization.filter(part => !part.children().length);
    const activeSystemName = activeSystemId ? model.elements[activeSystemId]?.name : undefined;

    return <div className="el-page op-page"><div className="el-content wr-page">
        <section className="wr-home" aria-label={words.title} data-testid={`${family}-home`}>
            <header className="wr-heading">
                <div className="wr-heading-row">
                    <h1>{words.title}</h1>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {systemScope.choices.length > 0 && (
                            <SystemSelect
                                tree
                                label="System"
                                choices={systemScope.choices}
                                leading={family === 'logical' ? [] : [{ value: '', label: 'All systems' }]}
                                value={activeSystemId ?? ''}
                                onChange={id => {
                                    if (id) {
                                        setExplicitFilter(null);
                                        systemScope.setSystem(id);
                                    } else {
                                        setExplicitFilter('');
                                    }
                                }}
                            />
                        )}
                        <ViewSwitch views={VIEWS} value={view} onChange={setView} />
                    </div>
                </div>
                <p className="wr-lead">{words.lead}</p>
            </header>
            {!parts.trees.length && !parts.others.length && !parts.realization.length && <p className="wr-muted">{words.none}</p>}
            {section(family === 'logical' ? (activeSystemName ?? 'Logical architecture') : (design?.label ?? 'Implementation'), parts.trees, parts.others, `Other ${family}`, family === 'logical' ? undefined : design)}
            {family !== 'logical' && section(service?.label ?? 'Realization', hosts, idle, 'Holding nothing yet', service)}
        </section>
    </div></div>;
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
    const [open, setOpen] = useState(true);
    return <Shelf title={title} note={String(count)} open={open} onToggle={() => setOpen(!open)}>{children}</Shelf>;
}

/** The parts of one layer as the Breakdown draws them, fitted to the page: each with what it is made of. */
function PartTree({ model, root, parts, activeSystemId, onOpen }: { model: MemoModelDTO; root: string; parts: FamilyPart[]; activeSystemId?: string; onOpen: (id: string) => void }) {
    // When scoped to a single SoS/System root, render that system directly as the tree root
    // so its constituent systems or subsystems sit cleanly as top-level branches.
    const singleRoot = activeSystemId && parts.length === 1 && parts[0].element.id === activeSystemId ? parts[0] : null;
    if (singleRoot) {
        return <div className="systems-tree" data-testid="part-tree">
            <DecompositionTree
                fit
                rootId={singleRoot.element.id}
                rootLabel={singleRoot.element.name}
                rootMeta={kindLabel(model, singleRoot.kind)}
                parent={null}
                onSelect={onOpen}
                branches={singleRoot.children().map(child => ({
                    id: child.element.id,
                    label: child.element.name,
                    meta: [kindLabel(model, child.kind), ...child.notes],
                    children: child.children().map(grand => ({
                        id: grand.element.id,
                        label: grand.element.name,
                        meta: [kindLabel(model, grand.kind), ...grand.notes],
                    })),
                }))}
            />
        </div>;
    }
    return <div className="systems-tree" data-testid="part-tree">
        <DecompositionTree fit rootLabel={root} parent={null} onSelect={onOpen} branches={parts.map(part => ({
            id: part.element.id, label: part.element.name, meta: [kindLabel(model, part.kind), ...part.notes],
            children: part.children().map(child => ({ id: child.element.id, label: child.element.name, meta: [kindLabel(model, child.kind), ...child.notes] })),
        }))} />
    </div>;
}
