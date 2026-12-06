import { useEffect, useRef, useState } from 'react';
import { alertDialog } from './AppDialogs';
import { confirmElementDelete } from './confirm-destructive';
import { FONT } from '../styles/tokens';
import { ElementKindIcon } from './ElementKindIcon';
import { explorerTextClass, useExplorerTextMode } from './ExplorerTextMode';

/** Shared explorer row used by hierarchical workspaces and Browser views. */
export function ExplorerTreeRow({
    id, label, depth, hasChildren, expanded, selected, badge, badgeColor = '#0F766E', count, title, onClick, onDelete,
    actions = [], ariaLabel, onToggle, trailing, color,
}: {
    id: string;
    label: React.ReactNode;
    depth: number;
    hasChildren: boolean;
    expanded: boolean;
    selected: boolean;
    badge?: string;
    badgeColor?: string;
    count?: number;
    title?: string;
    onClick: () => void;
    onDelete?: () => Promise<{ success: boolean; error?: string }>;
    /** Row-specific context-menu entries, shown above Delete. */
    actions?: { label: string; onSelect: () => void }[];
    /** What a screen reader calls the row, when the label is more than its name. */
    ariaLabel?: string;
    /**
     * Folding apart from choosing: the chevron becomes its own button, so a click on the row selects and a click on the
     * chevron folds. Without it a click on the row does both, as the caller's `onClick` decides.
     */
    onToggle?: () => void;
    /** Shown at the row's end, after the count: a status chip, say. */
    trailing?: React.ReactNode;
    /** The element's kind colour (lib/element-colors.ts): the row leads with the Model Explorer's icon in it. */
    color?: string;
}) {
    const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
    const menuRef = useRef<HTMLDivElement>(null);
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

    const chevron = (
        <span aria-hidden style={{
            width: 12, textAlign: 'center', flexShrink: 0, fontSize: 9, color: '#9CA3AF',
            transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform 120ms ease',
            visibility: hasChildren ? 'visible' : 'hidden', display: 'inline-block',
        }}>▶</span>
    );
    const indent = 8 + depth * 18;
    // The row follows the app's Long names setting itself, so any tree drawn with it wraps or fits, wherever it is.
    const [textMode] = useExplorerTextMode();
    return (
        <div role="none" className={explorerTextClass(textMode)} style={onToggle ? { display: 'flex', alignItems: 'center', paddingLeft: indent - 6 } : undefined}>
        {onToggle && (
            <button type="button" tabIndex={hasChildren ? 0 : -1} disabled={!hasChildren}
                aria-label={hasChildren ? `${expanded ? 'Collapse' : 'Expand'} ${ariaLabel ?? title ?? id}` : undefined}
                aria-hidden={hasChildren ? undefined : true}
                onClick={onToggle}
                style={{ border: 0, background: 'none', padding: '6px 2px', cursor: hasChildren ? 'pointer' : 'default', flexShrink: 0 }}>
                {chevron}
            </button>
        )}
        <button
            type="button"
            role="treeitem"
            aria-selected={selected}
            aria-expanded={hasChildren ? expanded : undefined}
            aria-label={ariaLabel}
            data-tree-id={id}
            onClick={onClick}
            onContextMenu={onDelete || actions.length ? event => {
                event.preventDefault();
                event.stopPropagation();
                setMenu({ x: event.clientX, y: event.clientY });
            } : undefined}
            title={title}
            className="flex items-center gap-1.5 w-full text-left"
            style={{
                minHeight: 28, padding: '4px 8px', paddingLeft: onToggle ? 4 : indent, flex: onToggle ? 1 : undefined, minWidth: 0,
                border: 0, borderRadius: 6, cursor: 'pointer',
                background: selected ? '#2DD4A818' : 'transparent', color: selected ? '#0F766E' : '#374151',
            }}
            onMouseEnter={event => { if (!selected) event.currentTarget.style.background = '#F0F0ED'; }}
            onMouseLeave={event => { event.currentTarget.style.background = selected ? '#2DD4A818' : 'transparent'; }}
        >
            {!onToggle && chevron}
            {color && <ElementKindIcon color={color} />}
            {badge && <span style={{
                minWidth: 27, height: 17, padding: '0 4px', borderRadius: 4, flexShrink: 0,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                background: `${badgeColor}18`, color: badgeColor, fontSize: 9, fontWeight: 800,
            }}>{badge}</span>}
            <span className="truncate" style={{ flex: 1, fontSize: FONT.xs, fontWeight: hasChildren ? 650 : 500 }}>{label}</span>
            {count !== undefined && <span style={{ color: '#9CA3AF', fontSize: 9 }}>{count}</span>}
            {trailing}
        </button>
        {menu && (onDelete || actions.length > 0) && <div ref={menuRef} role="menu" className="fixed z-50 rounded-lg overflow-hidden py-1" style={{
            left: menu.x, top: menu.y, minWidth: 180, background: '#FFFFFF', border: '1px solid #E5E7EB',
            boxShadow: '0 8px 24px rgba(0,0,0,0.16)',
        }}>
            {actions.map(action => (
                <button key={action.label} type="button" role="menuitem"
                    onClick={() => { setMenu(null); action.onSelect(); }}
                    style={{
                        width: '100%', border: 0, padding: '8px 12px', textAlign: 'left', cursor: 'pointer',
                        background: '#FFFFFF', color: '#374151', fontSize: 12, fontWeight: 600,
                    }}>{action.label}</button>
            ))}
            {onDelete && <button type="button" role="menuitem" onClick={async () => {
                setMenu(null);
                const nameStr = typeof label === 'string' ? label : (title ?? 'this element');
                if (!await confirmElementDelete(nameStr)) return;
                const result = await onDelete();
                if (!result.success) void alertDialog(result.error ?? 'The element could not be deleted.', 'Not deleted');
            }} style={{
                width: '100%', border: 0, padding: '8px 12px', textAlign: 'left', cursor: 'pointer',
                background: '#FFFFFF', color: '#DC2626', fontSize: 12, fontWeight: 600,
            }}>Delete element…</button>}
        </div>}
        </div>
    );
}
