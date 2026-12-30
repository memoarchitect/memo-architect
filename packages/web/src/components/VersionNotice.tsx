// ─── The project lists other MEMO versions than Architect uses ───────────────

import { useModelStore } from '../store/model-store';

export function VersionNotice() {
    const message = useModelStore(s => s.versionNotice);
    if (!message) return null;
    return (
        <div role="status" className="flex items-center gap-2 px-4 py-1" style={{ background: '#FEF3C7', borderBottom: '1px solid #FCD34D', fontSize: 12, color: '#78350F' }}>
            <span>{message.replaceAll('`', '')}</span>
            <span style={{ flex: 1 }} />
            <button type="button" onClick={() => useModelStore.setState({ versionNotice: null })}
                style={{ background: 'none', border: 0, cursor: 'pointer', fontWeight: 600, color: '#78350F', fontSize: 12 }}>Dismiss</button>
        </div>
    );
}
