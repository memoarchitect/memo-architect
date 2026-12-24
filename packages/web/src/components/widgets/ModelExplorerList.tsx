// A list of model elements to choose from, as every explorer reads: plain and by id, or in the packages that declare
// them, with the folders an imported element came from inside. `TreeExplorer` draws it; what is in it is the caller's
// (usually `useSystemScopedElements`).

import { useMemo, type CSSProperties, type ReactNode } from 'react';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { elementColor } from '../../lib/element-colors';
import { ontologyLabel } from '../../lib/ontology-labels';
import { buildPackageForest, type ForestNode } from '../../lib/explorer-package-forest';
import { useModelStore } from '../../store/model-store';
import { FONT } from '../../styles/tokens';
import { ExplorerElementIdentity } from '../ExplorerElementIdentity';
import { TreeExplorer, type FolderWords, type TreeNode } from '../ui-core';

export interface ModelExplorerListProps {
    /** What the list is of; its accessible name. */
    label: string;
    elements: readonly MemoElement[];
    selectedId?: string;
    onSelect: (element: MemoElement) => void;
    /** The system the list is about: its own packages come before the ones it shares. */
    systemId?: string;
    /** Whether the list starts in its packages. */
    startFolders?: boolean;
    /** Shown at the end of an element's row: a status, a count. */
    trailing?: (element: MemoElement) => ReactNode;
    searchPlaceholder?: string;
    /** Beside the search. */
    tools?: ReactNode;
    empty?: ReactNode;
    style?: CSSProperties;
}

const FOLDERS: FolderWords = {
    label: 'Show packages as folders',
    shown: 'Packages are folders. Click to show a flat list.',
    hidden: 'Flat list. Click to show packages as folders.',
};

interface Leaf extends ForestNode { element?: MemoElement; children: Leaf[] }

/** The folders an element was in where it was imported from, outermost first. A reference is one only when it is a path. */
export function sourceFolders({ attributes }: MemoElement): string[] | undefined {
    const folder = attributes?.sourceFolder?.trim(), reference = attributes?.sourceReference;
    const path = (folder || (reference?.includes('|') ? reference : '')).split('|').map(part => part.trim()).filter(Boolean);
    return path.length > 0 ? path : undefined;
}

/** The elements in their packages, those of `systemId` first. */
export function packageNodes(model: MemoModelDTO, elements: readonly MemoElement[], leaf: (element: MemoElement) => TreeNode<MemoElement>, systemId?: string): TreeNode<MemoElement>[] {
    const home = model.workspaceMembership?.home ?? {};
    const rank = new Map((model.registries?.kinds ?? []).map(({ name }, index) => [name, index]));
    const forest = buildPackageForest<Leaf>(elements.map(element => ({ id: element.id, name: element.name, type: 'element', element, children: [] })), {
        packageOf: ({ element }) => element?.package ?? element?.attributes?.elementPackage,
        kindOf: ({ element }) => element?.kind ?? '',
        kindRank: kind => rank.get(kind) ?? rank.size,
        kindLabel: kind => ontologyLabel(model.registries, kind),
        folder: (id, name, children) => ({ id, name, type: 'folder', children }),
        folderPathOf: ({ element }) => element && sourceFolders(element),
    });
    const owns = (node: Leaf): boolean => node.element ? home[node.element.id] === systemId : node.children.some(owns);
    const node = (at: Leaf, depth: number): TreeNode<MemoElement> => at.element ? leaf(at.element) : {
        id: at.id, label: at.name, pkg: true, children: at.children.map(child => node(child, depth + 1)),
        render: <span style={{ fontSize: FONT.explorer.heading, fontWeight: depth === 0 ? 600 : 500 }}>{at.name}</span>,
    };
    const first = systemId === undefined ? forest : [...forest.filter(owns), ...forest.filter(root => !owns(root))];
    return first.map(root => node(root, 0));
}

export function ModelExplorerList({ label, elements, selectedId, onSelect, systemId, startFolders = false, trailing, searchPlaceholder = 'Find by ID, name, or text…', empty = 'No elements.', ...rest }: ModelExplorerListProps) {
    const model = useModelStore(state => state.model);
    const { nodes, flat } = useMemo(() => {
        const leaf = (element: MemoElement): TreeNode<MemoElement> => ({
            id: element.id, label: element.name, item: element, color: elementColor(element, model), trailing: trailing?.(element),
            title: `${element.displayId ?? element.shortId ?? ''} ${element.name}`.trim(),
            keywords: [element.displayId, element.shortId, element.attributes?.providedId, element.doc].filter(Boolean).join(' '),
            render: <ExplorerElementIdentity element={element} selected={element.id === selectedId} fontSize={FONT.explorer.item} />,
        });
        return { nodes: model ? packageNodes(model, elements, leaf, systemId) : [], flat: elements.map(leaf) };
    }, [model, elements, selectedId, systemId, trailing]);
    return <TreeExplorer {...rest} label={label} nodes={nodes} flat={flat} folderToggle={FOLDERS} startFolders={startFolders} startExpanded={false}
        selectedId={selectedId} onSelect={element => onSelect(element)} searchPlaceholder={searchPlaceholder} empty={empty} />;
}
