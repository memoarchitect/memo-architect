// ─── The one row of every explorer ───────────────────────────────────────────
//
// Every list or tree of model things a person picks from (the Model Explorer, Use Cases, UI Screens, the
// Guided Pathways trees, the saved matrices and pages, the views and documents) draws an item with this row,
// configured by its props, never copied (docs/design/ui-guidelines.md, "One explorer"). Its look is the Model
// Explorer's: a chevron that folds, the kind's icon in its colour, the label (ExplorerElementIdentity for an
// element), then whatever the list adds at the end (tags, a child count, findings). Optional, per list:
//
//   onToggle      the chevron folds apart from choosing; without it the row's click does what the caller decides
//   checked       the multi-select box that shows on hover (onCheck), as the Model Explorer has
//   onDragStart   the row can be dragged (to a diagram, to a folder)
//   actions / onDelete, or onContextMenu   the row's own context menu, or the caller's
//   icon          what leads the row in place of the kind's icon: a folder, a view's type badge
//   tools         buttons after the row (favourite, delete): shown on hover, or always with `ex-row-keep`
//   reveal        scroll the row into view when it becomes selected
//
// A folder is this row too (ExplorerFolderRow); so are the "+ New …" rows (ExplorerActionRow) and the
// captions over a group (ExplorerCaption), below.
//
// Hover and selection are CSS (explorer-row.css). The row follows the app's one Long names setting itself.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { alertDialog } from './AppDialogs';
import { confirmElementDelete } from './confirm-destructive';
import { ChevronIcon } from './ui/ChevronIcon';
import { ElementKindIcon } from './ElementKindIcon';
import { ExplorerCountBadge } from './ExplorerCountBadge';
import { inkColor } from '../lib/element-colors';
import { explorerTextClass, useExplorerTextMode } from './ExplorerTextMode';
import { COLOR, FONT } from '../styles/tokens';
import './explorer-row.css';

/** How far one level steps in. */
export const EXPLORER_INDENT = 16;

export function ExplorerTreeRow({
    id, label, depth, indent, hasChildren, expanded, selected, badge, badgeColor = '#0F766E', count, title, onClick, onDelete,
    actions = [], ariaLabel, onToggle, trailing, color, checked, onCheck, onDragStart, onContextMenu, violations, warning,
    icon, tools, countColor = '#6B7280', countTitle, reveal, labelStyle, testId,
}: {
    id: string;
    label: ReactNode;
    depth: number;
    /** The row's left offset in pixels, when the list measures its own nesting; `depth` steps otherwise. */
    indent?: number;
    hasChildren: boolean;
    expanded: boolean;
    selected: boolean;
    /** A short text tag before the label, for a row that is not an element (a screen, a diagram type). */
    badge?: string;
    badgeColor?: string;
    /** How many rows it holds, shown at the end as the Model Explorer shows it. */
    count?: number;
    title?: string;
    onClick: (event: ReactMouseEvent) => void;
    onDelete?: () => Promise<{ success: boolean; error?: string }>;
    /** Row-specific context-menu entries, shown above Delete. */
    actions?: { label: string; onSelect: () => void }[];
    /** What a screen reader calls the row, when the label is more than its name. */
    ariaLabel?: string;
    /** Folding apart from choosing: the chevron is its own button. */
    onToggle?: () => void;
    /** Shown at the row's end, before the count: tags, a status chip. */
    trailing?: ReactNode;
    /** The element's kind colour (lib/element-colors.ts): the row leads with the kind's icon in it. */
    color?: string;
    /** The multi-select box: shown while checked or on hover, when `onCheck` is given. */
    checked?: boolean;
    onCheck?: () => void;
    onDragStart?: (event: DragEvent) => void;
    /** The caller's own context menu; it replaces the row's `actions` / `onDelete` menu. */
    onContextMenu?: (event: ReactMouseEvent) => void;
    /** Rule findings on the element, in red at the end. */
    violations?: number;
    /** A warning mark at the end, with what it means. */
    warning?: string;
    /** Leads the row in place of the kind's icon. */
    icon?: ReactNode;
    /** Buttons after the row, shown on hover; a child with class `ex-row-keep` always shows. */
    tools?: ReactNode;
    countColor?: string;
    countTitle?: string;
    /** Scroll into view when selected. */
    reveal?: boolean;
    /** The label's own look: a group heading, a tinted folder. */
    labelStyle?: CSSProperties;
    testId?: string;
}) {
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [textMode] = useExplorerTextMode();
    const rowRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (reveal && selected) rowRef.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }, [reveal, selected]);
    useEffect(() => {
        if (!menu) return;
        const close = (event: MouseEvent) => {
            if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
        };
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenu(null); };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('mousedown', close);
            document.removeEventListener('keydown', escape);
        };
    }, [menu]);

    const ownMenu = !!onDelete || actions.length > 0;
    const left = indent ?? 4 + depth * EXPLORER_INDENT;
    const state = `${selected ? ' ex-row--selected' : ''}${checked ? ' ex-row--checked' : ''}`;
    const name = ariaLabel ?? title ?? id;
    return (
        <div ref={rowRef} role="none" data-testid={testId} className={`ex-row${state} ${explorerTextClass(textMode)}`} style={{ paddingLeft: left }}
            draggable={!!onDragStart} onDragStart={onDragStart ? event => { event.stopPropagation(); onDragStart(event); } : undefined}>
            {onToggle ? (
                <button type="button" className="ex-row-chevron" tabIndex={hasChildren ? 0 : -1} disabled={!hasChildren}
                    aria-label={hasChildren ? `${expanded ? 'Collapse' : 'Expand'} ${name}` : undefined}
                    aria-hidden={hasChildren ? undefined : true} onClick={onToggle}>
                    {hasChildren && <ChevronIcon expanded={expanded} size={12} color={COLOR.muted} />}
                </button>
            ) : (
                <span className="ex-row-chevron" aria-hidden="true">{hasChildren && <ChevronIcon expanded={expanded} size={12} color={COLOR.muted} />}</span>
            )}
            {onCheck && (
                <input type="checkbox" className="ex-row-check" checked={!!checked} aria-label={`Select ${name}`}
                    onChange={onCheck} onClick={event => event.stopPropagation()} />
            )}
            <button
                type="button"
                role="treeitem"
                className="ex-row-main"
                aria-selected={selected}
                aria-expanded={hasChildren ? expanded : undefined}
                aria-label={ariaLabel}
                data-tree-id={id}
                title={title}
                onClick={onClick}
                onContextMenu={onContextMenu ?? (ownMenu ? event => {
                    event.preventDefault();
                    event.stopPropagation();
                    setMenu({ x: event.clientX, y: event.clientY });
                } : undefined)}
            >
                {icon ?? (color && <ElementKindIcon color={color} />)}
                {badge && <span className="ex-row-badge" style={{ background: `${badgeColor}18`, color: badgeColor }}>{badge}</span>}
                <span className="truncate ex-row-label" style={{ fontSize: FONT.explorer.item, ...labelStyle }}>{label}</span>
                {trailing}
                {count !== undefined && <ExplorerCountBadge count={count} color={countColor} title={countTitle} />}
                {warning && <span className="ex-row-warning" title={warning}>⚠</span>}
                {!!violations && <span className="ex-row-violations">{violations}</span>}
            </button>
            {tools && <span className="ex-row-tools">{tools}</span>}
            {menu && ownMenu && <div ref={menuRef} role="menu" className="fixed z-50 rounded-lg overflow-hidden py-1" style={{
                left: menu.x, top: menu.y, minWidth: 180, background: '#FFFFFF', border: '1px solid #E5E7EB',
                boxShadow: '0 8px 24px rgba(0,0,0,0.16)',
            }}>
                {actions.map(action => (
                    <button key={action.label} type="button" role="menuitem" className="ex-row-menuitem"
                        onClick={() => { setMenu(null); action.onSelect(); }}>{action.label}</button>
                ))}
                {onDelete && <button type="button" role="menuitem" className="ex-row-menuitem ex-row-menuitem--danger" onClick={async () => {
                    setMenu(null);
                    const nameStr = typeof label === 'string' ? label : name;
                    if (!await confirmElementDelete(nameStr)) return;
                    const result = await onDelete();
                    if (!result.success) void alertDialog(result.error ?? 'The element could not be deleted.', 'Not deleted');
                }}>Delete element…</button>}
            </div>}
        </div>
    );
}

/** A row that makes something new in its branch ("+ New View"): the one look every explorer gives it. */
export function ExplorerActionRow({ label, onClick, depth = 0 }: { label: string; onClick: () => void; depth?: number }) {
    return (
        <button type="button" className="ex-action" style={{ paddingLeft: 8 + depth * EXPLORER_INDENT }} onClick={onClick}>
            <span aria-hidden="true" className="ex-action-plus">+</span> {label}
        </button>
    );
}

/** A caption over a group of rows that does not fold (a group name, a layer). `color` marks it, as a layer's colour. */
export function ExplorerCaption({ label, color, title }: { label: ReactNode; color?: string; title?: string }) {
    return (
        <div className="ex-caption" title={title} style={color ? { color: inkColor(color), borderLeft: `3px solid ${color}` } : undefined}>{label}</div>
    );
}
