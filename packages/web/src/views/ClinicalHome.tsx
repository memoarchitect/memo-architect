import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { WorkbenchToolbar } from '../components/WorkbenchToolbar';
import { useToolMenu } from '../components/ToolsAppLauncher';
import { useProjectAssets } from '../lib/explore-images';
import { exploreRoots } from '../lib/hierarchy-explore';
import { clinicalProcedures } from '../lib/clinical-procedures';
import './clinical-home.css';

type Catalog = ReturnType<typeof clinicalProcedures>;

/** Standalone top-level route `/clinical` — peer to `/explore` (Systems). */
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
                                    Explore systems →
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
                        <ClinicalHome catalog={catalog} pictures={pictures} />
                    ) : (
                        <section className="ch-empty">
                            <h1>Clinical procedures</h1>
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

export function ClinicalHome({ catalog, pictures, edit }: {
    catalog: Catalog; pictures: Map<string, string>; edit?: () => void;
}) {
    const [params, setParams] = useSearchParams();
    const roots = catalog.families.length ? catalog.families : catalog.roots;
    const root = roots.find(r => r.id === params.get('family')) ?? roots[0];
    const groups = root && catalog.children(root.id).length ? catalog.children(root.id) : roots;
    const group = groups.find(g => g.id === params.get('group')) ?? groups[0];
    const leaves = group ? catalog.children(group.id) : [];
    const goal = leaves.find(g => g.id === params.get('goal')) ?? leaves[0] ?? group;
    const linked = goal ? catalog.links(goal.id) : [];
    const common = group ? catalog.links(group.id) : [];
    const rootLinks = root ? catalog.links(root.id) : [];
    const preferred = common[0] ?? linked[0] ?? rootLinks[0] ?? catalog.workflows[0];
    const workflow = catalog.workflows.find(w => w.id === params.get('workflow')) ?? preferred;
    const scenarios = workflow ? catalog.scenarios(workflow.id) : [];
    const scenario = scenarios.find(s => s.id === params.get('scenario')) ?? scenarios[0];
    const path = useMemo(() => scenario && catalog.path(scenario.id), [catalog, scenario]);
    const [viewMode, setViewMode] = useState<'flow' | 'performers'>('flow');
    const actors = useMemo(() => {
        const seen = new Map<string, MemoElement>();
        for (const s of path?.steps ?? []) {
            for (const a of s.actors) seen.set(a.id, a);
        }
        return [...seen.values()];
    }, [path]);

    const crossCutting = useMemo(() => {
        const scoped = [
            ...(goal ? catalog.crossCuttingFor(goal.id) : []),
            ...(group ? catalog.crossCuttingFor(group.id) : []),
            ...(root ? catalog.crossCuttingFor(root.id) : []),
        ];
        if (scoped.length > 0) return [...new Map(scoped.map(w => [w.id, w])).values()];
        return catalog.crossCutting;
    }, [catalog, goal, group, root]);

    const optionGroups = useMemo(() => catalog.optionGroups(workflow?.id), [catalog, workflow]);
    const reusableFns = useMemo(() => (workflow ? catalog.reusableFunctions(workflow.id) : []), [catalog, workflow]);

    const picture = (el: MemoElement) => pictures.get(el.attributes.providedId ?? '') ?? pictures.get(el.shortId ?? '');
    const select = useModelStore(s => s.selectElement);
    const change = (key: string, value: string) => {
        const next = new URLSearchParams(params);
        const levels = ['family', 'group', 'goal', 'workflow', 'scenario'];
        for (const name of levels.slice(levels.indexOf(key) + 1)) next.delete(name);
        next.set(key, value);
        setParams(next, { replace: true });
    };
    const open = (item: MemoElement) => (
        <button type="button" key={item.id} className="ch-link" onClick={() => select(item.id)}>
            {item.name} ↗
        </button>
    );
    const links = (label: string, items: MemoElement[]) => items.length > 0 && (
        <div className="ch-links"><strong>{label}</strong>{items.map(open)}</div>
    );
    const shared = workflow ? catalog.uses(workflow.id) : [];
    const realizedSteps = path?.steps.filter(s => s.operations.length > 0 || s.functions.length > 0 || s.components.length > 0) ?? [];

    return (
        <section className="ch-home" aria-label="Clinical procedures">
            <header className="ch-heading">
                <div>
                    <span className="ch-eyebrow">System-independent clinical layer</span>
                    <h1>{root && groups !== roots ? root.name : 'Clinical procedures'}</h1>
                    {root?.attributes.goalStatement && <p className="ch-lead">{root.attributes.goalStatement}</p>}
                </div>
                {edit && <button type="button" className="ch-edit" onClick={edit}>Model clinical use cases →</button>}
            </header>

            {catalog.families.length > 1 && (
                <label className="ch-family-picker">
                    Procedure family
                    <select value={root.id} onChange={e => change('family', e.target.value)}>
                        {roots.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                </label>
            )}

            {/* Band 1: Procedure family cards */}
            {groups.length > 0 && (
                <section className="ch-band" aria-label="Procedure family">
                    <div className="ch-groups">
                        {groups.map(g => {
                            const gLeaves = catalog.children(g.id);
                            const sample = gLeaves[0] ?? g;
                            return (
                                <button
                                    type="button"
                                    key={g.id}
                                    className="ch-group-card"
                                    aria-pressed={group === g}
                                    onClick={() => change('group', g.id)}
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
                    {shared.length > 1 && (
                        <div className="ch-shared-banner">
                            Shared clinical workflow and cross-cutting functions reused across {shared.length} procedures
                        </div>
                    )}
                </section>
            )}

            {/* Selected group indications & clinical goal detail */}
            {goal && (
                <section className="ch-summary" aria-label="Clinical indication detail">
                    <div>
                        <h3>{leaves.length ? 'Indications' : 'Clinical goal'}</h3>
                        <div className="ch-indication-list">
                            {leaves.map(g => (
                                <button
                                    type="button"
                                    key={g.id}
                                    aria-pressed={goal === g}
                                    onClick={() => change('goal', g.id)}
                                >
                                    {g.name}
                                </button>
                            ))}
                        </div>
                        {!leaves.length && open(goal)}
                    </div>
                    <div aria-live="polite">
                        <h3>Clinical goal</h3>
                        <p>{goal.attributes.goalStatement || goal.name}</p>
                        {goal.attributes.successOutcome && (
                            <>
                                <h3>Clinical endpoint</h3>
                                <p>{goal.attributes.successOutcome}</p>
                            </>
                        )}
                        <div className="ch-inline-actions">
                            {leaves.length > 0 && open(goal)}
                            {linked.filter(w => !common.includes(w)).map(w => (
                                <button type="button" className="ch-link" key={w.id} onClick={() => change('workflow', w.id)}>
                                    {w.name} ↓
                                </button>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* Band 2: Reusable clinical workflow & cross-cutting workflows */}
            {workflow && (
                <section className="ch-band" aria-label="Reusable clinical workflow">
                    <header className="ch-heading ch-heading--sub">
                        <div>
                            <span className="ch-eyebrow">Reusable clinical workflow</span>
                            <h2>{workflow.name}</h2>
                        </div>
                        {catalog.workflows.length > 1 && (
                            <select aria-label="Clinical workflow" value={workflow.id} onChange={e => change('workflow', e.target.value)}>
                                {catalog.workflows.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                            </select>
                        )}
                    </header>

                    {links(shared.length > 1 ? 'Shared across' : 'Realizes', shared)}
                    {goal && !common.includes(workflow) && !linked.includes(workflow) && !rootLinks.includes(workflow) && (
                        <p className="ch-muted">This workflow has no direct link to the selected goal or group.</p>
                    )}
                    {links('Operational workflows', catalog.realization(workflow.id))}

                    <div className="ch-bar">
                        <div className="ch-bar-left">
                            {scenario && (
                                <select aria-label="Scenario" value={scenario.id} onChange={e => change('scenario', e.target.value)}>
                                    {scenarios.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select>
                            )}
                            {path && path.bases.map(base => (
                                <button
                                    type="button"
                                    className="ch-link"
                                    key={base.id}
                                    onClick={() => {
                                        if (scenarios.includes(base)) change('scenario', base.id); else select(base.id);
                                    }}
                                >
                                    Refines · {base.name} →
                                </button>
                            ))}
                        </div>
                        {!!path?.steps.length && (
                            <div className="ch-segmented" role="group" aria-label="Workflow view">
                                <button type="button" aria-pressed={viewMode === 'flow'} onClick={() => setViewMode('flow')}>
                                    Workflow steps
                                </button>
                                <button type="button" aria-pressed={viewMode === 'performers'} onClick={() => setViewMode('performers')}>
                                    Who performs what
                                </button>
                            </div>
                        )}
                    </div>

                    {scenario?.attributes.pathSummary && <p className="ch-path-summary">{scenario.attributes.pathSummary}</p>}

                    {path && viewMode === 'flow' && (
                        <>
                            <div className="ch-flow">
                                {path.steps.map(({ step, actors: stepActors }, i) => (
                                    <button type="button" key={step.id} className="ch-step" onClick={() => select(step.id)}>
                                        <div className="ch-step-head">
                                            {path.ordered && <span className="ch-step-num">{i + 1}</span>}
                                            <strong>{step.name}</strong>
                                        </div>
                                        {picture(step) && <img src={picture(step)} alt="" />}
                                        {step.attributes.taskGoal && <p className="ch-step-goal">{step.attributes.taskGoal}</p>}
                                        {stepActors.length > 0 && (
                                            <small className="ch-step-actors">{stepActors.map(a => a.name).join(' · ')}</small>
                                        )}
                                    </button>
                                ))}
                            </div>
                            {path.branching && (
                                <div className="ch-branch-note">
                                    Includes decision / reassessment branch — open the workflow diagram to inspect full control flow.
                                </div>
                            )}
                        </>
                    )}

                    {/* Slide 7 style: Performers (rows) × Steps (columns) */}
                    {path && viewMode === 'performers' && (
                        <div className="ch-matrix-wrap">
                            {actors.length > 0 ? (
                                <div className="ch-table">
                                    <table>
                                        <thead>
                                            <tr>
                                                <th className="ch-matrix-corner">Performer</th>
                                                {path.steps.map((s, i) => (
                                                    <th key={s.step.id}>
                                                        <button type="button" className="ch-th-btn" onClick={() => select(s.step.id)}>
                                                            {path.ordered ? `${i + 1}. ` : ''}{s.step.name}
                                                        </button>
                                                    </th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {actors.map(actor => (
                                                <tr key={actor.id}>
                                                    <th className="ch-actor-cell">
                                                        <button type="button" className="ch-link" onClick={() => select(actor.id)}>
                                                            {actor.name}
                                                        </button>
                                                        {(actor.attributes.clinicalRole || actor.attributes.responsibility) && (
                                                            <small>{actor.attributes.clinicalRole || actor.attributes.responsibility}</small>
                                                        )}
                                                    </th>
                                                    {path.steps.map(s => {
                                                        const active = s.actors.some(a => a.id === actor.id);
                                                        return (
                                                            <td key={s.step.id} className={active ? 'ch-cell-active' : 'ch-cell-empty'}>
                                                                {active ? (
                                                                    <button type="button" className="ch-cell-btn" onClick={() => select(s.step.id)} title={s.step.attributes.taskGoal || s.step.name}>
                                                                        ✓
                                                                    </button>
                                                                ) : '—'}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <p className="ch-muted">No performers are allocated to the steps of this scenario yet.</p>
                            )}
                            <div className="ch-trace-bar">
                                MEMO traceability: clinical activity → performer → supporting system function → system element
                            </div>
                        </div>
                    )}

                    {/* Cross-cutting clinical workflows strip (Slide 2 & 4) */}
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

                    <div className="ch-links ch-footer-links">
                        {open(workflow)}
                        {scenario && open(scenario)}
                        {path?.diagrams.map(d => (
                            <button
                                type="button"
                                className="ch-link"
                                key={d.id}
                                onClick={() => {
                                    const store = useModelStore.getState();
                                    store.setActiveMode('diagram');
                                    store.selectDiagram(d.id);
                                    store.setActiveView({ type: 'diagram', diagramId: d.id });
                                }}
                            >
                                Open diagram · {d.name} →
                            </button>
                        ))}
                    </div>
                </section>
            )}

            {/* Band 3: Procedure composition (Slide 3) */}
            {optionGroups.length > 0 && (
                <section className="ch-band" aria-label="Procedure composition">
                    <header className="ch-heading ch-heading--sub">
                        <div>
                            <span className="ch-eyebrow">Procedure composition</span>
                            <h2>Compose procedures instead of duplicating workflows</h2>
                        </div>
                    </header>
                    <div className="ch-comp-grid">
                        {optionGroups.map(group => (
                            <div key={group.kind} className="ch-comp-col">
                                <h3>{group.label}</h3>
                                <div className="ch-comp-items">
                                    {group.items.map(({ element, selected }) => (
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
                    {workflow && catalog.conflicts(workflow.id).map(([a, b]) => (
                        <p role="alert" className="ch-conflict" key={a.id + b.id}>
                            Incompatible options selected: {a.name} and {b.name}
                        </p>
                    ))}
                    {reusableFns.length > 0 && (
                        <div className="ch-fn-strip">
                            <span className="ch-fn-label">Reusable system functions</span>
                            <div className="ch-fn-items">
                                {reusableFns.map(fn => (
                                    <button type="button" key={fn.id} className="ch-fn-chip" onClick={() => select(fn.id)}>
                                        {fn.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </section>
            )}

            {/* Band 4: System-specific realization (Slide 5) */}
            {realizedSteps.length > 0 && (
                <section className="ch-band" aria-label="System realization">
                    <header className="ch-heading ch-heading--sub">
                        <div>
                            <span className="ch-eyebrow">System-specific realization</span>
                            <h2>How clinical steps allocate to system functions and elements</h2>
                        </div>
                    </header>
                    <div className="ch-realize-grid">
                        {realizedSteps.map(s => (
                            <div className="ch-realize-card" key={s.step.id}>
                                <div className="ch-realize-head">{open(s.step)}</div>
                                <div className="ch-realize-body">
                                    {links('Operational activity', s.operations)}
                                    {links('System functions', s.functions)}
                                    {links('Allocated to', s.components)}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            <p className="ch-note">Conceptual architecture model derived from the MEMO model; not a clinical protocol.</p>
        </section>
    );
}
