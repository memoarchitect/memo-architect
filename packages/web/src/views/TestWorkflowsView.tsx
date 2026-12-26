// ─── Test Workflows, Scenarios & Function Coverage Views ─────────────────────
//
// Dedicated V&V readings inside /verification:
//   - /verification/workflows          (TestWorkflowsView): browse TestWorkflow,
//     TestScenario, TestStep, and VerificationCase hierarchies, inspect linked
//     functions and direct/transitive requirements, and link any test to a
//     SystemFunction/FunctionalFlow (`TestsFunction`) or Requirement (`VerifiedBy`).
//   - /verification/function-coverage  (FunctionTestCoverageView): audit every
//     SystemFunction / FunctionalFlow for test coverage and link tests inline.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState } from 'react';
import type { MemoElement, MemoModelDTO, MemoRelationship } from '@memoarchitect/tools';
import { useModelStore } from '../store/model-store';

const TEST_KINDS = new Set([
    'TestWorkflow',
    'TestScenario',
    'TestStep',
    'VerificationCase',
    'ValidationCase',
]);

const FUNCTION_KINDS = new Set([
    'SystemFunction',
    'FunctionalFlow',
    'OperationalActivity',
    'LogicalFunction',
]);

const FUNCTION_LINK_TYPES = new Set([
    'TestsFunction',
    'testsFunction',
    'ExercisesFunction',
    'exercisesFunction',
    'PerformsFunction',
    'performsFunction',
]);

const VERIFY_LINK_TYPES = new Set(['VerifiedBy', 'verifiedBy', 'Verifies', 'verifies']);
const SATISFY_LINK_TYPES = new Set(['SatisfiedBy', 'satisfiedBy', 'Satisfies', 'satisfies', 'RefinedBy', 'refinedBy']);

interface TestCoverageRow {
    element: MemoElement;
    parentWorkflowId: string | null;
    linkedFunctions: { relId: string; fn: MemoElement }[];
    directRequirements: { relId: string; req: MemoElement }[];
    transitiveRequirements: { req: MemoElement; viaFunction: MemoElement }[];
}

export function isFunctionKind(kind: string): boolean {
    return FUNCTION_KINDS.has(kind) || kind.endsWith('Function') || kind === 'FunctionalFlow';
}

export function isRequirementKind(kind: string): boolean {
    return kind === 'Requirement' || kind.endsWith('Requirement') || kind === 'Need' || kind === 'UserNeed';
}

export function computeTestCoverageRows(
    items: MemoElement[],
    model: MemoModelDTO,
): TestCoverageRow[] {
    const allElements = model.elements;
    const rels = model.relationships;

    // Index function -> requirements it satisfies
    const fnToReqs = new Map<string, MemoElement[]>();
    for (const r of rels) {
        if (!SATISFY_LINK_TYPES.has(r.type)) continue;
        const src = allElements[r.sourceId];
        const tgt = allElements[r.targetId];
        if (!src || !tgt) continue;
        // SatisfiedBy: req -> fn; Satisfies: fn -> req
        const isReverse = r.type === 'Satisfies' || r.type === 'satisfies';
        const req = isReverse ? tgt : src;
        const fn = isReverse ? src : tgt;
        if (isRequirementKind(req.kind) && isFunctionKind(fn.kind)) {
            const list = fnToReqs.get(fn.id) ?? [];
            if (!list.some(x => x.id === req.id)) list.push(req);
            fnToReqs.set(fn.id, list);
        }
    }

    const testItems = items.filter(el => TEST_KINDS.has(el.kind));
    const itemById = new Map(testItems.map(el => [el.id, el]));

    // Map child test element -> owning TestWorkflow via containment or OwnsScenario / IncludesStep
    const ownerByChild = new Map<string, string>();
    for (const r of rels) {
        if ((r.type === 'contains' || r.type === 'OwnsScenario' || r.type === 'IncludesStep')
            && itemById.has(r.sourceId) && itemById.has(r.targetId)) {
            ownerByChild.set(r.targetId, r.sourceId);
        }
    }

    return testItems.map(el => {
        const linkedFunctions: { relId: string; fn: MemoElement }[] = [];
        const directRequirements: { relId: string; req: MemoElement }[] = [];
        const seenFn = new Set<string>();
        const seenReq = new Set<string>();

        for (const r of rels) {
            if (FUNCTION_LINK_TYPES.has(r.type)) {
                const otherId = r.sourceId === el.id ? r.targetId : r.targetId === el.id ? r.sourceId : null;
                if (otherId && !seenFn.has(otherId)) {
                    const fn = allElements[otherId];
                    if (fn && isFunctionKind(fn.kind)) {
                        seenFn.add(otherId);
                        linkedFunctions.push({ relId: r.id, fn });
                    }
                }
            }
            if (VERIFY_LINK_TYPES.has(r.type)) {
                const otherId = r.sourceId === el.id ? r.targetId : r.targetId === el.id ? r.sourceId : null;
                if (otherId && !seenReq.has(otherId)) {
                    const req = allElements[otherId];
                    if (req && isRequirementKind(req.kind)) {
                        seenReq.add(otherId);
                        directRequirements.push({ relId: r.id, req });
                    }
                }
            }
        }

        const transitiveRequirements: { req: MemoElement; viaFunction: MemoElement }[] = [];
        const seenTrans = new Set<string>(seenReq);
        for (const { fn } of linkedFunctions) {
            for (const req of fnToReqs.get(fn.id) ?? []) {
                if (!seenTrans.has(req.id)) {
                    seenTrans.add(req.id);
                    transitiveRequirements.push({ req, viaFunction: fn });
                }
            }
        }

        const parentWorkflowId = ownerByChild.get(el.id) ?? null;
        return { element: el, parentWorkflowId, linkedFunctions, directRequirements, transitiveRequirements };
    });
}

function kindBadgeColor(kind: string): { bg: string; fg: string } {
    switch (kind) {
        case 'TestWorkflow': return { bg: '#FEF3C7', fg: '#92400E' };
        case 'TestScenario': return { bg: '#FFEDD5', fg: '#9A3412' };
        case 'TestStep': return { bg: '#E0F2FE', fg: '#075985' };
        case 'VerificationCase': return { bg: '#DCFCE7', fg: '#166534' };
        case 'ValidationCase': return { bg: '#F3E8FF', fg: '#6B21A8' };
        default: return { bg: '#F1F5F9', fg: '#334155' };
    }
}

export function TestWorkflowsView({
    items,
    term,
    onOpen,
}: {
    items: MemoElement[];
    systemId: string;
    term: string;
    onOpen: (id: string) => void;
}) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createRelationship = useModelStore(s => s.createRelationship);
    const deleteRelationship = useModelStore(s => s.deleteRelationship);
    const canWrite = connected && !pinned;

    const [activeLinkRow, setActiveLinkRow] = useState<string | null>(null);
    const [linkMode, setLinkMode] = useState<'function' | 'requirement'>('function');
    const [pickedTargetId, setPickedTargetId] = useState<string>('');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [levelFilter, setLevelFilter] = useState<string>('all');
    const [busy, setBusy] = useState(false);
    const [feedback, setFeedback] = useState<{ rowId: string; ok: boolean; text: string } | null>(null);

    const allRows = useMemo(() => (model ? computeTestCoverageRows(items, model) : []), [items, model]);

    const categoryChoices = useMemo(() => {
        const set = new Set<string>();
        for (const r of allRows) {
            const c = String(r.element.attributes?.testCategory ?? '').replace(/^.*::/, '').trim();
            if (c) set.add(c);
        }
        return Array.from(set).sort();
    }, [allRows]);

    const levelChoices = useMemo(() => {
        const set = new Set<string>();
        for (const r of allRows) {
            const l = String(r.element.attributes?.testLevel ?? '').replace(/^.*::/, '').trim();
            if (l) set.add(l);
        }
        return Array.from(set).sort();
    }, [allRows]);

    const rows = useMemo(() => {
        const q = term.trim().toLowerCase();
        return allRows.filter(row => {
            const cat = String(row.element.attributes?.testCategory ?? '').replace(/^.*::/, '').trim();
            const lvl = String(row.element.attributes?.testLevel ?? '').replace(/^.*::/, '').trim();
            if (categoryFilter !== 'all' && cat !== categoryFilter) return false;
            if (levelFilter !== 'all' && lvl !== levelFilter) return false;
            if (!q) return true;
            return row.element.name.toLowerCase().includes(q)
                || (row.element.shortName ?? '').toLowerCase().includes(q)
                || row.element.kind.toLowerCase().includes(q)
                || cat.toLowerCase().includes(q)
                || lvl.toLowerCase().includes(q)
                || row.linkedFunctions.some(f => f.fn.name.toLowerCase().includes(q))
                || row.directRequirements.some(r => r.req.name.toLowerCase().includes(q))
                || row.transitiveRequirements.some(r => r.req.name.toLowerCase().includes(q));
        });
    }, [allRows, term, categoryFilter, levelFilter]);

    const allFunctions = useMemo(() => {
        if (!model) return [];
        return Object.values(model.elements)
            .filter(el => isFunctionKind(el.kind))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [model]);

    const allRequirements = useMemo(() => {
        if (!model) return [];
        return Object.values(model.elements)
            .filter(el => isRequirementKind(el.kind))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [model]);

    if (!model) return null;

    const handleLink = async (testEl: MemoElement) => {
        if (!pickedTargetId || busy) return;
        setBusy(true);
        setFeedback(null);
        try {
            const outcome = linkMode === 'function'
                ? await createRelationship({
                    type: 'ExercisesFunction',
                    sourceId: testEl.id,
                    targetId: pickedTargetId,
                    direction: 'outgoing',
                    selectedElementId: testEl.id,
                })
                : await createRelationship({
                    type: 'VerifiedBy',
                    sourceId: pickedTargetId,
                    targetId: testEl.id,
                    direction: 'outgoing',
                    selectedElementId: testEl.id,
                });
            if (outcome.success) {
                setFeedback({ rowId: testEl.id, ok: true, text: linkMode === 'function' ? 'Linked function (ExercisesFunction).' : 'Linked requirement (VerifiedBy).' });
                setPickedTargetId('');
                setActiveLinkRow(null);
            } else {
                setFeedback({ rowId: testEl.id, ok: false, text: outcome.error ?? 'Failed to save link.' });
            }
        } finally {
            setBusy(false);
        }
    };

    const handleUnlink = async (rowId: string, relId: string) => {
        setBusy(true);
        setFeedback(null);
        try {
            const outcome = await deleteRelationship(relId);
            if (!outcome.success) {
                setFeedback({ rowId, ok: false, text: outcome.error ?? 'Could not remove link.' });
            }
        } finally {
            setBusy(false);
        }
    };

    const workflowCount = rows.filter(r => r.element.kind === 'TestWorkflow').length;
    const scenarioCount = rows.filter(r => r.element.kind === 'TestScenario').length;
    const linkedFnCount = rows.filter(r => r.linkedFunctions.length > 0).length;
    const transitiveCount = rows.reduce((n, r) => n + r.transitiveRequirements.length, 0);

    return (
        <div data-testid="test-workflows-view" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                <StatPill label="Test workflows" value={workflowCount} />
                <StatPill label="Test scenarios" value={scenarioCount} />
                <StatPill label="Tests linked to functions" value={`${linkedFnCount} / ${rows.length}`} />
                <StatPill label="Transitive reqs covered" value={transitiveCount} accent="#0F766E" />
            </div>

            {(categoryChoices.length > 0 || levelChoices.length > 0) && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', fontSize: 12.5 }}>
                    {categoryChoices.length > 0 && (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                            Category:
                            <select
                                aria-label="Filter by test category"
                                value={categoryFilter}
                                onChange={e => setCategoryFilter(e.target.value)}
                                style={{ fontSize: 12.5, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--color-border, #cbd5e1)' }}
                            >
                                <option value="all">All categories</option>
                                {categoryChoices.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </label>
                    )}
                    {levelChoices.length > 0 && (
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                            Level:
                            <select
                                aria-label="Filter by test level"
                                value={levelFilter}
                                onChange={e => setLevelFilter(e.target.value)}
                                style={{ fontSize: 12.5, padding: '3px 8px', borderRadius: 6, border: '1px solid var(--color-border, #cbd5e1)' }}
                            >
                                <option value="all">All levels</option>
                                {levelChoices.map(l => <option key={l} value={l}>{l}</option>)}
                            </select>
                        </label>
                    )}
                </div>
            )}

            {rows.length === 0 ? (
                <p style={{ color: 'var(--color-text-secondary, #64748b)', fontSize: 13.5 }}>
                    No TestWorkflow, TestScenario, TestStep, or VerificationCase elements match this filter.
                    Use the Add buttons above to create a TestWorkflow or TestScenario, then link it to functions and requirements here.
                </p>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {rows.map(row => {
                        const badge = kindBadgeColor(row.element.kind);
                        const isLinking = activeLinkRow === row.element.id;
                        const candidates = linkMode === 'function' ? allFunctions : allRequirements;
                        return (
                            <div
                                key={row.element.id}
                                data-testid={`test-row-${row.element.shortName ?? row.element.id}`}
                                style={{
                                    border: '1px solid var(--color-border, #e2e8f0)',
                                    borderRadius: 10,
                                    padding: '12px 14px',
                                    marginLeft: row.parentWorkflowId ? 24 : 0,
                                    background: 'var(--color-surface, #fff)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: 8,
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: badge.bg, color: badge.fg }}>
                                            {row.element.kind}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => onOpen(row.element.id)}
                                            style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 14, fontWeight: 600, color: 'var(--color-text, #0b1e2d)', textAlign: 'left' }}
                                        >
                                            {row.element.name}
                                        </button>
                                        {row.element.shortName && (
                                            <code style={{ fontSize: 11.5, color: 'var(--color-text-secondary, #64748b)' }}>{row.element.shortName}</code>
                                        )}
                                        {Boolean(row.element.attributes?.testCategory) && (
                                            <span style={chipStyle('#EDE9FE', '#5B21B6')}>
                                                {String(row.element.attributes.testCategory).replace(/^.*::/, '')}
                                            </span>
                                        )}
                                        {Boolean(row.element.attributes?.testLevel) && (
                                            <span style={chipStyle('#E0F2FE', '#0369A1')}>
                                                {String(row.element.attributes.testLevel).replace(/^.*::/, '')}
                                            </span>
                                        )}
                                    </div>
                                    {canWrite && (
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActiveLinkRow(isLinking && linkMode === 'function' ? null : row.element.id);
                                                    setLinkMode('function');
                                                    setPickedTargetId('');
                                                }}
                                                style={actionBtnStyle}
                                            >
                                                + Link function
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setActiveLinkRow(isLinking && linkMode === 'requirement' ? null : row.element.id);
                                                    setLinkMode('requirement');
                                                    setPickedTargetId('');
                                                }}
                                                style={actionBtnStyle}
                                            >
                                                + Link requirement
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12.5 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <strong style={{ color: 'var(--color-text-secondary, #475569)' }}>Functions:</strong>
                                        {row.linkedFunctions.length === 0 ? (
                                            <span style={{ color: '#94a3b8' }}>None linked</span>
                                        ) : row.linkedFunctions.map(({ relId, fn }) => (
                                            <span key={relId} style={chipStyle('#EFF6FF', '#1D4ED8')}>
                                                <button type="button" onClick={() => onOpen(fn.id)} style={chipLinkStyle}>{fn.name}</button>
                                                {canWrite && (
                                                    <button type="button" aria-label={`Unlink ${fn.name}`} onClick={() => handleUnlink(row.element.id, relId)} style={unlinkBtnStyle}>×</button>
                                                )}
                                            </span>
                                        ))}
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                        <strong style={{ color: 'var(--color-text-secondary, #475569)' }}>Direct reqs:</strong>
                                        {row.directRequirements.length === 0 ? (
                                            <span style={{ color: '#94a3b8' }}>None</span>
                                        ) : row.directRequirements.map(({ relId, req }) => (
                                            <span key={relId} style={chipStyle('#F0FDF4', '#15803D')}>
                                                <button type="button" onClick={() => onOpen(req.id)} style={chipLinkStyle}>{req.name}</button>
                                                {canWrite && (
                                                    <button type="button" aria-label={`Unlink ${req.name}`} onClick={() => handleUnlink(row.element.id, relId)} style={unlinkBtnStyle}>×</button>
                                                )}
                                            </span>
                                        ))}
                                    </div>

                                    {row.transitiveRequirements.length > 0 && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                            <strong style={{ color: '#0F766E' }}>Transitive (via function):</strong>
                                            {row.transitiveRequirements.map(({ req, viaFunction }) => (
                                                <span key={`${req.id}-${viaFunction.id}`} title={`Covered via ${viaFunction.name}`} style={chipStyle('#CCFBF1', '#0F766E')}>
                                                    <button type="button" onClick={() => onOpen(req.id)} style={chipLinkStyle}>{req.name}</button>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {isLinking && canWrite && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px dashed var(--color-border, #e2e8f0)', flexWrap: 'wrap' }}>
                                        <label style={{ fontSize: 12, fontWeight: 600 }}>
                                            {linkMode === 'function' ? 'Select function (ExercisesFunction):' : 'Select requirement (VerifiedBy):'}
                                        </label>
                                        <select
                                            aria-label={linkMode === 'function' ? 'Select function to link' : 'Select requirement to link'}
                                            value={pickedTargetId}
                                            onChange={e => setPickedTargetId(e.target.value)}
                                            style={{ fontSize: 12.5, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--color-border, #cbd5e1)', minWidth: 240 }}
                                        >
                                            <option value="">Choose {linkMode}…</option>
                                            {candidates.map(c => (
                                                <option key={c.id} value={c.id}>{c.name} ({c.kind})</option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            disabled={!pickedTargetId || busy}
                                            onClick={() => handleLink(row.element)}
                                            style={{ ...actionBtnStyle, background: '#0F766E', color: '#fff', borderColor: '#0F766E' }}
                                        >
                                            {busy ? 'Linking…' : 'Link'}
                                        </button>
                                        <button type="button" onClick={() => setActiveLinkRow(null)} style={actionBtnStyle}>Cancel</button>
                                    </div>
                                )}

                                {feedback && feedback.rowId === row.element.id && (
                                    <div role="status" style={{ fontSize: 12, color: feedback.ok ? '#0F766E' : '#B91C1C' }}>
                                        {feedback.text}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export function FunctionTestCoverageView({
    items,
    term,
    onOpen,
}: {
    items: MemoElement[];
    systemId: string;
    term: string;
    onOpen: (id: string) => void;
}) {
    const model = useModelStore(s => s.model);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const createRelationship = useModelStore(s => s.createRelationship);
    const canWrite = connected && !pinned;

    const [linkingFnId, setLinkingFnId] = useState<string | null>(null);
    const [pickedTestId, setPickedTestId] = useState('');
    const [busy, setBusy] = useState(false);

    const testItems = useMemo(() => items.filter(el => TEST_KINDS.has(el.kind)).sort((a, b) => a.name.localeCompare(b.name)), [items]);

    const fnRows = useMemo(() => {
        if (!model) return [];
        const allFns = Object.values(model.elements).filter(el => isFunctionKind(el.kind));
        const q = term.trim().toLowerCase();
        const filtered = q ? allFns.filter(f => f.name.toLowerCase().includes(q) || (f.shortName ?? '').toLowerCase().includes(q)) : allFns;
        return filtered.map(fn => {
            const tests: MemoElement[] = [];
            for (const r of model.relationships) {
                if (!FUNCTION_LINK_TYPES.has(r.type)) continue;
                const otherId = r.sourceId === fn.id ? r.targetId : r.targetId === fn.id ? r.sourceId : null;
                if (!otherId) continue;
                const t = model.elements[otherId];
                if (t && TEST_KINDS.has(t.kind) && !tests.some(x => x.id === t.id)) tests.push(t);
            }
            return { fn, tests };
        }).sort((a, b) => a.tests.length - b.tests.length || a.fn.name.localeCompare(b.fn.name));
    }, [model, term]);

    if (!model) return null;

    const covered = fnRows.filter(r => r.tests.length > 0).length;

    const handleLinkTest = async (fnId: string) => {
        if (!pickedTestId || busy) return;
        setBusy(true);
        try {
            const res = await createRelationship({
                type: 'ExercisesFunction',
                sourceId: pickedTestId,
                targetId: fnId,
                direction: 'outgoing',
                selectedElementId: pickedTestId,
            });
            if (res.success) {
                setLinkingFnId(null);
                setPickedTestId('');
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <div data-testid="function-test-coverage-view" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <StatPill label="Functions covered" value={`${covered} / ${fnRows.length}`} accent="#0F766E" />
                <StatPill label="Untested functions" value={fnRows.length - covered} accent={fnRows.length - covered > 0 ? '#B91C1C' : '#15803D'} />
            </div>

            {fnRows.length === 0 ? (
                <p style={{ color: 'var(--color-text-secondary, #64748b)', fontSize: 13.5 }}>No SystemFunction or FunctionalFlow elements found.</p>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {fnRows.map(({ fn, tests }) => (
                        <div
                            key={fn.id}
                            style={{
                                border: '1px solid var(--color-border, #e2e8f0)',
                                borderRadius: 8,
                                padding: '10px 14px',
                                background: 'var(--color-surface, #fff)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                            }}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    <button type="button" onClick={() => onOpen(fn.id)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontWeight: 600, fontSize: 13.5, color: 'var(--color-text, #0b1e2d)' }}>
                                        {fn.name}
                                    </button>
                                    <span style={{ fontSize: 11, color: '#64748b' }}>{fn.kind}</span>
                                    {tests.length === 0 ? (
                                        <span style={chipStyle('#FEF2F2', '#B91C1C')}>Untested</span>
                                    ) : tests.map(t => (
                                        <span key={t.id} style={chipStyle('#FEF3C7', '#92400E')}>
                                            <button type="button" onClick={() => onOpen(t.id)} style={chipLinkStyle}>{t.name}</button>
                                        </span>
                                    ))}
                                </div>
                                {canWrite && testItems.length > 0 && (
                                    <button type="button" onClick={() => { setLinkingFnId(linkingFnId === fn.id ? null : fn.id); setPickedTestId(''); }} style={actionBtnStyle}>
                                        + Link test
                                    </button>
                                )}
                            </div>
                            {linkingFnId === fn.id && canWrite && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 6, borderTop: '1px dashed var(--color-border, #e2e8f0)' }}>
                                    <select
                                        aria-label="Select test to link"
                                        value={pickedTestId}
                                        onChange={e => setPickedTestId(e.target.value)}
                                        style={{ fontSize: 12.5, padding: '4px 8px', borderRadius: 6, border: '1px solid var(--color-border, #cbd5e1)', minWidth: 240 }}
                                    >
                                        <option value="">Choose test workflow, scenario, or case…</option>
                                        {testItems.map(t => (
                                            <option key={t.id} value={t.id}>{t.name} ({t.kind})</option>
                                        ))}
                                    </select>
                                    <button type="button" disabled={!pickedTestId || busy} onClick={() => handleLinkTest(fn.id)} style={{ ...actionBtnStyle, background: '#0F766E', color: '#fff', borderColor: '#0F766E' }}>
                                        {busy ? 'Linking…' : 'Link'}
                                    </button>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function StatPill({ label, value, accent }: { label: string; value: number | string; accent?: string }) {
    return (
        <div style={{ border: '1px solid var(--color-border, #e2e8f0)', borderRadius: 8, padding: '8px 14px', background: 'var(--color-surface, #fff)' }}>
            <div style={{ fontSize: 11, color: 'var(--color-text-secondary, #64748b)', fontWeight: 600 }}>{label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: accent ?? 'var(--color-text, #0b1e2d)' }}>{value}</div>
        </div>
    );
}

const actionBtnStyle: React.CSSProperties = {
    fontSize: 12,
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 6,
    border: '1px solid var(--color-border, #cbd5e1)',
    background: 'var(--color-surface, #fff)',
    color: 'var(--color-text, #0b1e2d)',
    cursor: 'pointer',
};

function chipStyle(bg: string, fg: string): React.CSSProperties {
    return {
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        fontSize: 11.5,
        fontWeight: 600,
        padding: '2px 8px',
        borderRadius: 999,
        background: bg,
        color: fg,
    };
}

const chipLinkStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    padding: 0,
    color: 'inherit',
    font: 'inherit',
    cursor: 'pointer',
};

const unlinkBtnStyle: React.CSSProperties = {
    background: 'none',
    border: 'none',
    padding: '0 2px',
    color: 'inherit',
    cursor: 'pointer',
    fontWeight: 700,
    opacity: 0.75,
};
