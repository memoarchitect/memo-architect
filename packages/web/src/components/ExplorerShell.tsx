// ─── The frame every explorer stands in ──────────────────────────────────────
//
// A list at the left of a page (the Model Explorer, Use Cases, UI Screens, the
// saved matrices, the interface pages, the analyses) is an explorer, and every
// explorer is drawn in this one frame, so they all behave alike
// (docs/design/ui-guidelines.md, "One explorer frame"):
//
//   * its title, the page's own actions (+ New), the Long names menu and ‹ to collapse it;
//   * collapsed, a thin bar with › and the title down its side; one setting for every explorer;
//   * a drag handle on its right edge, one width for every explorer, double-click to reset;
//   * while it stands, the menu is put away to its strip (useSidePanel).
//
// The page hands over only what is inside: the frame owns everything around it.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useModelStore } from '../store/model-store';
import { COLOR } from '../styles/tokens';
import { ExplorerTextModeButton, explorerTextClass, useExplorerTextMode } from './ExplorerTextMode';
import { useSidePanel } from './side-panel';
import { ToolButton } from './ui/Controls';

const WIDTH_KEY = 'memo-explorer-width';
export const EXPLORER_DEFAULT_WIDTH = 300;
export const EXPLORER_MIN_WIDTH = 240;
const EXPLORER_MAX_WIDTH = 720;
/** Page space an explorer must never eat into. */
const PAGE_RESERVE = 320;

/** Widest an explorer may be drawn now, given the window. */
function maxWidthNow(): number {
    // innerWidth is 0 for a minimized window: fall back to the absolute maximum so a passing zero never shrinks it.
    if (typeof window === 'undefined' || !window.innerWidth) return EXPLORER_MAX_WIDTH;
    return Math.max(EXPLORER_MIN_WIDTH, Math.min(EXPLORER_MAX_WIDTH, window.innerWidth - PAGE_RESERVE));
}

const clamp = (width: number): number => Number.isFinite(width)
    ? Math.min(EXPLORER_MAX_WIDTH, Math.max(EXPLORER_MIN_WIDTH, width))
    : EXPLORER_DEFAULT_WIDTH;

function savedWidth(): number {
    try {
        const saved = Number.parseInt(localStorage.getItem(WIDTH_KEY) ?? '', 10);
        return Number.isFinite(saved) ? clamp(saved) : EXPLORER_DEFAULT_WIDTH;
    } catch {
        return EXPLORER_DEFAULT_WIDTH;
    }
}

/**
 * The width every explorer shares. `preferred` is what the person dragged to and is kept; `width` is what fits in the
 * window today, so a narrow window narrows the panel without losing the preference.
 */
function useExplorerWidth() {
    const [preferred, setPreferred] = useState(savedWidth);
    const [maxWidth, setMaxWidth] = useState(maxWidthNow);
    const width = Math.min(preferred, maxWidth);
    const stopRef = useRef<(() => void) | null>(null);

    const set = useCallback((next: number) => setPreferred(Math.max(EXPLORER_MIN_WIDTH, Math.min(maxWidthNow(), next))), []);
    const stop = useCallback(() => { stopRef.current?.(); stopRef.current = null; }, []);

    const startDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        stop();
        const startX = event.clientX;
        const startWidth = width;
        const { cursor, userSelect } = document.body.style;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
        const move = (moveEvent: PointerEvent) => set(startWidth + moveEvent.clientX - startX);
        const end = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', end);
            window.removeEventListener('pointercancel', end);
            document.body.style.cursor = cursor;
            document.body.style.userSelect = userSelect;
            stopRef.current = null;
        };
        stopRef.current = end;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
    }, [set, stop, width]);

    useEffect(() => {
        try { localStorage.setItem(WIDTH_KEY, String(Math.round(preferred))); } catch { /* storage off: the width lasts this visit */ }
    }, [preferred]);

    useEffect(() => {
        const onResize = () => setMaxWidth(maxWidthNow());
        window.addEventListener('resize', onResize);
        return () => { window.removeEventListener('resize', onResize); stop(); };
    }, [stop]);

    return { width, maxWidth, set, startDrag };
}

export function ExplorerShell({ title, actions, children, label }: {
    /** The place's name, as the menu gives it (navigation/nav-sections.ts, placeOf). */
    title: string;
    /** The page's own buttons beside the title, such as + New. */
    actions?: ReactNode;
    children: ReactNode;
    /** What a screen reader calls the panel; the title by default. */
    label?: string;
}) {
    useSidePanel();
    const collapsed = useModelStore(s => s.sidebarCollapsed);
    const toggle = useModelStore(s => s.toggleSidebar);
    const [textMode, setTextMode] = useExplorerTextMode();
    const { width, maxWidth, set, startDrag } = useExplorerWidth();

    if (collapsed) {
        return (
            <button
                type="button"
                className="flex flex-col items-center py-2 gap-1 flex-shrink-0"
                onClick={toggle}
                title={`Expand ${title}`}
                aria-label={`Expand ${title}`}
                style={{ width: 36, background: '#FAFAF8', border: 'none', borderRight: `1px solid ${COLOR.border}`, cursor: 'pointer' }}
            >
                <span style={{ color: COLOR.muted, fontSize: 18, lineHeight: 1 }}>›</span>
                <span style={{ color: COLOR.muted, fontSize: 10, writingMode: 'vertical-rl' }}>{title}</span>
            </button>
        );
    }

    return (
        <aside
            aria-label={label ?? title}
            data-testid="explorer-shell"
            className={`flex flex-col flex-shrink-0 ${explorerTextClass(textMode)}`}
            style={{
                // Fit: as wide as the longest name, from the width the person set up to the widest the window allows.
                position: 'relative', minHeight: 0,
                width: textMode === 'fit' ? 'max-content' : `${width}px`,
                ...(textMode === 'fit' ? { minWidth: width, maxWidth } : {}),
                background: COLOR.surface, borderRight: `1px solid ${COLOR.border}`,
            }}
        >
            <div className="flex items-center justify-between" style={{ padding: '14px 10px 6px 16px', flexShrink: 0, gap: 6 }}>
                {/* In a dashboard section's style (shelf.css `.ui-shelf-title`). */}
                <span className="truncate" style={{ fontSize: 18, fontWeight: 650, letterSpacing: '-0.01em', color: COLOR.primary }}>{title}</span>
                <span className="flex items-center" style={{ gap: 2, flexShrink: 0 }}>
                    {actions}
                    <ExplorerTextModeButton mode={textMode} onChange={setTextMode} />
                    <ToolButton label={`Collapse ${title}`} onClick={toggle}>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                            <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                    </ToolButton>
                </span>
            </div>

            {/* The body scrolls; the frame and its drag handle do not, so the handle is always at the edge. */}
            <div className="flex flex-col flex-1" style={{ minHeight: 0, overflow: 'auto' }}>{children}</div>

            <div
                className="memo-explorer-resizer"
                role="separator"
                aria-label={`Resize ${title}`}
                aria-orientation="vertical"
                aria-valuemin={EXPLORER_MIN_WIDTH}
                aria-valuemax={maxWidth}
                aria-valuenow={Math.round(width)}
                tabIndex={0}
                title="Drag to resize · Double-click to reset"
                onPointerDown={startDrag}
                onDoubleClick={() => set(EXPLORER_DEFAULT_WIDTH)}
                onKeyDown={event => {
                    const to = event.key === 'ArrowLeft' ? width - 20 : event.key === 'ArrowRight' ? width + 20
                        : event.key === 'Home' ? EXPLORER_MIN_WIDTH : event.key === 'End' ? maxWidth : undefined;
                    if (to === undefined) return;
                    event.preventDefault();
                    set(to);
                }}
            />
        </aside>
    );
}

/** An explorer's New: a + beside the title, the one look every explorer gives it. `label` says what it makes. */
export function NewButton({ label, onClick, title, disabled, pressed }: {
    label: string; onClick: () => void; title?: string; disabled?: boolean; pressed?: boolean;
}) {
    return (
        <ToolButton label={label} title={title} onClick={onClick} disabled={disabled} pressed={pressed}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
        </ToolButton>
    );
}
