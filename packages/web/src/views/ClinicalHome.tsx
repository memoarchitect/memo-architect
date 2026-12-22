import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement, MemoModelDTO } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { FlowExplorer } from '../components/ui/FlowExplorer';
import { useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { clinicalProcedures } from '../lib/clinical-procedures';
import './clinical-home.css';

type Catalog = ReturnType<typeof clinicalProcedures>;

const IGNORED_ATTRS = new Set(['providedId', 'label', 'shortDescription', 'sourceReference', 'useCaseKind', 'scenarioKind']);

function humanizeKey(key: string): string {
    const known: Record<string, string> = {
        goalStatement: 'Goal',
        successOutcome: 'Endpoint',
        failureOutcome: 'Challenges / failure outcome',
        preCondition: 'Pre-condition',
        postCondition: 'Post-condition',
        trigger: 'Trigger',
        clinicalObjective: 'Clinical objective',
        anesthesiaRequirement: 'Anesthesia',
        procedureCode: 'Procedure code',
        pathSummary: 'Path summary',
    };
    return known[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());
}

/** Ontology-driven attribute rows for any clinical element (use case, workflow, scenario). */
function elementProfileFields(el: MemoElement): { label: string; value: string }[] {
    const rows: { label: string; value: string }[] = [];
    for (const [key, raw] of Object.entries(el.attributes ?? {})) {
        if (IGNORED_ATTRS.has(key) || raw === undefined || raw === null || raw === '') continue;
        const value = typeof raw === 'string' ? raw : String(raw);
        if (!value.trim()) continue;
        rows.push({ label: humanizeKey(key), value: value.trim() });
    }
    if (el.doc && el.doc.trim()) {
        rows.push({ label: 'Description', value: el.doc.trim() });
    }
    return rows;
}

/** Standalone top-level route `/clinical` — calm 4-level hierarchical explorer:
 *  1. Procedures list (`/clinical`)
 *  2. Procedure profile (`/clinical?group=...`)
 *  3. Workflow profile + Scenarios (`/clinical?group=...&workflow=...`)
 *  4. Scenario flow via reusable FlowExplorer (`/clinical?group=...&workflow=...&scenario=...`)
 */
export function ClinicalExplorerPage() {
    const model = useModelStore(s => s.model);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setActiveView = useModelStore(s => s.setActiveView);
    const navigate = useNavigate();
    const { modeling } = useToolMenu();
    const assets = useProjectAssets();

    const catalog = useMemo(() => (model ? clinicalProcedures(model) : null), [model]);
    const pictures = useMemo(() => new Map(assets.filter(a => a.folder === 'clinical')
        .map(a => [a.name.replace(/\.[^.]+$/, ''), a.url])), [assets]);

    const rootSystem = useMemo(() => {
        if (!model) return null;
        const roots = exploreRoots(model);
        return roots.find(r => r.bucket === 'sos') ?? roots[0] ?? null;
    }, [model]);

    function goHome() {
        setActiveMode('dashboard');
        setActiveView({ type: 'dashboard' });
        navigate('/');
    }

    function goSystems() {
        setActiveMode('diagram');
        if (rootSystem) {
            setActiveView({ type: 'explore', nodeId: rootSystem.targetId });
            navigate(`/explore?node=${encodeURIComponent(rootSystem.targetId)}`);
        } else {
            setActiveView({ type: 'explore' });
            navigate('/explore');
        }
    }

    const editClinical = modeling.find(tool => tool.id === 'clinical')?.onLaunch;

    return (
        <>
            <WorkbenchToolbar />
            <main className="el-page" data-testid="clinical-explorer-page">
                <div className="el-content">
                    <nav className="ch-topnav" aria-label="Clinical explorer navigation">
                        <button type="button" className="ch-back" onClick={goHome}>← Home</button>
                        <div className="ch-topnav-actions">
                            {rootSystem && (
                                <button type="button" className="ch-ghost" onClick={goSystems}>
                                    Explore system →
                                </button>
                            )}
                            {editClinical && (
                                <button type="button" className="ch-edit" onClick={editClinical}>
                                    Model clinical use cases →
                                </button>
                            )}
                        </div>
                    </nav>
                    {catalog && (catalog.goals.length > 0 || catalog.allWorkflows.length > 0) ? (
                        <ClinicalHome model={model} catalog={catalog} pictures={pictures} />
                    ) : (
                        <section className="ch-empty">
                            <h1>Clinical</h1>
                            <p>This model does not define any clinical use cases or clinical workflows yet.</p>
                            {editClinical && (
                                <button type="button" className="ch-edit" onClick={editClinical}>
                                    Start modeling clinical use cases →
                                </button>
                            )}
                        </section>
                    )}
                </div>
            </main>
        </>
    );
}

export function ClinicalHome({ model, catalog, pictures }: {
    model?: MemoModelDTO | null;
    catalog: Catalog;
    pictures: Map<string, string>;
}) {
    const [params, setParams] = useSearchParams();
    const select = useModelStore(s => s.selectElement);

    const roots = catalog.families.length ? catalog.families : catalog.roots;
    const root = roots.find(r => r.id === params.get('family')) ?? roots[0];
    const groups = root && catalog.children(root.id).length ? catalog.children(root.id) : roots;

    const groupParam = params.get('group');
    const goalParam = params.get('goal');
    const workflowParam = params.get('workflow');
    const scenarioParam = params.get('scenario');

    const selectedGroup = groupParam ? groups.find(g => g.id === groupParam) : undefined;
    const leaves = selectedGroup ? catalog.children(selectedGroup.id) : [];
    const activeGoal = (goalParam && leaves.find(g => g.id === goalParam)) ?? leaves[0] ?? selectedGroup;

    const groupWorkflows = useMemo(() => {
        const list: MemoElement[] = [];
        if (selectedGroup) list.push(...catalog.links(selectedGroup.id));
        for (const leaf of leaves) list.push(...catalog.links(leaf.id));
        if (root) list.push(...catalog.links(root.id));
        const deduped = [...new Map(list.map(w => [w.id, w])).values()];
        return deduped.length > 0 ? deduped : catalog.workflows;
    }, [catalog, selectedGroup, leaves, root]);

    const selectedWorkflow = workflowParam ? catalog.workflows.find(w => w.id === workflowParam) : undefined;
    const scenarios = selectedWorkflow ? catalog.scenarios(selectedWorkflow.id) : [];
    const selectedScenario = scenarioParam ? scenarios.find(s => s.id === scenarioParam) : undefined;

    const crossCutting = useMemo(() => {
        const scoped = [
            ...(activeGoal ? catalog.crossCuttingFor(activeGoal.id) : []),
            ...(selectedGroup ? catalog.crossCuttingFor(selectedGroup.id) : []),
            ...(root ? catalog.crossCuttingFor(root.id) : []),
        ];
        if (scoped.length > 0) return [...new Map(scoped.map(w => [w.id, w])).values()];
        return catalog.crossCutting;
    }, [catalog, activeGoal, selectedGroup, root]);

    const picture = (el: MemoElement) => pictures.get(el.attributes.providedId ?? '') ?? pictures.get(el.shortId ?? '');

    const nav = (updates: Record<string, string | null>) => {
        const next = new URLSearchParams(params);
        for (const [k, v] of Object.entries(updates)) {
            if (v === null) next.delete(k);
            else next.set(k, v);
        }
        setParams(next, { replace: false });
    };

    const open = (item: MemoElement) => (
        <button type="button" key={item.id} className="ch-link" onClick={() => select(item.id)}>
            {item.name} ↗
        </button>
    );

    // ─── LEVEL 4: Scenario Flow (reusable FlowExplorer: Diagram | Tiles | Table | Tree) ───
    if (selectedWorkflow && selectedScenario) {
        const path = catalog.path(selectedScenario.id);
        const diagrams = catalog.workflowDiagrams(selectedWorkflow.id, selectedScenario.id);
        const steps = path.steps.map(s => ({
            element: s.step,
            actors: s.actors,
            children: s.children,
            image: picture(s.step),
        }));
        return (
            <section className="ch-home" aria-label={selectedScenario.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    {selectedGroup && (
                        <>
                            <span aria-hidden="true">/</span>
                            <button type="button" className="ch-crumb-link" onClick={() => nav({ workflow: null, scenario: null })}>{selectedGroup.name}</button>
                        </>
                    )}
                    <span aria-hidden="true">/</span>
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ scenario: null })}>{selectedWorkflow.name}</button>
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedScenario.name}</span>
                </nav>

                <header className="ch-heading">
                    <div>
                        <span className="ch-eyebrow">Operative scenario</span>
                        <h1>{selectedScenario.name}</h1>
                    </div>
                    <div className="ch-links">{open(selectedScenario)}</div>
                </header>

                <FlowExplorer
                    model={model ?? null}
                    title={selectedScenario.name}
                    summary={selectedScenario.attributes.pathSummary || selectedScenario.doc}
                    steps={steps}
                    ordered={path.ordered}
                    branching={path.branching}
                    diagrams={diagrams}
                    crossCutting={crossCutting}
                    traceabilityNote="MEMO traceability: clinical activity → performer → supporting system function → system element"
                    onSelectElement={select}
                />

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 3: Workflow Profile + Scenarios ───────────────────────────────
    if (selectedWorkflow) {
        const wfFields = elementProfileFields(selectedWorkflow);
        const shared = catalog.uses(selectedWorkflow.id);
        const optionGroups = catalog.optionGroups(selectedWorkflow.id);
        const conflicts = catalog.conflicts(selectedWorkflow.id);
        return (
            <section className="ch-home" aria-label={selectedWorkflow.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    {selectedGroup && (
                        <>
                            <span aria-hidden="true">/</span>
                            <button type="button" className="ch-crumb-link" onClick={() => nav({ workflow: null, scenario: null })}>{selectedGroup.name}</button>
                        </>
                    )}
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedWorkflow.name}</span>
                </nav>

                <header className="ch-heading">
                    <div>
                        <span className="ch-eyebrow">Clinical workflow</span>
                        <h1>{selectedWorkflow.name}</h1>
                    </div>
                    <div className="ch-links">{open(selectedWorkflow)}</div>
                </header>

                {wfFields.length > 0 && (
                    <div className="ch-profile-grid">
                        {wfFields.map(f => (
                            <div key={f.label} className="ch-profile-card">
                                <h3>{f.label}</h3>
                                <p>{f.value}</p>
                            </div>
                        ))}
                    </div>
                )}

                {shared.length > 0 && (
                    <div className="ch-links">
                        <strong>{shared.length > 1 ? 'Shared across' : 'Realizes'}</strong>
                        {shared.map(open)}
                    </div>
                )}

                <section className="ch-band" aria-label="Scenarios">
                    <h2>Scenarios</h2>
                    <div className="ch-wf-cards">
                        {scenarios.map(sc => {
                            const scPath = catalog.path(sc.id);
                            const scDiagrams = catalog.workflowDiagrams(selectedWorkflow.id, sc.id);
                            return (
                                <button
                                    type="button"
                                    key={sc.id}
                                    className="ch-wf-card"
                                    onClick={() => nav({ scenario: sc.id })}
                                >
                                    <strong>{sc.name}</strong>
                                    {sc.attributes.pathSummary && <span className="ch-wf-desc">{sc.attributes.pathSummary}</span>}
                                    <span className="ch-wf-meta">
                                        {scPath.steps.length} {scPath.steps.length === 1 ? 'step' : 'steps'}
                                        {scDiagrams.length > 0 && ` · ${scDiagrams.length} ${scDiagrams.length === 1 ? 'diagram' : 'diagrams'}`}
                                    </span>
                                    <span className="ch-wf-cta">Open flow →</span>
                                </button>
                            );
                        })}
                    </div>
                </section>

                {optionGroups.length > 0 && (
                    <section className="ch-band" aria-label="Procedure composition">
                        <h2>Procedure options</h2>
                        <div className="ch-comp-grid">
                            {optionGroups.map(og => (
                                <div key={og.kind} className="ch-comp-col">
                                    <h3>{og.label}</h3>
                                    <div className="ch-comp-items">
                                        {og.items.map(({ element, selected }) => (
                                            <button
                                                type="button"
                                                key={element.id}
                                                className={`ch-comp-chip${selected ? ' ch-comp-chip--selected' : ''}`}
                                                onClick={() => select(element.id)}
                                            >
                                                <span>{element.name}</span>
                                                {element.attributes.applicability && <small>{element.attributes.applicability}</small>}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                        {conflicts.map(([a, b]) => (
                            <p role="alert" className="ch-conflict" key={a.id + b.id}>
                                Incompatible options selected: {a.name} and {b.name}
                            </p>
                        ))}
                    </section>
                )}

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 2: Procedure Profile (ontology-driven attributes + Workflows) ─
    if (selectedGroup) {
        const profileElement = activeGoal ?? selectedGroup;
        const fields = elementProfileFields(profileElement);
        const detailImage = picture(selectedGroup);
        return (
            <section className="ch-home" aria-label={selectedGroup.name}>
                <nav className="ch-crumb" aria-label="Clinical hierarchy">
                    <button type="button" className="ch-crumb-link" onClick={() => nav({ group: null, goal: null, workflow: null, scenario: null })}>Clinical</button>
                    <span aria-hidden="true">/</span>
                    <span className="ch-crumb-current">{selectedGroup.name}</span>
                </nav>

                <header className="ch-detail-hero">
                    {detailImage && <img className="ch-detail-thumb" src={detailImage} alt="" />}
                    <div className="ch-detail-copy">
                        <span className="ch-eyebrow">Procedure profile</span>
                        <h1>{selectedGroup.name}</h1>
                        <div className="ch-links">{open(selectedGroup)}</div>
                    </div>
                </header>

                {leaves.length > 0 && (
                    <section className="ch-band" aria-label="Indications">
                        <h3>Indications</h3>
                        <div className="ch-indication-pills">
                            {leaves.map(g => (
                                <button
                                    type="button"
                                    key={g.id}
                                    className="ch-indication-pill"
                                    aria-pressed={activeGoal?.id === g.id}
                                    onClick={() => nav({ goal: g.id })}
                                >
                                    {g.name}
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                {fields.length > 0 && (
                    <section className="ch-band" aria-label="Procedure attributes">
                        <div className="ch-profile-grid">
                            {fields.map(f => (
                                <div key={f.label} className="ch-profile-card">
                                    <h3>{f.label}</h3>
                                    <p>{f.value}</p>
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {groupWorkflows.length > 0 && (
                    <section className="ch-band" aria-label="Workflows">
                        <h2>Workflows</h2>
                        <div className="ch-wf-cards">
                            {groupWorkflows.map(wf => {
                                const wfScenarios = catalog.scenarios(wf.id);
                                const wfDiagrams = catalog.workflowDiagrams(wf.id);
                                const wfUses = catalog.uses(wf.id);
                                return (
                                    <button
                                        type="button"
                                        key={wf.id}
                                        className="ch-wf-card"
                                        onClick={() => nav({ workflow: wf.id, scenario: null })}
                                    >
                                        <strong>{wf.name}</strong>
                                        {wf.doc && <span className="ch-wf-desc">{wf.doc}</span>}
                                        <span className="ch-wf-meta">
                                            {wfUses.length > 1 ? `Shared across ${wfUses.length} procedures` : 'Clinical workflow'}
                                            {wfScenarios.length > 0 && ` · ${wfScenarios.length} ${wfScenarios.length === 1 ? 'scenario' : 'scenarios'}`}
                                            {wfDiagrams.length > 0 && ` · ${wfDiagrams.length} ${wfDiagrams.length === 1 ? 'diagram' : 'diagrams'}`}
                                        </span>
                                        <span className="ch-wf-cta">Open workflow →</span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}

                {crossCutting.length > 0 && (
                    <div className="ch-crosscutting" aria-label="Cross-cutting workflows">
                        <span className="ch-crosscutting-label">Cross-cutting workflows</span>
                        <div className="ch-crosscutting-items">
                            {crossCutting.map(cw => (
                                <button type="button" key={cw.id} className="ch-crosscutting-chip" onClick={() => select(cw.id)}>
                                    <strong>{cw.name}</strong>
                                    {cw.doc && <small>{cw.doc}</small>}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
            </section>
        );
    }

    // ─── LEVEL 1: Procedures List (clean, just like Slide 1 of the PDF) ──────
    return (
        <section className="ch-home" aria-label="Clinical procedures">
            <header className="ch-heading">
                <div>
                    <span className="ch-eyebrow">Clinical procedures</span>
                    <h1>{root && groups !== roots ? root.name : 'Clinical procedures'}</h1>
                    {root?.attributes.goalStatement && <p className="ch-lead">{root.attributes.goalStatement}</p>}
                </div>
            </header>

            {catalog.families.length > 1 && (
                <label className="ch-family-picker">
                    Procedure family
                    <select value={root.id} onChange={e => nav({ family: e.target.value, group: null, goal: null, workflow: null, scenario: null })}>
                        {roots.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                </label>
            )}

            <div className="ch-groups">
                {groups.map(g => {
                    const gLeaves = catalog.children(g.id);
                    const sample = gLeaves[0] ?? g;
                    return (
                        <button
                            type="button"
                            key={g.id}
                            className="ch-group-card"
                            onClick={() => nav({ group: g.id, goal: null, workflow: null, scenario: null })}
                        >
                            <div className="ch-group-head">
                                <strong>{g.name}</strong>
                                {gLeaves.length > 0 && <span className="ch-count">{gLeaves.length}</span>}
                            </div>
                            {picture(g) && <img src={picture(g)} alt="" />}
                            <div className="ch-group-meta">
                                {sample.attributes.goalStatement && (
                                    <div className="ch-pill"><b>Goal</b> {sample.attributes.goalStatement}</div>
                                )}
                                {sample.attributes.successOutcome && (
                                    <div className="ch-pill ch-pill--soft"><b>Endpoint</b> {sample.attributes.successOutcome}</div>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>

            <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
        </section>
    );
}
