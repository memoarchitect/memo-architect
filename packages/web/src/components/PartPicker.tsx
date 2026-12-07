// ─── Choosing a part ──────────────────────────────────────────────────────────
//
// The Interfaces page's choice of part, in two pieces. `PartField` is the button naming the part chosen (its
// name, kind and the parts above it). Pressing it takes the page's main column to `PartChooser`, a page of its own
// where a person goes down the model as an architect does: the layer (logical, implementation, …), then a system,
// then the parts it holds filed by type, then what each decomposes into. Clicking a part only marks it; Confirm
// takes the choice (and the port type set here) back to the page, Cancel or Escape leaves everything as it was.
// A search, which has the keyboard when the page opens, finds a part by name, kind or short id anywhere in the
// layer, with the path above it. See docs/design/ui-guidelines.md, "Choosing a part".
//
// A view: the tree is lib/interface-picker.ts's arrangement of what memo-tools found (`interfaceParts`); which part
// is chosen, and why one cannot be, are the caller's.

import { useEffect, useMemo, useRef, useState } from 'react';
import { portTypeList, portTypesOfPart, type InterfaceParts, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { SearchField, Segmented } from './ui/Controls';
import { TypeFilterSelect, type TypeFilterOption } from './TypeFilterSelect';
import { ExplorerTreeRow } from './ExplorerTreeRow';
import { ExplorerFolderRow } from './ExplorerFolderRow';
import { kindFolderLabel } from './ExplorerPanel';
import { ActionButton, ControlIcon } from './TraceControls';
import { LAYER_LABELS } from '../constants';
import { elementColor } from '../lib/element-colors';
import { kindExtensionTag } from '../lib/extensions';
import { ontologyLabel } from '../lib/ontology-labels';
import { defaultLayer, keysToReveal, pathOf, pickerTree, searchParts, type PickerNode } from '../lib/interface-picker';
import type { WorkspaceNode } from '../lib/workspace-scope';
import { COLOR, FONT } from '../styles/tokens';
import './ui/system-select.css';

export const layerName = (layer: string) => LAYER_LABELS[layer] ?? `${layer.charAt(0).toUpperCase()}${layer.slice(1)}`;
const UNCATEGORIZED_NOTE = 'No system holds these parts: nothing links them to a system\'s structure. They are listed here, not guessed into a system.';

/**
 * The port types to keep, from every type the model's ports are typed by: the families, what specializes them
 * (messaging, ROS publisher, Ethernet connector, …) and project types, as a tree with how many ports answer to
 * each. Several may be chosen; none is all ports. `value` is a question's `ports:` text (comma separated).
 */
export function PortTypeSelect({ index, value, onChange, width = 260, model, part }: {
    index: InterfaceParts;
    value: string;
    onChange: (ports: string) => void;
    width?: number;
    /** With `part`: offer only the types that part's ports are of, counted on its ports. */
    model?: MemoModelDTO;
    part?: string;
}) {
    const types = useMemo(() => (model && part && model.elements[part] ? portTypesOfPart(model, part) : index.portTypes), [index, model, part]);
    const options = useMemo<TypeFilterOption[]>(() => types.map(type => ({
        value: type.name, label: type.label, hint: String(type.ports), keywords: type.name,
    })), [types]);
    const parentOf = useMemo(() => new Map(types.flatMap(type => (type.parent ? [[type.name, type.parent] as const] : []))), [types]);
    const ancestors = (type: string): string[] => {
        const found: string[] = [];
        for (let current = parentOf.get(type); current && !found.includes(current); current = parentOf.get(current)) found.push(current);
        return found;
    };
    // A type takes in every type that specializes it, so the question names only the outermost types ticked, and the
    // list shows a named type's specializations ticked with it.
    const chosen = portTypeList(value);
    const ticked = types.map(type => type.name).filter(name => chosen.includes(name) || ancestors(name).some(up => chosen.includes(up)));
    return (
        <TypeFilterSelect
            label="" allLabel="All ports" options={options} parentOf={parentOf} selected={ticked}
            onChange={next => onChange(next.filter(name => !ancestors(name).some(up => next.includes(up))).join(', '))}
            width={width} describedAs="Port types" placeholder="Find a port type…"
            title="Keep only the ports of these types, or of a type that specializes one"
        />
    );
}

/** What choosing none means, for a choice that is optional. */
export interface NoPart { label: string; note: string }

/** The button naming the part chosen. Pressing it opens the chooser page (`onOpen`). */
export function PartField({ label, value, index, model, none, disabled, onOpen }: {
    /** What the field and its page are called ("Part"). */
    label: string;
    value: string | undefined;
    index: InterfaceParts;
    model: MemoModelDTO;
    none?: NoPart;
    disabled?: boolean;
    onOpen: () => void;
}) {
    const chosen = value ? index.parts[value] ?? null : null;
    const element = value ? model.elements[value] : undefined;
    const kindLabel = (kind: string) => ontologyLabel(model.registries, kind);
    return (
        <button
            type="button" aria-label={label} disabled={disabled} onClick={onOpen}
            style={{
                display: 'grid', gap: '3px', width: '100%', minWidth: 0, textAlign: 'left', cursor: disabled ? 'not-allowed' : 'pointer',
                padding: '12px 14px', borderRadius: '10px', font: 'inherit', background: COLOR.surface,
                border: `1px solid ${value ? COLOR.accent : COLOR.border}`, boxShadow: value ? `inset 3px 0 0 ${COLOR.accent}` : 'none',
            }}
        >
            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.muted, letterSpacing: '0.02em' }}>{label}</span>
            {element ? (
                <>
                    {/* The name keeps its room; the kind gives way first. */}
                    <span style={{ display: 'flex', alignItems: 'baseline', gap: '8px', minWidth: 0 }} title={element.name}>
                        <span style={{ flex: '0 1 auto', fontSize: FONT.md, fontWeight: 650, color: COLOR.primary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{element.name}</span>
                        {kindLabel(element.kind) !== element.name && <span style={{ flex: '1 1 0', minWidth: 0, fontSize: FONT.xs, color: COLOR.faint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{kindLabel(element.kind)}</span>}
                    </span>
                    <span style={{ fontSize: FONT.xs, color: COLOR.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={value}>
                        {[layerName(element.layer), ...(chosen ? pathOf(index, chosen.id) : [])].join(' › ')}
                    </span>
                </>
            ) : (
                <span style={{ fontSize: FONT.md, color: none ? COLOR.secondary : COLOR.faint }}>{none ? none.label : 'Choose a part…'}</span>
            )}
        </button>
    );
}

export interface PartChooserProps {
    /** What the choice is called ("Part", "With (optional)"). */
    label: string;
    /** The part chosen now, which the page opens on. */
    value: string | undefined;
    index: InterfaceParts;
    model: MemoModelDTO;
    workspaces: readonly WorkspaceNode[];
    /** The port types the Interfaces page is on (`ports:` text); '' for all. Changed here, taken only on Confirm. */
    family: string;
    /** The workspace to open at when nothing is chosen (the header's). */
    openAt?: string;
    /** Offered above the tree when the part is optional: what choosing none means. */
    none?: NoPart;
    /** Why a part cannot be chosen here, or undefined when it can. */
    refusal?: (id: string) => string | undefined;
    onCancel: () => void;
    /** The part (undefined: none) and the port type confirmed. */
    onConfirm: (id: string | undefined, family: string) => void;
}

/** The page a part is chosen on. It fills the column it is put in; its tree scrolls under a fixed head. */
export function PartChooser({ label, value, index, model, workspaces, family: pageFamily, openAt, none, refusal, onCancel, onConfirm }: PartChooserProps) {
    const [draft, setDraft] = useState<string | undefined>(value);
    const [family, setFamily] = useState(pageFamily);
    const [layer, setLayer] = useState(() => defaultLayer(index, value) ?? index.layers[0]?.layer ?? '');
    const [search, setSearch] = useState('');
    const registryKinds = useMemo(() => model.registries?.kinds ?? [], [model]);
    const kindOrder = useMemo(() => registryKinds.map(kind => kind.name), [registryKinds]);
    const filter = useMemo(() => ({ layer, types: portTypeList(family) }), [layer, family]);
    const tree = useMemo(() => pickerTree(index, workspaces, filter, kindOrder), [index, workspaces, filter, kindOrder]);
    const [expanded, setExpanded] = useState<Set<string>>(() => initialOpen(tree, value, openAt));
    const toggle = (key: string) => setExpanded(current => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
    });
    // A new layer or port type is a new tree: open it the way the page opens, on the way to the part marked.
    const shown = useRef(tree);
    useEffect(() => {
        if (shown.current === tree) return;
        shown.current = tree;
        setExpanded(initialOpen(tree, draft, openAt));
    }, [tree, draft, openAt]);
    useEffect(() => {
        const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
        window.addEventListener('keydown', cancel);
        return () => window.removeEventListener('keydown', cancel);
    }, [onCancel]);
    const found = useMemo(() => searchParts(index, filter, search), [index, filter, search]);
    const kindLabel = (kind: string) => ontologyLabel(model.registries, kind);

    const marked = draft ? index.parts[draft] : undefined;
    const why = draft ? refusal?.(draft) : undefined;
    const unchanged = draft === value && family === pageFamily;
    const canConfirm = !why && !unchanged && (draft !== undefined || none !== undefined);

    const partRow = (id: string, key: string, depth: number, node?: PickerNode, trail?: string) => {
        const part = index.parts[id];
        const refused = refusal?.(id);
        const hasChildren = Boolean(node && node.children.length > 0);
        return (
            <ExplorerTreeRow
                key={key} id={key} depth={depth} label={part.name}
                hasChildren={hasChildren} expanded={expanded.has(key)} onToggle={hasChildren ? () => toggle(key) : undefined}
                selected={id === draft} reveal color={elementColor(part, model)}
                title={refused ?? `${part.name} · ${kindLabel(part.kind)}${part.ports ? ` · ${part.ports} port${part.ports === 1 ? '' : 's'}` : ''}\n${id}`}
                labelStyle={refused ? { color: COLOR.faint, textDecoration: 'line-through' } : undefined}
                trailing={<span style={{ fontSize: FONT.xs, color: COLOR.faint, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '45%' }}>{trail ?? kindLabel(part.kind)}</span>}
                count={node && node.count > 0 ? node.count : undefined}
                onClick={() => { if (!refused) setDraft(id); }}
            />
        );
    };
    const draw = (nodes: readonly PickerNode[], depth: number): React.ReactNode[] => nodes.flatMap(node => {
        const open = expanded.has(node.key);
        if (node.type === 'part') return [partRow(node.id, node.key, depth, node), ...(open ? draw(node.children, depth + 1) : [])];
        if (node.type === 'kind') {
            const extension = kindExtensionTag(node.kind, registryKinds);
            return [
                <ExplorerFolderRow
                    key={node.key} id={node.key} depth={depth} label={node.kind ? kindFolderLabel(node.kind, registryKinds) : 'No type'}
                    expanded={open} color={COLOR.faint} title={node.kind || 'Parts with no type'}
                    tag={extension ? <span style={{ marginLeft: 8, fontSize: FONT.xs, fontWeight: 600, color: COLOR.faint }}>{extension}</span> : undefined}
                    count={node.count} countColor={COLOR.muted} onToggle={() => toggle(node.key)}
                />,
                ...(open ? draw(node.children, depth + 1) : []),
            ];
        }
        if (node.type === 'package') return [
            <ExplorerFolderRow
                key={node.key} id={node.key} depth={depth} label={node.label} expanded={open} color={COLOR.faint}
                title={node.qualified ? `Declared in package ${node.qualified}` : 'Declared outside any package'}
                tag={<span style={{ marginLeft: 8, fontSize: FONT.xs, fontWeight: 600, color: COLOR.faint }}>package</span>}
                count={node.count} countColor={COLOR.muted} onToggle={() => toggle(node.key)}
            />,
            ...(open ? draw(node.children, depth + 1) : []),
        ];
        const isUncategorized = node.type === 'unlinked';
        const name = isUncategorized ? 'Uncategorized' : node.label;
        return [
            <ExplorerFolderRow
                key={node.key} id={node.key} depth={depth} label={name} expanded={open} heading={!isUncategorized}
                tint={isUncategorized ? COLOR.muted : undefined} color={isUncategorized ? COLOR.faint : COLOR.muted}
                title={isUncategorized ? UNCATEGORIZED_NOTE : node.root}
                tag={node.type === 'system' && node.tag ? <span style={{ marginLeft: 8, fontSize: FONT.xs, fontWeight: 600, color: COLOR.faint }}>{node.tag}</span> : undefined}
                count={node.count} countColor={COLOR.muted} onToggle={() => toggle(node.key)}
            />,
            ...(open && isUncategorized ? [<p key={`${node.key}:note`} style={{ margin: `2px 12px 6px ${12 + (depth + 1) * 16}px`, fontSize: FONT.xs, color: COLOR.muted, lineHeight: 1.45 }}>{UNCATEGORIZED_NOTE}</p>] : []),
            ...(open ? draw(node.children, depth + 1) : []),
        ];
    });

    const markedPath = marked ? pathOf(index, marked.id) : [];
    return (
        <section aria-label={`Choose: ${label}`} style={{ display: 'flex', flexDirection: 'column', gap: '12px', height: '100%', minHeight: 0 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 320px', minWidth: 0 }}>
                    <div style={{ fontSize: FONT.xs, color: COLOR.muted }}>Interfaces › {label}</div>
                    <h1 style={{ margin: '2px 0 0', fontSize: FONT.lg, color: COLOR.primary }}>Choose {none ? 'the second part' : 'the part'}</h1>
                    <p style={{ margin: '4px 0 0', fontSize: FONT.sm, color: COLOR.muted }}>
                        Go down from a system to the part you want, then confirm. Only parts that hold a port, or lead to one that does, are listed.
                    </p>
                </div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <ActionButton icon={ControlIcon.close} onClick={onCancel} title="Go back without changing anything (Esc)">Cancel</ActionButton>
                    <ActionButton variant="primary" icon={ControlIcon.check} disabled={!canConfirm} onClick={() => onConfirm(draft, family)}
                        title={why ?? (unchanged ? 'Mark a different part to confirm' : 'Use this choice')}>Confirm</ActionButton>
                </div>
            </div>

            <div style={{ display: 'grid', gap: '10px' }}>
                {index.layers.length > 1 && (
                    <Segmented label="Layer" value={layer} onChange={setLayer}
                        options={index.layers.map(l => ({ value: l.layer, label: layerName(l.layer) }))} />
                )}
                {index.portTypes.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.secondary }}>Port type</span>
                        <PortTypeSelect index={index} value={family} onChange={setFamily} />
                    </div>
                )}
                <SearchField value={search} onChange={setSearch} placeholder={`Find a part in ${layerName(layer)} by name, kind or id…`} label={`Search ${label}`} autoFocus />
            </div>

            <div role="tree" aria-label={label} style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: COLOR.surface, border: `1px solid ${COLOR.borderLight}`, borderRadius: '12px', padding: '4px 0' }}>
                {none && !search.trim() && (
                    <ExplorerTreeRow
                        id="none" depth={0} label={none.label} hasChildren={false} expanded={false} selected={draft === undefined}
                        title={none.note} labelStyle={{ fontWeight: 600 }}
                        trailing={<span style={{ fontSize: FONT.xs, color: COLOR.faint }}>{none.note}</span>}
                        onClick={() => setDraft(undefined)}
                    />
                )}
                {search.trim()
                    ? found.hits.map(hit => partRow(hit.id, `found:${hit.id}`, 0, undefined, hit.path.join(' › ') || kindLabel(index.parts[hit.id].kind)))
                    : draw(tree, 0)}
                {search.trim() && found.total === 0 && <p className="ui-system-none">No part in {layerName(layer)} matches.</p>}
                {search.trim() && found.total > found.hits.length && (
                    <p className="ui-system-none">{found.hits.length} of {found.total} matches shown. Add a word to narrow it.</p>
                )}
                {!search.trim() && tree.length === 0 && (
                    <p className="ui-system-none">No part in {layerName(layer)} holds {family ? 'a port of the types chosen' : 'a port'}.</p>
                )}
            </div>

            <div aria-live="polite" style={{ fontSize: FONT.sm, color: COLOR.secondary, minHeight: '1.4em' }}>
                {marked
                    ? <>Marked: <strong style={{ color: COLOR.primary }}>{marked.name}</strong> · {kindLabel(marked.kind)}{markedPath.length ? ` · ${markedPath.join(' › ')}` : ''}{why ? ` — ${why}` : ''}</>
                    : none ? <>Marked: <strong style={{ color: COLOR.primary }}>{none.label}</strong></> : 'No part marked yet.'}
            </div>
        </section>
    );
}

/** What is open when the page opens: the way to the marked part, else to the header's workspace, else the top level. */
function initialOpen(tree: readonly PickerNode[], value: string | undefined, openAt: string | undefined): Set<string> {
    const toPart = value ? keysToReveal(tree, { part: value }) : new Set<string>();
    if (toPart.size > 0) return toPart;
    const toSystem = openAt ? keysToReveal(tree, { system: openAt }) : new Set<string>();
    if (toSystem.size > 0) return toSystem;
    return new Set(tree.length <= 3 ? tree.map(node => node.key) : []);
}
