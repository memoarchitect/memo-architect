// A folder in an explorer tree: chevron, folder, name and count. Every explorer draws its folders with it, so a folder looks and folds the same everywhere. A view only: what it holds is the caller's.

import type { MouseEvent, ReactNode } from 'react';
import { COLOR, FONT } from '../styles/tokens';
import { ExplorerTreeRow } from './ExplorerTreeRow';

export function FolderIcon({ open, color = COLOR.muted, pkg = false }: { open: boolean; color?: string; pkg?: boolean }) {
    // A SysML package is a yellow folder, the one colour a reader learns to look for.
    if (pkg) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={COLOR.packageFolder} stroke={COLOR.packageFolderEdge} strokeWidth="1" strokeLinejoin="round" />
                {open && <path d="M1.5 6.5h13v6.5H1.5z" fill="#FFFFFF" opacity="0.35" />}
            </svg>
        );
    }
    if (open) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
                <path d="M1.5 5h13v8H1.5z" fill={color} opacity="0.08" />
            </svg>
        );
    }
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
            <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
        </svg>
    );
}

/**
 * A folder: the explorer's one row (ExplorerTreeRow) with a folder icon, always foldable. By default choosing it
 * folds it; with `onClick` the row does that (opens a page) and the chevron folds. `heading` draws a top-level
 * group (a viewpoint) in the heading's weight.
 */
export function ExplorerFolderRow({
    label, count, expanded, onToggle, onClick, onContextMenu, color = COLOR.muted, tint, pkg = false, tag, tools, countTitle, countColor,
    heading = false, title, id, ariaLabel, testId, warning, depth = 0,
}: {
    label: ReactNode; count: number; expanded: boolean; onToggle: () => void; onContextMenu?: (event: MouseEvent) => void;
    /** What choosing the row does, when it is more than folding (the chevron still folds). */
    onClick?: () => void;
    /** The folder's colour. */
    color?: string;
    /** Set for a folder drawn apart (usages): its name takes this colour, in italics. */
    tint?: string;
    /** A SysML package: the yellow folder. */
    pkg?: boolean;
    tag?: ReactNode;
    /** Buttons after the row, shown on hover (ExplorerTreeRow `tools`). */
    tools?: ReactNode;
    countTitle?: string;
    /** The count's colour; the folder's own by default for a heading, muted otherwise. */
    countColor?: string;
    heading?: boolean;
    title?: string;
    id?: string;
    ariaLabel?: string;
    testId?: string;
    /** A warning mark at the end, with what it means (ExplorerTreeRow `warning`). */
    warning?: string;
    /** How deep the folder sits, for a folder inside a folder (a system under its system of systems). */
    depth?: number;
}) {
    return (
        <ExplorerTreeRow
            id={id ?? (typeof label === 'string' ? label : 'folder')}
            testId={testId}
            label={<>{label}{tag}</>}
            ariaLabel={ariaLabel ?? (typeof label === 'string' ? label : undefined)}
            title={title}
            depth={depth}
            hasChildren
            expanded={expanded}
            selected={false}
            icon={<FolderIcon open={expanded} color={color} pkg={pkg} />}
            onToggle={onToggle}
            onClick={() => (onClick ?? onToggle)()}
            onContextMenu={onContextMenu}
            count={count}
            countColor={countColor ?? (heading ? color : COLOR.muted)}
            countTitle={countTitle}
            tools={tools}
            warning={warning}
            labelStyle={heading
                ? { color: COLOR.primary, fontSize: FONT.explorer.group, fontWeight: 600 }
                : { color: tint ?? COLOR.secondary, fontSize: FONT.explorer.kind, fontWeight: 500, fontStyle: tint ? 'italic' : 'normal' }}
        />
    );
}
