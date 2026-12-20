// ─── Next step ───────────────────────────────────────────────────────────────
//
// One question about one element, the small form that answers it, and where that leaves the thread of work.
// The question comes from `nextStepPrompts`, which reads only the model; saving goes through the same
// operational writer the Operational workbench uses, and the next question appears once the change is back.
// Experimental: shown on the method map when the `next-step` feature is on.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import type { OperationalWriteContext } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { writeOperational } from '../lib/operational-authoring';
import { choicesFor, nextStepPrompts, threadRoots, threadSummary, type NextStepPrompt } from '../lib/next-step';
import { COLOR, FONT } from '../styles/tokens';

const INK = '#0f766e';
const SKIPPED_KEY = 'memo.nextStep.skipped';
const card: CSSProperties = { border: `1.5px solid ${COLOR.accent}`, background: '#fff', borderRadius: 10, padding: '14px 18px', margin: '0 0 14px', maxWidth: 1100 };
const input: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 8px', border: `1px solid ${COLOR.border}`, borderRadius: 6, minWidth: 260 };
const primary: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 14px', borderRadius: 6, border: 0, background: INK, color: '#fff', cursor: 'pointer' };
const quiet: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '6px 4px', border: 0, background: 'transparent', color: INK, cursor: 'pointer' };

/** Skips are a person's own; kept in the browser until they move to memo.user.yaml with the other choices. */
function loadSkipped(): Set<string> {
    try { return new Set(JSON.parse(window.localStorage.getItem(SKIPPED_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
function saveSkipped(ids: ReadonlySet<string>) {
    try { window.localStorage.setItem(SKIPPED_KEY, JSON.stringify([...ids])); } catch { /* private mode: skips last for the session */ }
}

const ANSWER_LABEL: Record<NextStepPrompt['check'], string> = {
    'use-case': 'Add use case', actor: 'Add actor', workflow: 'Add workflow', scenario: 'Add scenario', step: 'Add step', performer: 'Set performer',
};
const NAME_LABEL: Partial<Record<NextStepPrompt['check'], string>> = {
    'use-case': 'Goal', workflow: 'Workflow name', scenario: 'Scenario name', step: 'Step',
};

/** The write that answers a prompt: the prompt's own action, with the person's choice where one is asked. */
export function nextStepWrite(item: NextStepPrompt, workspace: string, choice: string): OperationalWriteContext {
    const base = { level: 'operational' as const, workspace };
    switch (item.action.operation) {
        case 'actor': return { ...base, operation: 'actor', sourceId: item.action.sourceId, targetId: choice };
        case 'performer': return { ...base, operation: 'performer', sourceId: item.action.sourceId, performerId: choice };
        default: return { ...base, ...item.action };
    }
}

export function NextStepPanel() {
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const guide = useModelStore(s => s.guide);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const canWrite = connected && !pinned;
    const [focusId, setFocusId] = useState<string | null>(null);
    const [skipped, setSkipped] = useState<Set<string>>(loadSkipped);
    const [name, setName] = useState('');
    const [choice, setChoice] = useState('');
    const [why, setWhy] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [upNext, setUpNext] = useState(false);

    const prompts = useMemo(() => (model ? nextStepPrompts(model, { workspace, focusId, skipped }) : []), [model, workspace, focusId, skipped]);
    const current = prompts[0];
    const choices = useMemo(() => (model && current ? choicesFor(model, current, workspace) : []), [model, current, workspace]);
    const thread = model && current?.threadId ? threadSummary(model, current.threadId) : undefined;
    const roots = model && workspace ? threadRoots(model, workspace, 'operational') : [];
    const methodStep = current ? guide?.steps.find(step => step.name === current.methodStepName) : undefined;

    // A new question starts with an empty form.
    useEffect(() => { setName(''); setChoice(''); setWhy(false); }, [current?.id]);

    if (!model) return null;
    if (!workspace) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={{ fontSize: 11, color: INK, fontWeight: 600, letterSpacing: '0.06em' }}>NEXT STEP</div>
        <p style={{ fontSize: FONT.sm, margin: '6px 0 0' }}>Choose the system you are working on, and the next question about it appears here.</p>
    </section>;

    const skip = () => {
        if (!current) return;
        const next = new Set(skipped).add(current.id);
        setSkipped(next); saveSkipped(next); setNotice('');
    };
    const reopenSkipped = () => { const none = new Set<string>(); setSkipped(none); saveSkipped(none); };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!current || busy || !canWrite) return;
        setBusy(true); setNotice('');
        try {
            const id = await writeOperational(nextStepWrite(current, workspace, choice), current.answer === 'create' ? name.trim() : '');
            // Stay on the thread just worked: a new use case starts one; anything else keeps the one it was on.
            setFocusId(current.check === 'use-case' ? id ?? null : current.threadId ?? null);
            setNotice('Saved to the model.');
        } catch (error) {
            setNotice(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };

    if (!current) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={{ fontSize: 11, color: INK, fontWeight: 600, letterSpacing: '0.06em' }}>NEXT STEP</div>
        <p style={{ fontSize: FONT.md, fontWeight: 600, margin: '6px 0 4px' }}>The use cases of this system each have a workflow, a nominal scenario and a performer for every step.</p>
        <p style={{ fontSize: FONT.sm, color: COLOR.muted, margin: 0 }}>Functions, architecture and assurance come next in later versions of this mode; the rows below cover them today.
            {skipped.size > 0 && <> <button type="button" style={quiet} onClick={reopenSkipped}>Show {skipped.size} skipped</button></>}</p>
    </section>;

    const ready = canWrite && !busy && (current.answer === 'create' ? !!name.trim() : !!choice);
    return <section data-testid="next-step" aria-label="Next step" style={card}>
        <div style={{ fontSize: 11, color: INK, fontWeight: 600, letterSpacing: '0.06em' }}>
            NEXT STEP{methodStep ? ` · ${(methodStep.label ?? methodStep.name).toUpperCase()}` : ''}
        </div>
        <h2 data-testid="next-step-question" style={{ fontSize: 17, fontWeight: 700, margin: '4px 0 2px' }}>{current.question}</h2>
        <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '0 0 10px' }}>{current.why}</p>

        <form onSubmit={event => void submit(event)} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            {current.answer === 'create'
                ? <label style={{ fontSize: FONT.sm, display: 'flex', alignItems: 'center', gap: 8 }}>{NAME_LABEL[current.check] ?? 'Name'}
                    <input data-testid="next-step-name" autoFocus style={input} value={name} disabled={!canWrite || busy} onChange={event => setName(event.target.value)} /></label>
                : <label style={{ fontSize: FONT.sm, display: 'flex', alignItems: 'center', gap: 8 }}>{current.check === 'actor' ? 'Actor' : 'Performer'}
                    <select data-testid="next-step-choice" style={input} value={choice} disabled={!canWrite || busy || !choices.length} onChange={event => setChoice(event.target.value)}>
                        <option value="">{choices.length ? 'Choose…' : 'Nothing to choose yet'}</option>
                        {choices.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
                    </select></label>}
            <button type="submit" data-testid="next-step-save" style={{ ...primary, opacity: ready ? 1 : 0.5 }} disabled={!ready}>{busy ? 'Saving…' : ANSWER_LABEL[current.check]}</button>
            <button type="button" data-testid="next-step-skip" style={quiet} disabled={busy} onClick={skip}>Skip for now</button>
            <button type="button" style={quiet} aria-expanded={why} onClick={() => setWhy(open => !open)}>Why this?</button>
        </form>
        {current.answer === 'choose' && !choices.length && <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '6px 0 0' }}>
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
                {prompts.slice(1, 4).map(item => <li key={item.id}>{item.question}</li>)}
            </ol>}
        </div>}
    </section>;
}
