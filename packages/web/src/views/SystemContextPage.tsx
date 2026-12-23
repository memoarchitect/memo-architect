import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DiagramKind, isContextViewpoint, operationalConforms } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { SystemSelect } from '../components/ui/SystemSelect';
import { useSystemChoices } from '../store/system-choices';
import { diagramUrl } from '../router';
import { savedRef } from '../lib/element-refs';
import { GuidedContextSetup } from './GuidedContextSetup';
import './context-page.css';

const CONTEXT_PALETTE = ['User', 'MemoActor', 'OperationalEntity', 'UseContext', 'UseEnvironment', 'System', 'SystemOfSystems'];

export function SystemContextPage() {
    const model = useModelStore(s => s.model);
    const guide = useModelStore(s => s.guide);
    const workspace = useModelStore(s => s.workspace);
    const setWorkspace = useModelStore(s => s.setWorkspace);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createDiagram = useModelStore(s => s.createDiagram);
    const navigate = useNavigate();
    const [params, setParams] = useSearchParams();
    const systemChoices = useSystemChoices();
    const [creating, setCreating] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const requestedSystem = params.get('system');
    const selectedSystemId = useMemo(() => {
        if (!model) return '';
        if (requestedSystem && model.elements[requestedSystem]) return requestedSystem;
        if (workspace && model.elements[workspace]) return workspace;
        return systemChoices[0]?.value ?? '';
    }, [model, requestedSystem, workspace, systemChoices]);

    const system = model && selectedSystemId ? model.elements[selectedSystemId] : undefined;
    const canWrite = connected && !pinned;

    const selectSystem = (id: string) => {
        setNotice(null);
        setWorkspace(id || null);
        const next = new URLSearchParams(params);
        if (id) next.set('system', id);
        else next.delete('system');
        setParams(next, { replace: true });
    };

    const ownContextDiagrams = useMemo(() => {
        if (!model || !system) return [];
        const definitions = model.workspaceMembership?.definitionOf ?? {};
        return (model.diagrams ?? []).filter(diagram => {
            if (diagram.diagramKind !== DiagramKind.Context) return false;
            const ids = [diagram.properties?.subjectElement, ...(diagram.elementIds ?? [])];
            const boundary = ids.find(id => id && (operationalConforms(model, id, 'SystemOfSystems') || operationalConforms(model, id, 'System')));
            if (!boundary) return false;
            const definition = definitions[boundary] ?? boundary;
            return boundary === system.id || definition === system.id;
        });
    }, [model, system]);

    const contextDiagram = ownContextDiagrams[0];
    const diagramHref = contextDiagram && model && system
        ? `${diagramUrl(contextDiagram.diagramType ?? 'context', contextDiagram.id)}?workspace=${encodeURIComponent(savedRef(model, system.id))}`
        : undefined;

    const contextViewpoint = useMemo(() => {
        const fromModel = model?.viewpoints?.find(vp => isContextViewpoint(vp.id));
        if (fromModel) return { id: fromModel.id, label: fromModel.name || 'System Context', viewKind: 'general' };
        const fromGuide = guide?.layers.find(l => l.name === 'layerContext')?.viewpoints[0];
        if (fromGuide) return { id: fromGuide.id, label: fromGuide.label || 'System Context', viewKind: fromGuide.viewKind ?? 'general' };
        return undefined;
    }, [model?.viewpoints, guide?.layers]);

    const handleCreateDiagram = async () => {
        if (!model || !system || !canWrite || creating) return;
        setCreating(true);
        setNotice(null);
        const baseName = `${system.name} — ${contextViewpoint?.label ?? 'System Context'}`;
        let name = baseName;
        for (let suffix = 2; model.diagrams?.some(d => d.name === name); suffix++) name = `${baseName} ${suffix}`;
        let reason: string | undefined;
        try {
            const id = await createDiagram({
                name,
                viewpointId: contextViewpoint?.id ?? 'SystemContext',
                viewKind: contextViewpoint?.viewKind ?? 'general',
                diagramType: 'context',
                elementIds: [system.id],
                elementKinds: CONTEXT_PALETTE,
                properties: { autoPopulate: 'false', subjectElement: system.id },
                activate: false,
                onError: message => { reason = message; },
            });
            if (!id) {
                setNotice(reason ?? 'Could not create the context diagram. Check Problems for compiler diagnostics.');
                return;
            }
            navigate(`${diagramUrl('context', id)}?workspace=${encodeURIComponent(savedRef(model, system.id))}`);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
        } finally {
            setCreating(false);
        }
    };

    if (!model) {
        return <div className="cx-ground"><p style={{ padding: 24 }}>Loading model…</p></div>;
    }

    return (
        <main className="cx-ground" style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
            <header style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap',
                padding: '18px 28px 14px', borderBottom: '1px solid var(--color-border, #e2e8f0)',
                background: 'var(--color-surface, #fff)',
            }}>
                <div style={{ minWidth: 0 }}>
                    <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: 'var(--color-text, #0b1e2d)' }}>System Context</h1>
                    <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--color-text-secondary, #64748b)' }}>
                        External actors, neighboring systems, and care settings around a system.
                    </p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {systemChoices.length > 0 && (
                        <SystemSelect
                            label="System"
                            choices={systemChoices}
                            value={selectedSystemId}
                            onChange={selectSystem}
                            style={{ maxWidth: 320 }}
                        />
                    )}
                    {diagramHref && contextDiagram && (
                        <Link className="op-link" to={diagramHref} style={{ textDecoration: 'none' }}>
                            Open “{contextDiagram.name}”
                        </Link>
                    )}
                    {!contextDiagram && canWrite && system && (
                        <button
                            type="button"
                            className="el-primary"
                            disabled={creating}
                            onClick={() => void handleCreateDiagram()}
                        >
                            {creating ? 'Creating…' : '+ Save context diagram'}
                        </button>
                    )}
                </div>
            </header>
            {notice && <p role="alert" style={{ margin: '8px 28px 0', color: '#B42318', fontSize: 13 }}>{notice}</p>}
            {!system ? (
                <section style={{ padding: 28 }}>
                    <p>No system is defined in this model yet. Add a System or System of Systems to define its context.</p>
                </section>
            ) : (
                <section aria-label="System context">
                    <GuidedContextSetup
                        key={system.id}
                        model={model}
                        system={system}
                        canWrite={canWrite}
                        diagram={contextDiagram}
                        diagramHref={diagramHref}
                        onCreateDiagram={!contextDiagram && canWrite ? () => void handleCreateDiagram() : undefined}
                        onSystem={selectSystem}
                    />
                </section>
            )}
        </main>
    );
}
