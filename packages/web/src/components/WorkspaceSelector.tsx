// ─── Workspace ───────────────────────────────────────────────────────────────
//
// Which part of the model the pages show: the system of systems, a virtual system, or one system, nested
// as the model holds them (`SystemSelect`). The choices are
// the workspaces memo-tools found from the links (`workspaceMembership`), never a list kept here.
// Saved for this person only, in the model's git-ignored `memo.user.yaml`, with the role.
// ─────────────────────────────────────────────────────────────────────────────

import { useModelStore } from '../store/model-store';
import { useSystemChoices } from '../store/system-choices';
import { SystemSelect } from './ui/SystemSelect';

export function WorkspaceSelector({ tone = 'dark', label = 'Workspace', compact = false }: { tone?: 'dark' | 'light'; label?: string; compact?: boolean }) {
    const light = tone === 'light';
    const workspace = useModelStore(s => s.workspace);
    const setWorkspace = useModelStore(s => s.setWorkspace);
    const choices = useSystemChoices();

    if (choices.length === 0) return null;
    const known = choices.some(choice => choice.value === workspace);
    return (
        <label
            title="Show one system, or the system of systems. Saved for you only, in memo.user.yaml (ignored by git)."
            style={{ display: 'flex', alignItems: 'center', gap: 8, color: light ? '#324E67' : 'rgba(255,255,255,0.62)', fontSize: light ? '14px' : '12px' }}
        >
            {/* On a light page the row around it names it already. */}
            {!light && label}
            <SystemSelect
                label={label} choices={choices} leading={[{ value: '', label: 'Whole model' }]}
                value={known ? workspace ?? '' : ''}
                onChange={value => setWorkspace(value || null)}
                style={{
                    background: light ? '#fff' : 'rgba(255,255,255,0.06)', color: light ? '#082744' : 'rgba(255,255,255,0.85)',
                    border: light ? '1px solid #D8E2E9' : '1px solid rgba(255,255,255,0.14)', borderRadius: 6, padding: light ? '5px 8px' : '3px 6px', fontSize: light && !compact ? '14px' : '12px',
                    ...(compact ? { minWidth: 0, maxWidth: 170 } : {}),
                }}
            />
        </label>
    );
}
