// The one way Architect offers a choice of system: a button that names the system chosen and opens a dialog (the
// app's Sheet) listing the systems as the model holds them, each indented under the system of systems or virtual
// system that holds it, with a word after a virtual system ("virtual") and a system others build ("external"). A
// search narrows the list; the current one is ticked; choosing one closes the dialog. See
// docs/design/ui-guidelines.md, "Choosing a system".
//
// With `tree`, the dialog is wide and draws the systems as a tree: the system in focus, the systems it holds
// below it, and theirs below those. A system that holds others opens in focus when clicked; one that holds none is
// chosen; "Work on" chooses the one in focus. A search lists the matches as the plain dialog does.
//
// A view, not a model: it takes the lines to show (made by `systemChoices` in lib/workspace-scope.ts and
// given by `useSystemChoices`) and says which was chosen. What a choice does is the caller's.

import { useMemo, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Sheet, SheetList } from './Sheet';
import { DecompositionTree, type DecompositionNode } from './DecompositionTree';
import './system-select.css';
/** One line: a key unique to the line, what choosing it gives, its text, how deep it sits, an optional word after it. */
export interface SystemSelectLine {
    key: string;
    value: string;
    label: string;
    depth: number;
    tag?: string;
}

export interface SystemSelectProps {
    choices: readonly SystemSelectLine[];
    value: string;
    onChange: (value: string) => void;
    /** The control's accessible name, also what tests find it by. */
    label: string;
    /** Lines above the systems: "Whole model", or a placeholder while nothing is chosen. */
    leading?: readonly { value: string; label: string }[];
    searchable?: boolean;
    disabled?: boolean;
    style?: CSSProperties;
    title?: string;
    /** Draw the systems as a tree in a wide dialog, rather than as an indented list. */
    tree?: boolean;
    /** Optional singular/plural noun for child counts in tree mode (defaults to ['system', 'systems']). */
    itemNoun?: readonly [string, string];
    /** Optional placeholder for the search box (defaults to 'Find a system…'). */
    searchPlaceholder?: string;
}

/** A line of the list with the lines nested under it, rebuilt from the depths `systemChoices` gives. */
interface TreeLine extends SystemSelectLine { children: TreeLine[]; parent?: TreeLine }

function treeOf(lines: readonly SystemSelectLine[]): TreeLine[] {
    const roots: TreeLine[] = [];
    const open: TreeLine[] = [];
    for (const line of lines) {
        const node: TreeLine = { ...line, children: [] };
        open.length = Math.min(open.length, line.depth);
        const parent = open[line.depth - 1];
        if (parent) { node.parent = parent; parent.children.push(node); } else roots.push(node);
        open[line.depth] = node;
    }
    return roots;
}

const countWord = (n: number, [one, many]: readonly [string, string]) => `${n} ${n === 1 ? one : many}`;
const TOP = '\u0000top';

export function SystemSelect({ choices, value, onChange, label, leading = [], searchable, disabled, style, title, tree = false, itemNoun = ['system', 'systems'], searchPlaceholder = 'Find a system…' }: SystemSelectProps) {
    const [open, setOpen] = useState(false);
    const [search, setSearch] = useState('');
    const lines = useMemo(() => [
        ...leading.map(line => ({ key: `leading:${line.value}:${line.label}`, value: line.value, label: line.label, depth: 0, tag: undefined as string | undefined })),
        ...choices,
    ], [leading, choices]);
    const current = lines.find(line => line.value === value);
    const term = search.trim().toLowerCase();
    const shown = term ? lines.filter(line => `${line.label} ${line.tag ?? ''}`.toLowerCase().includes(term)) : lines;
    const roots = useMemo(() => (tree ? treeOf(choices) : []), [tree, choices]);
    const byKey = useMemo(() => {
        const map = new Map<string, TreeLine>();
        const walk = (nodes: TreeLine[]) => nodes.forEach(node => { map.set(node.key, node); walk(node.children); });
        walk(roots);
        return map;
    }, [roots]);
    /** The system the tree shows at its top, by line key; null shows every top-level system. */
    const [focus, setFocus] = useState<string | null>(null);
    const start = () => {
        const chosen = [...byKey.values()].find(node => node.value === value);
        setFocus(chosen ? (chosen.children.length ? chosen.key : chosen.parent?.key ?? null) : null);
    };
    const close = () => { setOpen(false); setSearch(''); };
    const choose = (next: string) => { close(); if (next !== value) onChange(next); };
    return (
        <>
            <button type="button" className="ui-system-select" aria-label={label} aria-haspopup="dialog" aria-expanded={open}
                title={title ?? `Switch ${label.toLowerCase()}`} disabled={disabled}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: disabled ? 'default' : 'pointer', ...style }}
                onClick={() => { if (tree) start(); setOpen(true); }}>
                <span className="ui-system-select-name">{current?.label ?? 'Choose…'}</span>
                <span
                    className="ui-system-select-caret"
                    aria-hidden="true"
                    style={{
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                        marginLeft: 'auto', paddingLeft: 6, borderLeft: '1px solid rgba(15,23,42,0.12)',
                        color: 'var(--color-text-muted, currentColor)', transition: 'transform 140ms ease',
                        transform: open ? 'rotate(180deg)' : 'none',
                    }}
                >
                    <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M5 7.5 10 12.5 15 7.5" />
                    </svg>
                </span>
            </button>
            {/* At the page's root: a caller may hold the button in a <label>, whose clicks would reach it. */}
            {open && createPortal(
                <Sheet title={label} onClose={close} wide={tree}>
                    {(tree || searchable || lines.length > 8) && (
                        <input className="ui-system-search" aria-label={`Search ${label}`} placeholder={searchPlaceholder} autoFocus
                            value={search} onChange={event => setSearch(event.target.value)} />
                    )}
                    {tree && !term ? (
                        <SystemTree roots={roots} byKey={byKey} focus={focus} value={value} leading={leading} itemNoun={itemNoun}
                            onFocus={setFocus} onChoose={choose} />
                    ) : (
                    <SheetList>
                        <div role="listbox" aria-label={label}>
                            {shown.map(line => (
                                <button key={line.key} type="button" role="option" aria-selected={line.value === value} data-value={line.value}
                                    className="ui-system-option" style={{ paddingLeft: 12 + (term ? 0 : line.depth) * 18 }}
                                    onClick={() => choose(line.value)}>
                                    <span className="ui-system-option-name">{line.label}</span>
                                    {line.tag && <span className="ui-system-option-tag">{line.tag}</span>}
                                    {line.value === value && <span className="ui-system-option-tick" aria-hidden="true">✓</span>}
                                </button>
                            ))}
                            {shown.length === 0 && <p className="ui-system-none">No system matches.</p>}
                        </div>
                    </SheetList>
                    )}
                </Sheet>,
                document.body,
            )}
        </>
    );
}

/** The tree view of the dialog: the system in focus as the root, what it holds as branches, and how to choose. */
function SystemTree({ roots, byKey, focus, value, leading, itemNoun, onFocus, onChoose }: {
    roots: TreeLine[]; byKey: Map<string, TreeLine>; focus: string | null; value: string;
    leading: readonly { value: string; label: string }[];
    itemNoun: readonly [string, string];
    onFocus: (key: string | null) => void; onChoose: (value: string) => void;
}) {
    const node = focus ? byKey.get(focus) : undefined;
    const held = node ? node.children : roots;
    const meta = (line: TreeLine) => [
        ...(line.tag ? [line.tag] : []),
        ...(line.children.length ? [countWord(line.children.length, itemNoun)] : []),
        ...(line.value === value ? ['chosen'] : []),
    ];
    const branches: DecompositionNode[] = held.map(line => ({
        id: line.key, label: line.label, meta: meta(line),
        // A wide level shows one row, each card counting what it holds; a narrow one shows the level below too.
        children: held.length > 6 ? [] : line.children.map(child => ({ id: child.key, label: child.label, meta: meta(child) })),
    }));
    const select = (key: string) => {
        if (key === TOP) return onFocus(null);
        const line = byKey.get(key);
        if (!line) return;
        if (line.children.length) onFocus(line.key); else onChoose(line.value);
    };
    const trail: TreeLine[] = [];
    for (let at = node; at; at = at.parent) trail.unshift(at);
    return (
        <div className="ui-system-tree" data-testid="system-tree">
            <nav className="ui-system-trail" aria-label="Where in the tree">
                <button type="button" onClick={() => onFocus(null)} aria-current={node ? undefined : 'location'}>All systems</button>
                {trail.map(line => (
                    <span key={line.key}><span aria-hidden="true"> › </span>
                        <button type="button" onClick={() => onFocus(line.key)} aria-current={line === node ? 'location' : undefined}>{line.label}</button>
                    </span>
                ))}
            </nav>
            <DecompositionTree
                parent={node ? (node.parent ? { id: node.parent.key, label: node.parent.label } : { id: TOP, label: 'All systems' }) : null}
                rootLabel={node ? node.label : 'All systems'}
                rootMeta={node ? meta(node).join(' · ') || undefined : countWord(roots.length, itemNoun)}
                branches={branches}
                onSelect={select}
            />
            <div className="ui-system-tree-actions">
                {node ? (
                    <button type="button" className="ui-system-tree-choose" data-value={node.value} onClick={() => onChoose(node.value)}>
                        {node.value === value ? `Keep working on ${node.label}` : `Work on ${node.label}`}
                    </button>
                ) : leading.map(line => (
                    <button key={line.value} type="button" className="ui-system-tree-choose" data-value={line.value} onClick={() => onChoose(line.value)}>
                        {line.value === value ? `Keep ${line.label.toLowerCase()}` : `Work on the ${line.label.toLowerCase()}`}
                    </button>
                ))}
                <span className="ui-system-tree-hint">Click a system to see what it holds; one that holds nothing is chosen.</span>
            </div>
        </div>
    );
}
