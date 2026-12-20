// ─── Next step ───────────────────────────────────────────────────────────────
//
// One question about one element, the small form that answers it, and where that leaves the thread of work.
// The questions come from `nextStepPrompts`, which reads the model and its rule findings. A use case question
// saves through the operational writer the Operational workbench uses; a finding is answered with the fix its
// rule names (`OpenItemFix`), or by linking an existing element over the relation the rule navigates. The
// next question appears once the change is back. Experimental: shown on the method map with `next-step` on.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { kindConformsTo, indexKinds, type MemoModelDTO, type OperationalWriteContext } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { writeOperational } from '../lib/operational-authoring';
import { choicesFor, nextStepPrompts, threadRoots, threadSummary, type NextStepPrompt } from '../lib/next-step';
import { words } from '../lib/guide-view';
import { elementUrl } from '../router';
import { createAndLinkFor, OpenItemFix } from './OpenItemFix';
import { COLOR, FONT } from '../styles/tokens';

const INK = '#0f766e';
const SKIPPED_KEY = 'memo.nextStep.skipped';
const card: CSSProperties = { border: `1.5px solid ${COLOR.accent}`, background: '#fff', borderRadius: 10, padding: '14px 18px', margin: '0 0 14px', maxWidth: 1100 };
const input: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 8px', border: `1px solid ${COLOR.border}`, borderRadius: 6, minWidth: 260 };
const primary: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 14px', borderRadius: 6, border: 0, background: INK, color: '#fff', cursor: 'pointer' };
const quiet: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 4px', border: 0, background: 'transparent', color: INK, cursor: 'pointer' };
const eyebrow: CSSProperties = { fontSize: 11, color: INK, fontWeight: 600, letterSpacing: '0.06em' };

/** Skips are a person's own; kept in the browser until they move to memo.user.yaml with the other choices. */
function loadSkipped(): Set<string> {
    try { return new Set(JSON.parse(window.localStorage.getItem(SKIPPED_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
function saveSkipped(ids: ReadonlySet<string>) {
    try { window.localStorage.setItem(SKIPPED_KEY, JSON.stringify([...ids])); } catch { /* private mode: skips last for the session */ }
}

const ANSWER_LABEL: Partial<Record<NextStepPrompt['check'], string>> = {
    'use-case': 'Add use case', actor: 'Add actor', workflow: 'Add workflow', scenario: 'Add scenario', step: 'Add step', performer: 'Set performers',
};
const NAME_LABEL: Partial<Record<NextStepPrompt['check'], string>> = {
    'use-case': 'Goal', workflow: 'Workflow name', scenario: 'Scenario name', step: 'Step',
};
const STAGE_LABEL: Record<string, string> = {
    context: 'Context', operational: 'Operational', risk: 'Safety and risk', requirements: 'Requirements', functional: 'Functional',
    logical: 'Logical', implementation: 'Implementation', realization: 'Realization', security: 'Cybersecurity', humanFactors: 'Human factors',
    verificationStage: 'Verification and validation',
};

/** The write that answers a use case prompt: the prompt's own action, with the person's choice where one is asked. */
export function nextStepWrite(item: NextStepPrompt, workspace: string, choice: string): OperationalWriteContext | undefined {
    const base = { level: 'operational' as const, workspace };
    switch (item.action.operation) {
        case 'actor': return { ...base, operation: 'actor', sourceId: item.action.sourceId, targetId: choice };
        case 'use-case': case 'workflow': case 'scenario': case 'step': return { ...base, ...item.action };
        default: return undefined;
    }
}

function kindLabel(model: MemoModelDTO, id: string): string {
    const kind = model.elements[id]?.kind ?? '';
    return model.registries?.kinds.find(entry => entry.name === kind)?.label ?? words(kind);
}

export function NextStepPanel() {
    const navigate = useNavigate();
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const guide = useModelStore(s => s.guide);
    const validation = useModelStore(s => s.validation);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const selectElement = useModelStore(s => s.selectElement);
    const canWrite = connected && !pinned;
    const [focusId, setFocusId] = useState<string | null>(null);
    const [skipped, setSkipped] = useState<Set<string>>(loadSkipped);
    const [name, setName] = useState('');
    const [choice, setChoice] = useState('');
    const [assigned, setAssigned] = useState<Record<string, string>>({});
    const [why, setWhy] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [upNext, setUpNext] = useState(false);

    const findings = validation?.violations;
    const layers = guide?.layers;
    const prompts = useMemo(() => (model ? nextStepPrompts(model, { workspace, focusId, skipped, findings, layers }) : []),
        [model, workspace, focusId, skipped, findings, layers]);
    const current = prompts[0];
    const choices = useMemo(() => (model && current ? choicesFor(model, current, workspace) : []), [model, current, workspace]);
    const finding = current?.action.operation === 'fix' ? current.action.finding : undefined;
    // A rule that navigates a relation but names no fix is still answered by making that link.
    const link = useMemo(() => (model && finding ? createAndLinkFor(model, finding) : undefined), [model, finding]);
    const linkCandidates = useMemo(() => {
        if (!model || !link || !finding) return [];
        const index = indexKinds(model.registries?.kinds ?? []);
        return Object.values(model.elements).filter(element => element.id !== finding.elementId && !element.isDefinition
            && link.kinds.some(kind => kindConformsTo(element.kind, kind, index)));
    }, [model, link, finding]);
    const thread = model && current?.check !== 'finding' && current?.threadId && model.elements[current.threadId] && current.check !== 'use-case'
        ? threadSummary(model, current.threadId) : undefined;
    const roots = model && workspace ? threadRoots(model, workspace, 'operational') : [];
    const methodStep = current?.methodStepName ? guide?.steps.find(step => step.name === current.methodStepName) : undefined;
    const inThread = current ? prompts.filter(item => item.threadId === current.threadId).length : 0;

    // A new question starts with an empty form.
    useEffect(() => { setName(''); setChoice(''); setAssigned({}); setWhy(false); }, [current?.id]);

    if (!model) return null;
    if (!workspace) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={eyebrow}>NEXT STEP</div>
        <p style={{ fontSize: FONT.sm, margin: '6px 0 0' }}>Choose the system you are working on, and the next question about it appears here.</p>
    </section>;

    const openElement = (id: string) => {
        const element = model.elements[id];
        if (!element) return;
        setFocusId(id); selectElement(id); navigate(elementUrl(element));
    };
    const skip = () => {
        if (!current) return;
        const next = new Set(skipped).add(current.id);
        setSkipped(next); saveSkipped(next); setNotice('');
    };
    const reopenSkipped = () => { const none = new Set<string>(); setSkipped(none); saveSkipped(none); };
    const run = async (work: () => Promise<string | undefined | void>, focus: string | null, done: string) => {
        if (busy || !canWrite) return;
        setBusy(true); setNotice('');
        try { await work(); setFocusId(focus); setNotice(done); }
        catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
        finally { setBusy(false); }
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!current) return;
        if (current.action.operation === 'performers') {
            const pairs = current.action.stepIds.filter(step => assigned[step]);
            void run(async () => {
                for (const step of pairs) await writeOperational({ level: 'operational', workspace, operation: 'performer', sourceId: step, performerId: assigned[step] });
            }, current.threadId, `Set ${pairs.length} ${pairs.length === 1 ? 'performer' : 'performers'}.`);
            return;
        }
        const request = nextStepWrite(current, workspace, choice);
        if (!request) return;
        // A new use case starts its own thread; anything else keeps the thread it was on.
        void run(async () => {
            const id = await writeOperational(request, current.answer === 'create' ? name.trim() : '');
            if (current.check === 'use-case' && id) setFocusId(id);
        }, current.check === 'use-case' ? null : current.threadId, 'Saved to the model.');
    };
    const linkExisting = () => {
        if (!finding || !link || !choice) return;
        const outgoing = link.direction === 'outgoing';
        void run(async () => {
            const outcome = await useModelStore.getState().createRelationship({ type: link.definition.name, direction: link.direction, selectedElementId: finding.elementId,
                sourceId: outgoing ? finding.elementId : choice, targetId: outgoing ? choice : finding.elementId });
            if (!outcome.success) throw new Error(outcome.error ?? 'The link was refused.');
        }, current!.threadId, `Linked ${model.elements[choice]?.name ?? 'it'} to ${model.elements[finding.elementId]?.name ?? 'the element'}.`);
    };

    if (!current) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={eyebrow}>NEXT STEP</div>
        <p style={{ fontSize: FONT.md, fontWeight: 600, margin: '6px 0 4px' }}>Nothing open for this system: every use case is worked through and no rule reports a gap.</p>
        <p style={{ fontSize: FONT.sm, color: COLOR.muted, margin: 0 }}>The rows below still list what each layer holds.
            {skipped.size > 0 && <> <button type="button" style={quiet} onClick={reopenSkipped}>Show {skipped.size} skipped</button></>}</p>
    </section>;

    const threadName = current.threadId !== current.subjectId || current.check === 'finding'
        ? `${kindLabel(model, current.threadId)}: ${model.elements[current.threadId]?.name ?? current.threadId}` : undefined;
    const ready = canWrite && !busy && (current.answer === 'create' ? !!name.trim() : current.answer === 'choose' ? !!choice
        : current.answer === 'assign' ? Object.values(assigned).some(Boolean) : false);
    return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={eyebrow}>
            NEXT STEP · {(methodStep?.label ?? STAGE_LABEL[current.stage] ?? words(current.stage)).toUpperCase()}
            {threadName && <span style={{ color: COLOR.muted, fontWeight: 500 }}> · {threadName}{inThread > 1 ? ` · ${inThread} open` : ''}</span>}
        </div>
        <h2 data-testid="next-step-question" style={{ fontSize: 17, fontWeight: 700, margin: '4px 0 2px' }}>{current.question}</h2>
        <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '0 0 10px' }}>{current.why}{current.ruleId && <code style={{ marginLeft: 6, fontSize: 11 }}>{current.ruleId}</code>}</p>

        {current.answer === 'fix' && finding ? <div data-testid="next-step-fix" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <OpenItemFix model={model} violation={!finding.fix && link ? { ...finding, fix: 'createAndLink' } : finding} canWrite={canWrite} workspace={workspace}
                onOpen={openElement} onNotice={item => setNotice(item.message)} />
            {link && linkCandidates.length > 0 && canWrite && <>
                <select data-testid="next-step-link" aria-label="Link an existing element" style={input} value={choice} disabled={busy} onChange={event => setChoice(event.target.value)}>
                    <option value="">Or link an existing one…</option>
                    {linkCandidates.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
                </select>
                <button type="button" style={{ ...primary, opacity: choice && !busy ? 1 : 0.5 }} disabled={!choice || busy} onClick={linkExisting}>Link</button>
            </>}
            {(finding.fix || link) && <button type="button" style={quiet} onClick={() => openElement(finding.elementId)}>Open the element</button>}
            <button type="button" data-testid="next-step-skip" style={quiet} disabled={busy} onClick={skip}>Skip for now</button>
        </div> : <form onSubmit={submit} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {current.answer === 'create' && <label style={{ fontSize: FONT.sm, display: 'flex', alignItems: 'center', gap: 8 }}>{NAME_LABEL[current.check] ?? 'Name'}
                <input data-testid="next-step-name" autoFocus style={input} value={name} disabled={!canWrite || busy} onChange={event => setName(event.target.value)} /></label>}
            {current.answer === 'choose' && <label style={{ fontSize: FONT.sm, display: 'flex', alignItems: 'center', gap: 8 }}>Actor
                <select data-testid="next-step-choice" style={input} value={choice} disabled={!canWrite || busy || !choices.length} onChange={event => setChoice(event.target.value)}>
                    <option value="">{choices.length ? 'Choose…' : 'Nothing to choose yet'}</option>
                    {choices.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
                </select></label>}
            {current.action.operation === 'performers' && <table data-testid="next-step-performers" style={{ flexBasis: '100%', fontSize: FONT.sm, borderCollapse: 'collapse' }}><tbody>
                {current.action.stepIds.map(step => <tr key={step}>
                    <td style={{ padding: '3px 12px 3px 0' }}>{model.elements[step]?.name ?? step}</td>
                    <td><select aria-label={`Performer of ${model.elements[step]?.name ?? step}`} style={input} value={assigned[step] ?? ''} disabled={!canWrite || busy || !choices.length}
                        onChange={event => setAssigned(current => ({ ...current, [step]: event.target.value }))}>
                        <option value="">{choices.length ? 'Choose…' : 'Nothing to choose yet'}</option>
                        {choices.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
                    </select></td>
                </tr>)}
            </tbody></table>}
            <button type="submit" data-testid="next-step-save" style={{ ...primary, opacity: ready ? 1 : 0.5 }} disabled={!ready}>{busy ? 'Saving…' : ANSWER_LABEL[current.check] ?? 'Save'}</button>
            <button type="button" data-testid="next-step-skip" style={quiet} disabled={busy} onClick={skip}>Skip for now</button>
            <button type="button" style={quiet} aria-expanded={why} onClick={() => setWhy(open => !open)}>Why this?</button>
        </form>}
        {(current.answer === 'choose' || current.answer === 'assign') && !choices.length && <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '6px 0 0' }}>
            {current.check === 'actor' ? 'Name a user or an external system in Context first.' : 'Name the users in Context first, or pick the system once it is declared.'}</p>}
        {why && <p data-testid="next-step-why" style={{ fontSize: FONT.xs, margin: '8px 0 0', maxWidth: 760 }}>
            {methodStep?.objective ?? current.why}{methodStep?.exitCriteria ? ` Done when: ${methodStep.exitCriteria.charAt(0).toLowerCase()}${methodStep.exitCriteria.slice(1)}` : ''}</p>}
        {!canWrite && <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '6px 0 0' }}>Connect to a writable model to answer.</p>}
        {notice && <p role="status" style={{ fontSize: FONT.xs, margin: '6px 0 0' }}>{notice}</p>}

        {thread && <div data-testid="next-step-thread" style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${COLOR.border}`, fontSize: FONT.xs, color: COLOR.muted }}>
            <span style={{ color: COLOR.primary, fontWeight: 600 }}>{model.elements[thread.useCaseId]?.name}</span>
            {' › '}{thread.workflowId ? model.elements[thread.workflowId]?.name : 'workflow'}
            {' › '}{thread.scenarioId ? model.elements[thread.scenarioId]?.name : 'nominal scenario'}
            {' › '}{thread.steps ? `${thread.steps} ${thread.steps === 1 ? 'step' : 'steps'}` : 'steps'}
            {roots.length > 1 && <span> · use case {roots.indexOf(thread.useCaseId) + 1} of {roots.length}</span>}
        </div>}

        {prompts.length > 1 && <div style={{ marginTop: 8, fontSize: FONT.xs }}>
            <button type="button" style={{ ...quiet, fontSize: FONT.xs, padding: 0 }} aria-expanded={upNext} onClick={() => setUpNext(open => !open)}>
                Up next ({prompts.length - 1}) {upNext ? '▴' : '▾'}</button>
            {upNext && <ol data-testid="next-step-up-next" style={{ margin: '4px 0 0', paddingLeft: 18, color: COLOR.muted }}>
                {prompts.slice(1, 6).map(item => <li key={item.id}>{item.question}</li>)}
            </ol>}
        </div>}
    </section>;
}
