// The tree beside a page of the reader: what the page lists, nested as it holds it. Clinical Procedures has its
// procedures with their workflows and scenarios, Operational its use cases with theirs, Functional its flows with
// their scenarios, Systems its systems with their subsystems and components, Books its
// books with their viewpoints and views. Folded to a rail until a person opens it; a row opens that item's page and
// the tree stays. Each tree comes from the same functions as the page beside it.

import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams, type NavigateFunction } from 'react-router-dom';
import type { MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { useWorkspaceTree } from '../store/system-choices';
import type { WorkspaceNode } from '../lib/workspace-scope';
import { exploreDirectChildren, exploreSystemArchitecture, type ExploreCardItem } from '../lib/hierarchy-explore';
import { systemWork, workCatalog, type WorkLevel } from '../lib/work-levels';
import { LEVEL_NAMES } from '../view-routes';
import { bookLink, readBook, type Book } from '../lib/book-document';
import { linkedChapters, viewpointChapters } from '../lib/viewpoint-book';
import { workRoots, underOf } from '../views/WorkReader';
import { ExplorerShell } from './ExplorerShell';
import { Tree, type TreeItem } from './TileViews';
import { GLYPHS } from './ui/Cards';
import { SearchField } from './ui/Controls';

export type ExplorerPage = WorkLevel | 'systems' | 'books';

const goTo = (navigate: NavigateFunction, level: WorkLevel) => (address: object) => navigate(`/${level}?` + new URLSearchParams(Object.entries(address).filter(([, value]) => value)));


/** The items of a page's tree, and the ids that lead to the one that is open, the outermost first. */
interface Contents { items: TreeItem[]; at: string[] }
const present = (ids: (string | null | undefined)[]) => ids.filter((id): id is string => !!id);

export default function PageExplorer({ page }: { page: ExplorerPage }) {
    const { title, search } = EXPLORERS[page];
    const [query, setQuery] = useState('');
    return (
        <ExplorerShell title={title}>
            <div className="px-3 py-2"><SearchField value={query} onChange={setQuery} placeholder={search} /></div>
            <PageTree key={page} page={page} query={query} />
        </ExplorerShell>
    );
}

function PageTree({ page, query }: { page: ExplorerPage; query: string }) {
    const { title, useItems } = EXPLORERS[page];
    const { items, at } = useItems();
    return <div className="flex-1 overflow-y-auto py-1" role="tree" aria-label={title}><Tree items={items} at={at} query={query} /></div>;
}

/** What a level lists, each with its workflows and their scenarios: a clinical procedure, or an operational use case. */
const useWork = (level: 'clinical' | 'operational') => (): Contents => {
    const model = useModelStore(s => s.model);
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const items = useMemo(() => {
        if (!model) return [];
        const catalog = workCatalog(model, level);
        const go = goTo(navigate, level);
        const under = underOf(catalog, go);
        return workRoots(catalog).map(({ element, address }) => ({ id: element.id, title: element.name, element, onOpen: () => go(address), under: under(element) }));
    }, [model, navigate]);
    const workflow = params.get('workflow');
    // A workflow opened on its own, such as from a step, is found under what it carries out.
    const top = params.get('subject') ?? params.get('group') ?? (workflow && items.find(item => item.under?.().some(found => found.id === workflow))?.id);
    return { items, at: present([top, workflow, params.get('scenario')]) };
};

/** Functional flow, functional scenario. */
function useFunctional(): Contents {
    const model = useModelStore(s => s.model);
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const items = useMemo(() => {
        if (!model) return [];
        const work = systemWork(model), go = goTo(navigate, 'functional');
        return work.flows.map((flow): TreeItem => ({
            id: flow.id, title: flow.name, element: flow, onOpen: () => go({ workflow: flow.id }),
            under: () => work.scenarios(flow.id).map(found => ({ id: found.id, title: found.name, element: found, onOpen: () => go({ workflow: flow.id, scenario: found.id }) })),
        }));
    }, [model, navigate]);
    return { items, at: present([params.get('workflow'), params.get('scenario')]) };
}

const EXPLORERS: Record<ExplorerPage, { title: string; search: string; useItems: () => Contents }> = {
    clinical: { title: LEVEL_NAMES.clinical, search: 'Search procedures, workflows and scenarios', useItems: useWork('clinical') },
    operational: { title: LEVEL_NAMES.operational, search: 'Search use cases, workflows and scenarios', useItems: useWork('operational') },
    functional: { title: LEVEL_NAMES.functional, search: 'Search flows and scenarios', useItems: useFunctional },
    systems: { title: 'Systems', search: 'Search systems and components', useItems: useSystems },
    books: { title: 'Books', search: 'Search books, viewpoints and views', useItems: useBooks },
};

/** System of systems, system, subsystem, component. */
function useSystems(): Contents {
    const model = useModelStore(s => s.model);
    const activeView = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const tree = useWorkspaceTree();
    const navigate = useNavigate();
    const items = useMemo(() => {
        if (!model) return [];
        const open = (id: string) => () => { setActiveMode('diagram'); setActiveView({ type: 'explore', nodeId: id }); navigate(`/explore?node=${encodeURIComponent(id)}`); };
        return systemItems(model, tree, open);
    }, [model, tree, navigate, setActiveMode, setActiveView]);
    return { items, at: present([activeView.type === 'explore' ? activeView.nodeId : undefined]) };
}

/** The systems as the Systems page nests them, each with its logical parts. A part is read only when its row is shown. */
export function systemItems(model: MemoModelDTO, tree: readonly WorkspaceNode[], open: (id: string) => () => void): TreeItem[] {
    const once = <T,>(make: () => T) => { let made: { value: T } | undefined; return () => (made ??= { value: make() }).value; };
    const part = (card: ExploreCardItem): TreeItem => ({
        id: card.targetId, title: card.name, element: model.elements[card.targetId], onOpen: open(card.targetId),
        under: once(() => exploreDirectChildren(model, card.targetId).items.map(part)),
    });
    const system = (node: WorkspaceNode): TreeItem => ({
        id: node.root, title: node.name, element: model.elements[node.root], onOpen: open(node.root),
        under: once(() => {
            const systems = node.children.map(system), held = new Set(systems.map(item => item.id));
            return [...systems, ...(node.scope === 'system' ? exploreSystemArchitecture(model, node.root).logical.map(part).filter(item => !held.has(item.id)) : [])];
        }),
    });
    // A virtual system only groups systems that are listed already.
    return tree.filter(node => node.scope !== 'virtual').map(system);
}

/** Book, viewpoint, view. A book is listed once, whichever system it is about. */
function useBooks(): Contents {
    const model = useModelStore(s => s.model);
    const dashboards = useModelStore(s => s.dashboards);
    const role = useModelStore(s => s.role);
    const roles = useModelStore(s => s.methodology?.roleViews);
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const items = useMemo(() => {
        if (!model) return [];
        const chapters = viewpointChapters(model, model.diagrams ?? [], role, roles);
        const address = (book: Book, more: Record<string, string>) => () => { navigate(`${bookLink(book.systemId, book.subsystemId, book.id)}&${new URLSearchParams(more)}`); };
        return dashboards.map(readBook).filter((book): book is Book => !!book).sort((a, b) => a.title.localeCompare(b.title)).map((book): TreeItem => ({
            id: book.id, title: book.title, glyph: GLYPHS.book, onOpen: address(book, { layout: 'tiles' }),
            under: () => linkedChapters(book, chapters).map(chapter => ({
                id: chapter.id, title: chapter.title, glyph: GLYPHS.viewpoint, onOpen: address(book, { chapter: chapter.id, section: chapter.sections[0].id }),
                under: () => chapter.sections.map(view => ({ id: view.id, title: view.name, glyph: GLYPHS.view, onOpen: address(book, { chapter: chapter.id, section: view.id }) })),
            })),
        }));
    }, [model, dashboards, role, roles, navigate]);
    return { items, at: present(params.get('layout') === 'tiles' ? [params.get('book')] : [params.get('book'), params.get('chapter'), params.get('section')]) };
}
