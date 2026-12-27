// ─── AI Tools ────────────────────────────────────────────────────────────────
// The Model Assistant, and the changes AI coding tools proposed over MCP, which wait here until someone
// applies or discards them.

import { useModelStore } from '../store/model-store';
import { ChatPanel } from './ChatPanel';
import { PendingAiChanges } from './PendingAiChanges';
import './ai-workspace.css';

const TABS = [
    { view: 'ask', label: 'Model Assistant' },
    { view: 'ai-pending', label: 'Pending changes' },
] as const;

export function AiWorkspace() {
    const current = useModelStore(s => s.activeView.type) === 'ai-pending' ? 'ai-pending' : 'ask';
    const setActiveView = useModelStore(s => s.setActiveView);
    const waiting = useModelStore(s => s.aiProposals.length);
    return (
        <div className="aiw">
            <nav className="aiw-tabs" aria-label="AI Tools">
                {TABS.map(tab => (
                    <button key={tab.view} type="button" aria-current={current === tab.view ? 'page' : undefined}
                        onClick={() => setActiveView({ type: tab.view })}>
                        {tab.label}
                        {tab.view === 'ai-pending' && waiting > 0 && <span className="aiw-count">{waiting}</span>}
                    </button>
                ))}
            </nav>
            <div className="aiw-body">{current === 'ask' ? <ChatPanel /> : <PendingAiChanges />}</div>
        </div>
    );
}
