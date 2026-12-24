// A panel of folders and items to choose from: a search that stays put, a button that takes the folders away and lists
// the items plainly, and names that wrap rather than being cut. It draws with the explorer's own rows.
//
// It keeps what is folded and searched for; what is chosen is the caller's.

import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { FONT } from '../../styles/tokens';
import { ExplorerFolderRow, FolderIcon } from '../ExplorerFolderRow';
import { ExplorerTreeRow } from '../ExplorerTreeRow';
import { SearchField, ToolButton } from '../ui/Controls';
import './ui-core.css';

/** A line of the tree. One with an `item` can be chosen; one without is a folder. Either can hold more. */
export interface TreeNode<T> {
    id: string;
    /** Its name, which a search reads. */
    label: string;
    /** Drawn in place of the name. */
    render?: ReactNode;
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

/** The words of the button that takes the folders away and brings them back. */
export interface FolderWords { label: string; /** What the button says while the folders show, and while they do not. */ shown: string; hidden: string }
const FOLDER_WORDS: FolderWords = { label: 'Folders', shown: 'List without folders', hidden: 'Group in folders' };

export interface TreeExplorerProps<T> {
    /** What the list is of; its accessible name. */
    label: string;
    nodes: readonly TreeNode<T>[];
    selectedId?: string;
    onSelect: (item: T, id: string) => void;
    searchPlaceholder?: string;
    /** Offer to list the items without their folders. */
    folderToggle?: boolean | FolderWords;
    /** Whether the list starts in its folders. */
    startFolders?: boolean;
    /** The list without folders, when it is not simply the items in the folders' order. */
    flat?: readonly TreeNode<T>[];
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
    label, nodes, selectedId, onSelect, searchPlaceholder = 'Search…', folderToggle = true, startFolders = true, flat, startExpanded = true, tools, empty = 'Nothing here yet.', style,
}: TreeExplorerProps<T>) {
    const [search, setSearch] = useState('');
    const [folders, setFolders] = useState(startFolders);
    /** The lines folded or unfolded by hand: the others stand as `startExpanded` says. */
    const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
    const searching = search.trim() !== '';
    const shown = useMemo(() => {
        if (!folders && flat) return searchTree(flat, search);
        const found = searchTree(nodes, search);
        return folders ? found : flatItems(found);
    }, [nodes, flat, search, folders]);
    const words = typeof folderToggle === 'object' ? folderToggle : FOLDER_WORDS;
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
                ? <ExplorerFolderRow id={node.id} label={node.render ?? node.label} ariaLabel={node.label} title={node.title} count={countItems(children)} color={node.color} pkg={node.pkg} tag={node.trailing}
                    heading={depth === 0 && !node.pkg} depth={depth} expanded={expanded} onToggle={() => turn(node.id)} />
                : <ExplorerTreeRow id={node.id} label={node.render ?? node.label} title={node.title ?? node.label} depth={depth} color={node.color} badge={node.badge} trailing={node.trailing}
                    hasChildren={children.length > 0} expanded={expanded} onToggle={() => turn(node.id)} count={children.length ? countItems(children) : undefined}
                    selected={node.id === selectedId} reveal labelStyle={{ fontSize: FONT.explorer.item }} onClick={() => onSelect(item, node.id)} />}
            {expanded && children.length > 0 && <div role="group">{children.map(child => line(child, depth + 1))}</div>}
        </div>;
    };

    return <section className="uc-tree" aria-label={label} style={style}>
        <div className="uc-tree-tools">
            <SearchField value={search} onChange={setSearch} placeholder={searchPlaceholder} />
            {folderToggle && <ToolButton label={words.label} title={folders ? words.shown : words.hidden} pressed={folders} onClick={() => setFolders(!folders)}>
                <FolderIcon open={false} pkg />
            </ToolButton>}
            {tools}
        </div>
        <div className="uc-tree-list" role="tree" aria-label={label}>{shown.map(node => line(node, 0))}</div>
        {shown.length === 0 && <p className="uc-empty" role="status">{searching ? `Nothing matches “${search.trim()}”.` : empty}</p>}
    </section>;
}
