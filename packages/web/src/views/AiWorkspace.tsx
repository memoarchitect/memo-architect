// ─── AI Workspace ────────────────────────────────────────────────────────────
// Model Assistant chat host (SysML Generator and Pending Changes removed).

import { ChatPanel } from './ChatPanel';

export function AiWorkspace() {
    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            <div style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}>
                <ChatPanel />
            </div>
        </div>
    );
}
