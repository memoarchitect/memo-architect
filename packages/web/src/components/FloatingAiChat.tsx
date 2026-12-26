// ─── Floating AI Chat Button & Right Sidebar ─────────────────────────────────
// Always-accessible floating chat icon at bottom-right; clicking opens a
// right-hand Model Assistant sidebar without leaving the current page.

import { lazy, Suspense, useEffect, useState } from 'react';
import { useModelStore } from '../store/model-store';
import { MemoBrainSvg } from './UnifiedTopBar';
import './floating-ai-chat.css';

const ChatPanel = lazy(() => import('../views/ChatPanel').then(m => ({ default: m.ChatPanel })));

export const OPEN_AI_CHAT = 'memo:open-ai-chat';

export function FloatingAiChat() {
    const [open, setOpen] = useState(false);
    const waiting = useModelStore(s => s.aiProposals.length);
    const setActiveView = useModelStore(s => s.setActiveView);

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
            {open && (
                <aside className="fac-sidebar" aria-label="Model Assistant chat">
                    <div className="fac-head">
                        <div className="fac-title">
                            <MemoBrainSvg size={24} />
                            <span>Model Assistant</span>
                        </div>
                        <button type="button" className="fac-pending" title="Changes AI coding tools proposed, waiting for you to apply them"
                            onClick={() => { setOpen(false); setActiveView({ type: 'ai-pending' }); }}>
                            Pending changes{waiting > 0 && ` (${waiting})`}
                        </button>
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
