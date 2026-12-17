// ─── Floating AI Chat Button & Right Sidebar ─────────────────────────────────
// Always-accessible floating chat icon at bottom-right; clicking opens a
// right-hand Model Assistant sidebar without leaving the current page.

import { lazy, Suspense, useEffect, useState } from 'react';
import './floating-ai-chat.css';

const ChatPanel = lazy(() => import('../views/ChatPanel').then(m => ({ default: m.ChatPanel })));

export const OPEN_AI_CHAT = 'memo:open-ai-chat';

export function FloatingAiChat() {
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const onOpen = () => setOpen(true);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && open) setOpen(false);
        };
        window.addEventListener(OPEN_AI_CHAT, onOpen);
        window.addEventListener('keydown', onKey);
        return () => {
            window.removeEventListener(OPEN_AI_CHAT, onOpen);
            window.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <>
            {!open && (
                <button
                    type="button"
                    className="fac-fab"
                    onClick={() => setOpen(true)}
                    title="Open Model Assistant chat"
                    aria-label="Open Model Assistant chat"
                >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                        <path d="M12 7v2M12 13h.01" />
                    </svg>
                </button>
            )}

            {open && (
                <aside className="fac-sidebar" aria-label="Model Assistant chat">
                    <div className="fac-head">
                        <div className="fac-title">
                            <span className="fac-spark" aria-hidden="true">✦</span>
                            <span>Model Assistant</span>
                        </div>
                        <button
                            type="button"
                            className="fac-close"
                            onClick={() => setOpen(false)}
                            title="Close chat"
                            aria-label="Close Model Assistant chat"
                        >
                            ✕
                        </button>
                    </div>
                    <div className="fac-body">
                        <Suspense fallback={<div className="fac-loading">Loading assistant…</div>}>
                            <ChatPanel />
                        </Suspense>
                    </div>
                </aside>
            )}
        </>
    );
}
