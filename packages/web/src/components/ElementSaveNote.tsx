// ─── The state of an element's save ──────────────────────────────────────────

import { useModelStore } from '../store/model-store';
import { refusedValues } from '../store/refused-edits';

const box = { padding: '6px 10px', borderRadius: 6, fontSize: 12, lineHeight: 1.45, boxShadow: '0 2px 8px rgba(0,0,0,0.12)' } as const;
const link = { marginRight: 12, padding: 0, border: 0, background: 'none', color: 'inherit', fontSize: 12, textDecoration: 'underline', cursor: 'pointer' } as const;

/**
 * Says that an element's edit is being saved, and which edits were refused, with what was typed and why. It goes last in
 * a scrolling container and lies over its bottom edge without a height of its own, so no field moves when it comes or
 * goes. `bottom` makes up for the container's padding.
 */
export function ElementSaveNote({ elementId, bottom = 0 }: { elementId: string; bottom?: number }) {
    const save = useModelStore(s => (s.elementSave?.elementId === elementId ? s.elementSave : null));
    const refused = useModelStore(s => s.refusedEdits[elementId]);
    const retryRefusedEdit = useModelStore(s => s.retryRefusedEdit);
    const dismissRefusedEdit = useModelStore(s => s.dismissRefusedEdit);
    if (!refused && save?.state !== 'saving') return null;
    return (
        <div style={{ position: 'sticky', bottom, height: 0, zIndex: 10, pointerEvents: 'none' }}>
            <div style={{ position: 'absolute', bottom: 8, left: 8, right: 8, maxWidth: 560, display: 'grid', gap: 6 }}>
                {refused && (
                    <div role="alert" style={{ ...box, pointerEvents: 'auto', color: '#B91C1C', background: '#FEE2E2' }}>
                        <div style={{ maxHeight: 160, overflowY: 'auto', overflowWrap: 'anywhere' }}>
                            <strong>Not saved</strong>
                            {refusedValues(refused).map(([field, value]) => <div key={field}>{field}: {value === '' ? '(removed)' : value}</div>)}
                            <div style={{ marginTop: 4 }}>{refused.reason}</div>
                        </div>
                        <div style={{ marginTop: 4 }}>
                            <button type="button" style={link} disabled={save?.state === 'saving'} onClick={() => void retryRefusedEdit(elementId)}>Try again</button>
                            <button type="button" style={link} onClick={() => dismissRefusedEdit(elementId)}>Dismiss</button>
                        </div>
                    </div>
                )}
                {save?.state === 'saving' && <div role="status" style={{ ...box, color: '#4B5563', background: '#F3F4F6' }}>{save.message}</div>}
            </div>
        </div>
    );
}
