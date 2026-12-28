// ─── Systems ─────────────────────────────────────────────────────────────────
//
// The first page of the systems, as Clinical Procedures is of the procedures: a title, one line on what it holds,
// and the view switch in the heading. The Tree shows each system of systems with its constituent systems, the
// way the System page's Breakdown does; Tiles, Table and Explorer list every system, grouped by its scope. A box,
// tile or row opens that system's page. The systems and their nesting are memo-tools' (the workspaces); nothing
// here names a kind or a system.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useWorkspaceTree } from '../store/system-choices';
import type { WorkspaceNode } from '../lib/workspace-scope';
import { exploreDirectChildren, type ExploreCardItem } from '../lib/hierarchy-explore';
import { drillTarget } from '../lib/system-navigator';
import { kindLabel } from '../lib/work-levels';
import { useTileView } from '../lib/tile-view';
import { TileList, ViewSwitch, type TileItem } from '../components/TileViews';
import { GLYPHS } from '../components/ui/Cards';
import { Shelf } from '../components/ui/Shelf';
import { DecompositionTree, type DecompositionNode } from '../components/ui/DecompositionTree';
import { resolveElementImageUrl } from '../lib/explore-images';
import './explore-landing.css';
import './operational-pages.css';
import './work-reader.css';

const VIEWS = ['tiles', 'table', 'explorer', 'diagram'] as const;
const COLUMNS = ['System', 'Kind', 'Systems', 'Description'];
const SCOPE_TITLES = { sos: 'Systems of systems', system: 'Systems', external: 'External systems', virtual: 'Virtual systems' } as const;
type Group = keyof typeof SCOPE_TITLES;

const groupOf = (node: WorkspaceNode): Group => node.scope === 'sos' ? 'sos' : node.scope === 'virtual' ? 'virtual' : node.origin === 'external' ? 'external' : 'system';

/** Every system once, in the order the tree lists them. */
function flatten(nodes: readonly WorkspaceNode[]): WorkspaceNode[] {
    const seen = new Map<string, WorkspaceNode>();
    const walk = (list: readonly WorkspaceNode[]) => list.forEach(node => { if (!seen.has(node.root)) { seen.set(node.root, node); walk(node.children); } });
    walk(nodes);
    return [...seen.values()];
}

/** A system's first sentence, as the tiles and table describe it. */
const opening = (doc?: string) => doc?.split(/(?<=\.)\s/)[0]?.trim() ?? '';

export function SystemsHome() {
    const model = useModelStore(s => s.model);
    const tree = useWorkspaceTree();
    const navigate = useNavigate();
    const [view, setView] = useTileView('systems', VIEWS, 'diagram');
    const systems = useMemo(() => flatten(tree), [tree]);
    const trees = tree.filter(node => node.scope === 'sos' && node.children.length > 0);

    if (!model) return <p role="status">Loading systems…</p>;
    const open = (id: string) => {
        const state = useModelStore.getState();
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'explore', nodeId: id });
        navigate(`/explore?node=${encodeURIComponent(id)}`);
    };
    const kind = (id: string) => { const element = model.elements[id]; return element ? kindLabel(model, element.kind) : ''; };
    const item = (node: WorkspaceNode): TileItem => {
        const element = model.elements[node.root];
        return {
            id: node.root, title: node.name, element, glyph: GLYPHS.element, meta: kind(node.root),
            image: resolveElementImageUrl(model, node.root) ?? undefined,
            cells: [kind(node.root), node.children.length || '', opening(element?.doc)],
            onOpen: () => open(node.root),
            under: node.children.length ? () => node.children.map(item) : undefined,
        };
    };
    const groups = (Object.keys(SCOPE_TITLES) as Group[]).map(group => ({ group, nodes: systems.filter(node => groupOf(node) === group) })).filter(entry => entry.nodes.length);
    // Outside the trees: the systems no system of systems holds, each still one click from its page.
    const held = new Set(trees.flatMap(node => flatten([node]).map(child => child.root)));
    const outside = systems.filter(node => !held.has(node.root) && node.scope !== 'virtual');

    return <div className="el-page op-page"><div className="el-content wr-page">
        <section className="wr-home" aria-label="Systems" data-testid="systems-home">
            <header className="wr-heading">
                <div className="wr-heading-row"><h1>Systems</h1>{systems.length > 0 && <ViewSwitch views={VIEWS} value={view} onChange={setView} />}</div>
                <p className="wr-lead">The systems of the model: each system of systems with its constituent systems, and the systems at its boundary.</p>
            </header>
            {!systems.length && <p className="wr-muted">The model declares no system.</p>}
            {view === 'diagram' ? <>
                {trees.map(node => <SystemTree key={node.root} model={model} node={node} kind={kind} onOpen={open} />)}
                {outside.length > 0 && <Group title={trees.length ? 'Other systems' : 'Systems'} count={outside.length}>
                    <TileList view="table" label="Other systems" glyph={GLYPHS.element} columns={COLUMNS} items={outside.map(item)} />
                </Group>}
            </> : groups.map(({ group, nodes }) => <Group key={group} title={SCOPE_TITLES[group]} count={nodes.length}>
                <TileList view={view} label={SCOPE_TITLES[group]} per={4.25} glyph={GLYPHS.element} columns={COLUMNS} items={nodes.map(item)} />
            </Group>)}
        </section>
    </div></div>;
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
    const [open, setOpen] = useState(true);
    return <Shelf title={title} note={String(count)} open={open} onToggle={() => setOpen(!open)}>{children}</Shelf>;
}

/** One system of systems as the Breakdown draws it, fitted to the page: its systems, the systems they hold, and their subsystems. */
function SystemTree({ model, node, kind, onOpen }: { model: MemoModelDTO; node: WorkspaceNode; kind: (id: string) => string; onOpen: (id: string) => void }) {
    const part = (card: ExploreCardItem, above: readonly string[]): DecompositionNode => ({
        id: card.targetId, label: card.name, meta: [kind(card.targetId)].filter(word => word && word !== card.name),
        children: above.includes(card.targetId) ? [] : exploreDirectChildren(model, card.targetId).items.map(item => part(item, [...above, card.targetId])),
    });
    const system = (child: WorkspaceNode, above: readonly string[]): DecompositionNode => {
        const path = [...above, child.root], held = new Set(child.children.map(({ root }) => root));
        return {
            id: child.root, label: child.name,
            meta: [kind(child.root), child.origin === 'external' ? 'external' : ''].filter(Boolean),
            children: [
                ...child.children.filter(({ root }) => !path.includes(root)).map(item => system(item, path)),
                // A system it holds is the part of it that is typed by that system, so it is listed already.
                ...(child.scope === 'system' ? exploreDirectChildren(model, child.root).items : [])
                    .filter(item => !held.has(drillTarget(model, item.targetId) ?? item.targetId)).map(item => part(item, path)),
            ],
        };
    };
    const branches = node.children.map(child => system(child, [node.root]));
    return <div className="systems-tree" data-testid="systems-tree">
        <DecompositionTree fit rootLabel={node.name} rootId={node.root} rootMeta={model.elements[node.root] ? kind(node.root) : undefined}
            parent={null} branches={branches} onSelect={onOpen} />
    </div>;
}
