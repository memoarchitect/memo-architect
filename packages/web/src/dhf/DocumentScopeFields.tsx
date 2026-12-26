import { useMemo } from 'react';
import { COLOR, FONT, RADIUS } from '../styles/tokens';
import { SystemSelect } from '../components/ui/SystemSelect';
import { useModelStore } from '../store/model-store';
import { useSystemChoices } from '../store/system-choices';
import { kindParents } from '../analysis/kind-hierarchy';
import { isSystemKind } from '../lib/system-grouping';
import { documentVersions, scopeIdentity, type DocumentScope } from './scope';

const field = { border: `1px solid ${COLOR.border}`, borderRadius: RADIUS.sm, background: COLOR.surface,
    color: COLOR.primary, fontSize: FONT.sm, padding: '7px 10px', maxWidth: 230 };

/** One dependent pair for document defaults, creation and editing. */
export function DocumentScopeFields({ value, onChange, allowGlobal = false, inheritedVersion }: {
    value: DocumentScope;
    onChange: (next: DocumentScope) => void;
    allowGlobal?: boolean;
    inheritedVersion?: string;
}) {
    const model = useModelStore(s => s.model);
    const workspaces = useSystemChoices();
    const ontologies = useModelStore(s => s.availableOntologies);
    const choices = useMemo(() => {
        const parents = kindParents(ontologies);
        const listed = new Set(workspaces.map(line => line.value));
        const other = Object.values(model?.elements ?? {})
            .filter(el => !listed.has(el.id) && isSystemKind(el.kind, parents))
            .map(el => ({ key: el.id, value: el.id, label: el.name || el.id, depth: 0 }))
            .sort((a, b) => a.label.localeCompare(b.label));
        return [...workspaces, ...other];
    }, [model, workspaces, ontologies]);
    const { systemId, versionId } = value;
    const versions = useMemo(() => documentVersions(model, systemId), [model, systemId]);
    const missing = systemId && !choices.some(line => line.value === systemId);
    return <div className="flex flex-wrap items-center gap-2 text-xs">
        <span>System</span>
        <SystemSelect style={field} label="Document system" choices={choices} value={systemId ?? ''}
            leading={[
                ...(allowGlobal ? [{ value: '', label: 'Model-wide' }] : []),
                ...(missing ? [{ value: systemId, label: model?.elements[systemId]?.name || systemId }] : []),
            ]}
            disabled={!choices.length && !systemId}
            onChange={id => onChange({ systemId: id || undefined, versionId: id ? 'working' : undefined })} />
        {systemId && <label className="flex items-center gap-2">Version
            <select style={field} className="ui-system-select" aria-label="Document version" value={versionId ?? (inheritedVersion ? '' : 'working')}
                onChange={e => onChange({ systemId, versionId: e.target.value })}>
                {!versionId && inheritedVersion && <option value="" disabled>Inherited · {inheritedVersion}</option>}
                <option value="working">Working</option>
                {versionId && versionId !== 'working' && !versions.some(row => row.id === versionId)
                    && <option disabled value={versionId}>Release unavailable</option>}
                {versions.map(row => <option key={row.id} value={row.id}>
                    {row.version === row.label ? row.label : `${row.label} · ${row.version}`}
                </option>)}
            </select>
        </label>}
        {!choices.length && !systemId && <span>Add a system to the model to choose a version.</span>}
    </div>;
}

export function DefaultDocumentScope({ value, update }: {
    value: DocumentScope;
    update: (next: DocumentScope & { product: string; version: string }) => void;
}) {
    const model = useModelStore(s => s.model);
    return <DocumentScopeFields value={value} onChange={next => update({ ...next, ...scopeIdentity(model, next) })} />;
}
