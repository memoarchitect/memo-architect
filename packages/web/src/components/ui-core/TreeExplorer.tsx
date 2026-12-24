// A panel of folders and items to choose from: a search that stays put, a button that takes the folders away and lists
// the items plainly, and names that wrap rather than being cut. It draws with the explorer's own rows.
//
// It keeps what is folded and searched for; what is chosen is the caller's.

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT } from '../../styles/tokens';
import { ExplorerFolderRow } from '../ExplorerFolderRow';
import { ExplorerTreeRow } from '../ExplorerTreeRow';
import { SearchField, ToolButton } from '../ui/Controls';
import './ui-core.css';

/** A line of the tree. One with an `item` can be chosen; one without is a folder. Either can hold more. */
export interface TreeNode<T> {
    id: string;
    label: string;
    item?: T;
    children?: readonly TreeNode<T>[];
    /** The colour of its icon. */
    color?: string;
    /** A package: the yellow folder. */
    pkg?: boolean;
    /** A short tag before the name. */
    badge?: string;
    /** Shown at the end of the line. */
    trailing?: ReactNode;
    title?: string;
    /** What a search also finds it by. */
    keywords?: string;
}

export interface TreeExplorerProps<T> {
    /** What the list is of; its accessible name. */
    label: string;
    nodes: readonly TreeNode<T>[];
    selectedId?: string;
    onSelect: (item: T, id: string) => void;
    searchPlaceholder?: string;
    /** Offer to list the items without their folders. */
    folderToggle?: boolean;
    /** Whether folders start open. */
    startExpanded?: boolean;
    /** Beside the search: a picker, a filter. */
    tools?: ReactNode;
    /** What to say when the list has nothing at all. */
    empty?: ReactNode;
    style?: CSSProperties;
}

/** How many items a line holds, itself left out. */
const countItems = <T,>(nodes: readonly TreeNode<T>[] = []): number =>
    nodes.reduce((sum, node) => sum + (node.item === undefined ? 0 : 1) + countItems(node.children), 0);

/** The lines a search finds, each with the lines that lead to it. A folder found by its own name keeps all it holds. */
export function searchTree<T>(nodes: readonly TreeNode<T>[], term: string): TreeNode<T>[] {
    const wanted = term.trim().toLowerCase();
    if (!wanted) return [...nodes];
    return nodes.flatMap(node => {
        const found = `${node.label} ${node.badge ?? ''} ${node.keywords ?? ''}`.toLowerCase().includes(wanted);
        if (found && node.item === undefined) return [node];
        const children = searchTree(node.children ?? [], wanted);
        return found || children.length ? [{ ...node, children }] : [];
    });
}

/** Every item in the order the tree lists them, without folders. */
export const flatItems = <T,>(nodes: readonly TreeNode<T>[]): TreeNode<T>[] =>
    nodes.flatMap(node => [...(node.item === undefined ? [] : [{ ...node, children: undefined }]), ...flatItems(node.children ?? [])]);

export function TreeExplorer<T>({
    label, nodes, selectedId, onSelect, searchPlaceholder = 'Search…', folderToggle = true, startExpanded = true, tools, empty = 'Nothing here yet.', style,
}: TreeExplorerProps<T>) {
    const [search, setSearch] = useState('');
    const [folders, setFolders] = useState(true);
    /** The lines folded or unfolded by hand: the others stand as `startExpanded` says. */
    const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
    const searching = search.trim() !== '';
    const shown = useMemo(() => {
        const found = searchTree(nodes, search);
        return folders ? found : flatItems(found);
    }, [nodes, search, folders]);
    const turn = (id: string) => setTurned(previous => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
    });

    const line = (node: TreeNode<T>, depth: number): ReactNode => {
        const children = node.children ?? [];
        // A search opens what leads to its matches; folding one by hand still works while it lasts.
        const expanded = (searching || startExpanded) !== turned.has(node.id);
        const { item } = node;
        return <div key={node.id} role="none">
            {item === undefined
                ? <ExplorerFolderRow id={node.id} label={node.label} title={node.title} count={countItems(children)} color={node.color} pkg={node.pkg} tag={node.trailing}
                    heading={depth === 0 && !node.pkg} depth={depth} expanded={expanded} onToggle={() => turn(node.id)} />
                : <ExplorerTreeRow id={node.id} label={node.label} title={node.title ?? node.label} depth={depth} color={node.color} badge={node.badge} trailing={node.trailing}
                    hasChildren={children.length > 0} expanded={expanded} onToggle={() => turn(node.id)} count={children.length ? countItems(children) : undefined}
                    selected={node.id === selectedId} reveal labelStyle={{ fontSize: FONT.explorer.item }} onClick={() => onSelect(item, node.id)} />}
            {expanded && children.length > 0 && <div role="group">{children.map(child => line(child, depth + 1))}</div>}
        </div>;
    };

    return <section className="uc-tree" aria-label={label} style={style}>
        <div className="uc-tree-tools">
            <SearchField value={search} onChange={setSearch} placeholder={searchPlaceholder} />
            {folderToggle && <ToolButton label="Folders" title={folders ? 'List without folders' : 'Group in folders'} pressed={folders} onClick={() => setFolders(!folders)}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
                    <path className="uc-folder" d="M1.5 3.5h4.8l1.2 1.5h7v8h-13z" />
                </svg>
            </ToolButton>}
            {tools}
        </div>
        <div className="uc-tree-list" role="tree" aria-label={label}>{shown.map(node => line(node, 0))}</div>
        {shown.length === 0 && <p className="uc-empty" role="status">{searching ? `Nothing matches “${search.trim()}”.` : empty}</p>}
    </section>;
}
