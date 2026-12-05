// Which system, or system of systems, a matrix is about. The choices are the
// workspaces memo-tools found (`workspaceMembership`), never a list kept here.
// A matrix tied to one runs its queries in that workspace and shows its model.

import { useMemo } from 'react';
import { useModelStore } from '../store/model-store';
import { useSystemChoices } from '../store/system-choices';
import { workspaceOptions } from '../lib/workspace-scope';
import { COLOR, FONT } from '../styles/tokens';
import { SystemSelect } from './ui/SystemSelect';

interface Props {
    value: string | undefined;
    onChange: (system: string | undefined) => void;
    disabled?: boolean;
    /** What "no system" means where this is shown. */
    noneLabel?: string;
}

/** The workspaces on offer, or none when the model has no systems. */
export function useSystemOptions() {
    const membership = useModelStore(s => s.model?.workspaceMembership);
    return useMemo(() => workspaceOptions(membership), [membership]);
}

export function MatrixSystemSelect({ value, onChange, disabled, noneLabel = 'Whole model' }: Props) {
    const choices = useSystemChoices({ withIds: true });
    if (choices.length === 0) return null;
    return (
        <label style={{ display: 'grid', gap: '4px' }}>
            <span style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.secondary }}>System</span>
            <SystemSelect
                label="System" choices={choices} leading={[{ value: '', label: noneLabel }]} disabled={disabled}
                value={choices.some(choice => choice.value === value) ? value ?? '' : ''}
                onChange={system => onChange(system || undefined)}
                style={{ padding: '7px 9px', border: `1px solid ${COLOR.border}`, borderRadius: '7px', fontSize: FONT.sm, color: COLOR.primary, background: COLOR.surface, width: '100%', boxSizing: 'border-box' }}
            />
        </label>
    );
}
