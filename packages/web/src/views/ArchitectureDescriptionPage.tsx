// ─── Architecture Description Page (P4.2, P4.3, P4.4) ────────────────────────
//
// ISO/IEC/IEEE 42010 architecture description workbench (no clause numbers):
// - P4.2: Stakeholder → concerns → framing viewpoint → views table with coverage
//   and "+ View for this concern".
// - P4.3: New view wizard in standard order (stakeholder & concern → proposed
//   viewpoint → entity of interest → components → rationale & name) with live
//   SysML preview before saving through the single `createDiagram` writer.
// - P4.4: Correspondences between views, plus new-in-model elements not yet in
//   each view with explicit "Add" and "Leave out" controls.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useModelStore } from '../store/model-store';
import { diagramUrl } from '../router';
import {
    buildViewPreviewSysml,
    componentsAllowedByViewpoint,
    humanize42010Name,
    newElementsNotInView,
    proposeViewpointsFor,
    stakeholderConcernRows,
    viewCorrespondences,
} from '../lib/architecture-description';
import type { DiagramDTO } from '@engine/browser';

function toSysmlIdent(raw: string): string {
    const cleaned = raw.trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
    if (!cleaned) return 'view_1';
    return /^[0-9]/.test(cleaned) ? `v_${cleaned}` : cleaned;
}

const linkOf = (view: DiagramDTO) => diagramUrl(view.diagramType, view.shortId ?? view.id);

export function ArchitectureDescriptionPage() {
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createDiagram = useModelStore(s => s.createDiagram);
    const addElementToDiagram = useModelStore(s => s.addElementToDiagram);
    const canWrite = connected && !pinned;

    // P4.3 wizard state
    const [wizardOpen, setWizardOpen] = useState(false);
    const [stakeholderId, setStakeholderId] = useState('');
    const [concernId, setConcernId] = useState('');
    const [viewpointId, setViewpointId] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const [selectedComponents, setSelectedComponents] = useState<string[]>([]);
    const [viewName, setViewName] = useState('');
    const [rationale, setRationale] = useState('');
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    // P4.4 left-out elements per view (session-only, never auto-added)
    const [leftOut, setLeftOut] = useState<Record<string, Set<string>>>({});

    const rows = useMemo(() => (model ? stakeholderConcernRows(model, workspace) : []), [model, workspace]);
    const correspondences = useMemo(() => (model ? viewCorrespondences(model, workspace) : []), [model, workspace]);

    const stakeholders = useMemo(() => [...new Set(rows.map(r => r.stakeholderId))], [rows]);
    const concernsForStakeholder = useMemo(
        () => [...new Set(rows.filter(r => !stakeholderId || r.stakeholderId === stakeholderId).map(r => r.concernId))],
        [rows, stakeholderId],
    );
    const proposedViewpoints = useMemo(
        () => (model ? proposeViewpointsFor(model, stakeholderId, concernId) : []),
        [model, stakeholderId, concernId],
    );
    const activeViewpoint = proposedViewpoints.find(v => v.id === viewpointId) ?? proposedViewpoints[0];
    const allowedComponents = useMemo(
        () => (model ? componentsAllowedByViewpoint(model, activeViewpoint, workspace) : []),
        [model, activeViewpoint, workspace],
    );

    const subjectChoices = useMemo(() => {
        if (!model) return [];
        return (model.workspaceMembership?.workspaces ?? [])
            .filter(w => w.scope !== 'virtual')
            .map(w => ({ id: w.root, label: w.name }));
    }, [model]);

    if (!model) {
        return <div className="p-6 text-sm text-gray-500">Loading model…</div>;
    }

    const coveredCount = rows.filter(r => r.covered).length;
    const effectiveSubject = subjectId || workspace || subjectChoices[0]?.id || '';
    const shortName = toSysmlIdent(viewName.trim() || `${activeViewpoint?.name ?? 'view'}_1`);
    const exposedIds = selectedComponents.length > 0 ? selectedComponents : (effectiveSubject ? [effectiveSubject] : []);
    const previewSysml = activeViewpoint ? buildViewPreviewSysml({
        name: viewName.trim() || `${activeViewpoint.label} view`,
        shortName,
        viewpointName: activeViewpoint.name ?? activeViewpoint.id,
        subjectId: effectiveSubject || undefined,
        exposedIds,
        rationale,
    }) : '';

    const openWizardFor = (st: string, co: string) => {
        setStakeholderId(st);
        setConcernId(co);
        const proposed = proposeViewpointsFor(model, st, co);
        setViewpointId(proposed[0]?.id ?? '');
        setSubjectId(workspace ?? subjectChoices[0]?.id ?? '');
        setSelectedComponents([]);
        setViewName(proposed[0] ? `${proposed[0].label}` : '');
        setRationale('');
        setNotice(null);
        setWizardOpen(true);
    };

    const handleSaveView = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canWrite || !activeViewpoint || !viewName.trim() || busy) return;
        setBusy(true);
        setNotice(null);
        try {
            createDiagram({
                name: viewName.trim(),
                diagramType: (activeViewpoint.supportedDiagramTypes?.[0] as DiagramDTO['diagramType']) ?? 'bdd',
                viewpointId: activeViewpoint.id,
                elementIds: exposedIds,
                properties: {
                    ...(effectiveSubject ? { subjectElement: effectiveSubject } : {}),
                    ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
                },
            });
            setNotice(`Created view "${viewName.trim()}".`);
            setWizardOpen(false);
        } catch (err) {
            setNotice(err instanceof Error ? err.message : String(err));
        } finally {
            setBusy(false);
        }
    };

    const handleAddToView = (view: DiagramDTO, elementId: string) => {
        if (!canWrite || busy) return;
        addElementToDiagram(view.id, elementId);
        setNotice(`Added element to "${view.name}".`);
    };

    const handleLeaveOut = (viewId: string, elementId: string) => {
        setLeftOut(prev => {
            const next = new Set(prev[viewId] ?? []);
            next.add(elementId);
            return { ...prev, [viewId]: next };
        });
    };

    const scopedViews = (model.diagrams ?? []).filter(d => !workspace || rows.some(r => r.views.some(v => v.id === d.id)));

    return (
        <div className="max-w-6xl mx-auto p-6 space-y-8">
            <header className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                    <h1 className="text-xl font-bold text-gray-900">Architecture Description</h1>
                    <p className="text-sm text-gray-600 mt-1">
                        Stakeholders, their concerns, the viewpoints that frame them, the views that address them, and correspondences across views.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
                        {coveredCount} / {rows.length} concerns addressed
                    </span>
                    {canWrite && (
                        <button
                            type="button"
                            onClick={() => openWizardFor(stakeholders[0] ?? '', concernsForStakeholder[0] ?? '')}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-700 text-white hover:bg-emerald-800"
                        >
                            + New view
                        </button>
                    )}
                </div>
            </header>

            {notice && (
                <div role="status" className="px-3 py-2 rounded-lg text-xs bg-emerald-50 text-emerald-900 border border-emerald-200">
                    {notice}
                </div>
            )}

            {/* P4.2: Stakeholder -> Concerns -> Framing Viewpoint -> Views */}
            <section aria-label="Stakeholders, concerns, and views" className="space-y-3">
                <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">Stakeholders, concerns, and views</h2>
                {rows.length === 0 ? (
                    <p className="text-sm text-gray-500">No viewpoints with declared stakeholders and framed concerns were found in this model.</p>
                ) : (
                    <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                                <tr>
                                    <th className="py-2.5 px-3 font-semibold">Stakeholder</th>
                                    <th className="py-2.5 px-3 font-semibold">Concern</th>
                                    <th className="py-2.5 px-3 font-semibold">Framing viewpoint</th>
                                    <th className="py-2.5 px-3 font-semibold">Views</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {rows.map(row => (
                                    <tr key={`${row.stakeholderId}-${row.concernId}`} className="hover:bg-gray-50/70">
                                        <td className="py-2.5 px-3 font-medium text-gray-900">{row.stakeholderLabel}</td>
                                        <td className="py-2.5 px-3 text-gray-700">{row.concernLabel}</td>
                                        <td className="py-2.5 px-3 text-gray-700">
                                            {row.viewpoints.map(vp => vp.label).join(', ')}
                                        </td>
                                        <td className="py-2.5 px-3">
                                            {row.covered ? (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {row.views.map(view => (
                                                        <Link
                                                            key={view.id}
                                                            to={linkOf(view)}
                                                            className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium"
                                                        >
                                                            {view.name}
                                                        </Link>
                                                    ))}
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <span className="text-amber-700 font-medium">No view yet</span>
                                                    {canWrite && (
                                                        <button
                                                            type="button"
                                                            onClick={() => openWizardFor(row.stakeholderId, row.concernId)}
                                                            className="px-2 py-0.5 rounded border border-gray-300 text-gray-700 hover:bg-gray-100"
                                                        >
                                                            + View for this concern
                                                        </button>
                                                    )}
                                                </div>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* P4.3: New view in standard order */}
            {wizardOpen && (
                <section aria-label="New view wizard" className="bg-white border border-emerald-200 rounded-xl p-5 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold text-gray-900">New view (stakeholder → concern → viewpoint → entity → components → rationale)</h2>
                        <button type="button" onClick={() => setWizardOpen(false)} className="text-xs text-gray-500 hover:text-gray-800">Close</button>
                    </div>
                    <form onSubmit={handleSaveView} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">1. Stakeholder</span>
                            <select value={stakeholderId} onChange={e => setStakeholderId(e.target.value)} className="w-full border rounded px-2 py-1.5">
                                {stakeholders.map(s => <option key={s} value={s}>{humanize42010Name(s)}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">1b. Concern</span>
                            <select value={concernId} onChange={e => setConcernId(e.target.value)} className="w-full border rounded px-2 py-1.5">
                                {concernsForStakeholder.map(c => <option key={c} value={c}>{humanize42010Name(c)}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">2. Framing viewpoint (proposed from ontology)</span>
                            <select value={activeViewpoint?.id ?? ''} onChange={e => setViewpointId(e.target.value)} className="w-full border rounded px-2 py-1.5">
                                {proposedViewpoints.map(vp => <option key={vp.id} value={vp.id}>{vp.label}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">3. Entity of interest</span>
                            <select value={effectiveSubject} onChange={e => setSubjectId(e.target.value)} className="w-full border rounded px-2 py-1.5">
                                <option value="">Whole model</option>
                                {subjectChoices.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                            </select>
                        </label>
                        <div className="md:col-span-2 space-y-1">
                            <span className="font-semibold text-gray-700">4. View components ({allowedComponents.length} allowed by viewpoint)</span>
                            <div className="max-h-32 overflow-y-auto border rounded p-2 flex flex-wrap gap-1.5 bg-gray-50">
                                {allowedComponents.slice(0, 60).map(el => {
                                    const checked = selectedComponents.includes(el.id);
                                    return (
                                        <label key={el.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-gray-200 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() => setSelectedComponents(prev => checked ? prev.filter(id => id !== el.id) : [...prev, el.id])}
                                            />
                                            <span>{el.name}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">5a. View name</span>
                            <input required value={viewName} onChange={e => setViewName(e.target.value)} className="w-full border rounded px-2 py-1.5" placeholder="e.g. Pump Safety View" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-gray-700">5b. Rationale</span>
                            <input value={rationale} onChange={e => setRationale(e.target.value)} className="w-full border rounded px-2 py-1.5" placeholder="Why this view addresses the concern…" />
                        </label>
                        {previewSysml && (
                            <div className="md:col-span-2 space-y-1">
                                <span className="font-semibold text-gray-700">What will be written (SysML)</span>
                                <pre className="p-3 rounded bg-gray-900 text-gray-100 text-[11px] overflow-x-auto">{previewSysml}</pre>
                            </div>
                        )}
                        <div className="md:col-span-2 flex justify-end gap-2">
                            <button type="button" onClick={() => setWizardOpen(false)} className="px-3 py-1.5 rounded border text-gray-700">Cancel</button>
                            <button type="submit" disabled={!canWrite || busy || !activeViewpoint || !viewName.trim()} className="px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold disabled:opacity-50">
                                {busy ? 'Saving…' : 'Create view'}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {/* P4.4: Correspondences between views */}
            <section aria-label="Correspondences between views" className="space-y-3">
                <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">Correspondences between views</h2>
                {correspondences.length === 0 ? (
                    <p className="text-sm text-gray-500">No cross-view correspondences found between the views in scope.</p>
                ) : (
                    <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                                <tr>
                                    <th className="py-2 px-3 font-semibold">View pair</th>
                                    <th className="py-2 px-3 font-semibold">Relation / rule</th>
                                    <th className="py-2 px-3 font-semibold">Links</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                                {correspondences.map(corr => (
                                    <tr key={`${corr.viewA.id}-${corr.viewB.id}-${corr.relationType}`}>
                                        <td className="py-2 px-3 font-medium">
                                            <Link to={linkOf(corr.viewA)} className="text-blue-700 hover:underline">{corr.viewA.name}</Link>
                                            {' ↔ '}
                                            <Link to={linkOf(corr.viewB)} className="text-blue-700 hover:underline">{corr.viewB.name}</Link>
                                        </td>
                                        <td className="py-2 px-3 font-mono text-gray-700">{corr.relationType}</td>
                                        <td className="py-2 px-3 text-gray-600">
                                            {corr.linkCount} ({corr.samplePairs.map(p => `${p.sourceName} → ${p.targetName}`).join('; ')})
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            {/* P4.4: New in the model, not in this view */}
            {scopedViews.length > 0 && (
                <section aria-label="New elements not yet in views" className="space-y-3">
                    <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">New in the model, not in each view</h2>
                    <div className="space-y-3">
                        {scopedViews.map(view => {
                            const dismissed = leftOut[view.id];
                            const missing = newElementsNotInView(model, view, workspace).filter(el => !dismissed?.has(el.id));
                            if (missing.length === 0) return null;
                            return (
                                <div key={view.id} className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                        <Link to={linkOf(view)} className="text-xs font-semibold text-blue-700 hover:underline">{view.name}</Link>
                                        <span className="text-[11px] text-gray-500">{missing.length} not shown</span>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        {missing.slice(0, 20).map(el => (
                                            <span key={el.id} className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-gray-50 border border-gray-200 text-xs">
                                                <span className="text-gray-800">{el.name}</span>
                                                {canWrite && (
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => void handleAddToView(view, el.id)}
                                                        className="text-emerald-700 font-semibold hover:underline"
                                                    >
                                                        Add
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleLeaveOut(view.id, el.id)}
                                                    className="text-gray-500 hover:text-gray-800"
                                                >
                                                    Leave out
                                                </button>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </section>
            )}
        </div>
    );
}
