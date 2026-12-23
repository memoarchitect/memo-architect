// ─── Next step ───────────────────────────────────────────────────────────────
//
// One question, the one control that answers it, and where the build stands. Nothing else: no lists, no
// tabs, no second panel. The questions come from `nextStepPrompts`, which builds the model top down (context,
// clinical flows, operational flows, functional, logical, software and hardware, realization, then risk and
// verification). Answers go through the writers the workbenches already use: the operational writer, the New
// element form, the function tree's own set-up, and a rule's fix (`OpenItemFix`).
// Experimental: shown on the method map with `next-step` on.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { indexKinds, kindConformsTo, type OperationalWriteContext } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { writeOperational } from '../lib/operational-authoring';
import { createNativeFunction } from '../lib/functional-authoring';
import { buildProgress, choicesFor, nextStepPrompts, NEXT_STEP_LAYERS, type NextStepPrompt } from '../lib/next-step';
import { elementUrl } from '../router';
import { createAndLinkFor, OpenItemFix, type FixDestination } from './OpenItemFix';
import { NewElementForm } from './NewElementForm';
import { COLOR, FONT } from '../styles/tokens';

const INK = '#0f766e';
const SKIPPED_KEY = 'memo.nextStep.skipped';
const card: CSSProperties = { border: `1px solid ${COLOR.border}`, background: '#fff', borderRadius: 10, padding: '16px 20px', margin: '0 0 16px', maxWidth: 760 };
const input: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '7px 9px', border: `1px solid ${COLOR.border}`, borderRadius: 6, minWidth: 240 };
const primary: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '7px 16px', borderRadius: 6, border: 0, background: INK, color: '#fff', cursor: 'pointer' };
const quiet: CSSProperties = { font: 'inherit', fontSize: FONT.sm, padding: '7px 4px', border: 0, background: 'transparent', color: COLOR.muted, cursor: 'pointer' };
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 };

/** Skips are a person's own; kept in the browser until they move to memo.user.yaml with the other choices. */
function loadSkipped(): Set<string> {
    try { return new Set(JSON.parse(window.localStorage.getItem(SKIPPED_KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
function saveSkipped(ids: ReadonlySet<string>) {
    try { window.localStorage.setItem(SKIPPED_KEY, JSON.stringify([...ids])); } catch { /* private mode: skips last for the session */ }
}

/** The write that answers a chain question: the prompt's own action, with the name, choice or subject given. */
export function nextStepWrite(item: NextStepPrompt, workspace: string, choice: string): OperationalWriteContext | undefined {
    const action = item.action;
    switch (action.operation) {
        case 'actor': return { workspace, level: action.level, operation: 'actor', sourceId: action.sourceId, targetId: choice };
        case 'refine': return { workspace, level: action.level, operation: 'refine', sourceId: action.sourceId, targetId: choice };
        case 'use-case': return { workspace, level: action.level, operation: 'use-case', subjectId: choice || action.subjectId };
        case 'context': case 'workflow': case 'scenario': case 'step': return { workspace, ...action };
        default: return undefined;
    }
}

/** Where the build stands, as dots: done, being built, still to come. */
function Progress({ index, open }: { index: number; open: number }) {
    const layer = NEXT_STEP_LAYERS[index];
    return <div data-testid="next-step-progress" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: FONT.xs, color: COLOR.muted, marginBottom: 8 }}>
        <span aria-hidden style={{ display: 'flex', gap: 4 }}>{NEXT_STEP_LAYERS.map((entry, at) =>
            <span key={entry.key} title={entry.label} style={{ width: 8, height: 8, borderRadius: 4, background: at < index ? INK : 'transparent', border: `1.5px solid ${at <= index ? INK : COLOR.border}` }} />)}</span>
        <span>{layer ? <><span style={{ color: COLOR.primary, fontWeight: 600 }}>{layer.label}</span> · layer {index + 1} of {NEXT_STEP_LAYERS.length} · {open} {open === 1 ? 'question' : 'questions'} left in this layer</> : 'Every layer built'}</span>
    </div>;
}

export function NextStepPanel() {
    const navigate = useNavigate();
    const model = useModelStore(s => s.model);
    const workspace = useModelStore(s => s.workspace);
    const guide = useModelStore(s => s.guide);
    const validation = useModelStore(s => s.validation);
    const connected = useModelStore(s => s.connected);
    const pinned = useModelStore(s => s.pinned);
    const canWrite = connected && !pinned;
    const [focusId, setFocusId] = useState<string | null>(null);
    const [skipped, setSkipped] = useState<Set<string>>(loadSkipped);
    const [name, setName] = useState('');
    const [choice, setChoice] = useState('');
    const [assigned, setAssigned] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');

    const findings = validation?.violations;
    const layers = guide?.layers;
    const prompts = useMemo(() => (model ? nextStepPrompts(model, { workspace, focusId, skipped, findings, layers }) : []),
        [model, workspace, focusId, skipped, findings, layers]);
    const current = prompts[0];
    const progress = buildProgress(prompts);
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

    // A new question starts with an empty form; a choice that has a sensible first answer starts on it.
    useEffect(() => { setName(''); setChoice(current?.action.operation === 'use-case' ? choices[0]?.id ?? '' : ''); setAssigned({}); }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!model) return null;
    if (!workspace) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <p style={{ fontSize: FONT.md, margin: 0 }}>Choose the system you are working on, and the next question about it appears here.</p>
    </section>;

    const openRow = (rowName: string, elementId?: string) => {
        const state = useModelStore.getState();
        if (elementId) state.selectElement(elementId);
        state.setActiveMode('diagram');
        state.setActiveView({ type: 'pathway', layer: rowName });
        navigate(`/method/${encodeURIComponent(rowName)}`);
    };
    const openElement = (id: string) => {
        const element = model.elements[id];
        if (!element) return;
        setFocusId(id); useModelStore.getState().selectElement(id); navigate(elementUrl(element));
    };
    const skip = () => {
        if (!current) return;
        const next = new Set(skipped).add(current.id);
        setSkipped(next); saveSkipped(next); setNotice('');
    };
    const reopenSkipped = () => { const none = new Set<string>(); setSkipped(none); saveSkipped(none); };
    const run = async (work: () => Promise<unknown>, focus: string | null, done: string) => {
        if (busy || !canWrite) return;
        setBusy(true); setNotice('');
        try { await work(); setFocusId(focus); setNotice(done); }
        catch (error) { setNotice(error instanceof Error ? error.message : String(error)); }
        finally { setBusy(false); }
    };

    if (!current) return <section data-testid="next-step" aria-label="Next step" style={card}>
        <Progress index={progress.index} open={0} />
        <p style={{ fontSize: FONT.md, fontWeight: 600, margin: 0 }}>Nothing open for this system.</p>
        {skipped.size > 0 && <button type="button" style={{ ...quiet, paddingLeft: 0 }} onClick={reopenSkipped}>Show {skipped.size} skipped</button>}
    </section>;

    const action = current.action;
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (action.operation === 'performers' || action.operation === 'functions') {
            const steps = action.stepIds.filter(step => assigned[step]);
            const operation = action.operation === 'performers' ? 'performer' as const : 'perform-function' as const;
            void run(async () => {
                for (const step of steps) await writeOperational(operation === 'performer'
                    ? { workspace, level: action.level, operation, sourceId: step, performerId: assigned[step] }
                    : { workspace, level: action.level, operation, sourceId: step, targetId: assigned[step] });
            }, current.threadId, `Saved ${steps.length} of ${action.stepIds.length}.`);
            return;
        }
        const request = nextStepWrite(current, workspace, choice);
        if (!request) return;
        void run(async () => {
            const id = await writeOperational(request, current.answer === 'name' ? name.trim() : '');
            if (action.operation === 'use-case' && id) setFocusId(id);
        }, action.operation === 'use-case' ? null : current.threadId, 'Saved.');
    };
    const linkExisting = () => {
        if (!finding || !link || !choice) return;
        const outgoing = link.direction === 'outgoing';
        void run(async () => {
            const outcome = await useModelStore.getState().createRelationship({ type: link.definition.name, direction: link.direction, selectedElementId: finding.elementId,
                sourceId: outgoing ? finding.elementId : choice, targetId: outgoing ? choice : finding.elementId });
            if (!outcome.success) throw new Error(outcome.error ?? 'The link was refused.');
        }, current.threadId, 'Linked.');
    };
    const goToFix = (_fix: FixDestination, violation: { elementId: string }) =>
        openRow(NEXT_STEP_LAYERS.find(entry => entry.key === current.layer)?.row ?? 'layerLogical', violation.elementId);

    const options = (list: typeof choices) => <>
        <option value="">{list.length ? 'Choose…' : 'Nothing to choose yet'}</option>
        {list.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
    </>;
    const ready = canWrite && !busy && (current.answer === 'name' ? !!name.trim() : current.answer === 'choose' ? !!choice
        : current.answer === 'assign' ? Object.values(assigned).some(Boolean) : false);
    const rowLabel = (rowName: string) => guide?.layers.find(layer => layer.name === rowName)?.label ?? NEXT_STEP_LAYERS.find(entry => entry.row === rowName)?.label ?? 'the workbench';

    return <section data-testid="next-step" aria-label="Next step" style={card}>
        <Progress index={progress.index} open={progress.open} />
        <h2 data-testid="next-step-question" style={{ fontSize: 18, fontWeight: 700, lineHeight: 1.35, margin: '0 0 4px' }}>{current.question}</h2>
        <p title={current.ruleId} style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '0 0 14px' }}>{current.why.split(/(?<=\.)\s/)[0]}</p>

        {current.answer === 'fix' && finding ? <div data-testid="next-step-fix" style={row}>
            <OpenItemFix model={model} violation={!finding.fix && link ? { ...finding, fix: 'createAndLink' } : finding} canWrite={canWrite} workspace={workspace}
                onOpen={openElement} onGo={goToFix} onNotice={item => setNotice(item.message)} />
            {link && linkCandidates.length > 0 && canWrite && <>
                <select data-testid="next-step-link" aria-label="Link an existing element" style={input} value={choice} disabled={busy} onChange={event => setChoice(event.target.value)}>
                    <option value="">Or link an existing one…</option>
                    {linkCandidates.map(element => <option key={element.id} value={element.id}>{element.name}</option>)}
                </select>
                {choice && <button type="button" style={primary} disabled={busy} onClick={linkExisting}>Link</button>}
            </>}
            <button type="button" data-testid="next-step-skip" style={quiet} disabled={busy} onClick={skip}>Skip</button>
        </div>
        : current.answer === 'create' && action.operation === 'create-kind' ? <div data-testid="next-step-create">
            {canWrite && <NewElementForm key={current.id} model={model} kinds={action.kinds} inside={workspace} initiallyOpen
                addLabel="Add" stepwise onCreated={id => { setFocusId(id); setNotice('Saved.'); }} />}
            <button type="button" data-testid="next-step-skip" style={{ ...quiet, paddingLeft: 0 }} onClick={skip}>Skip</button>
        </div>
        : current.answer === 'do' ? <div style={row}>
            <button type="button" data-testid="next-step-do" style={primary} disabled={!canWrite || busy}
                onClick={() => void run(() => createNativeFunction(workspace), workspace, 'Saved.')}>Set up the parent function</button>
            <button type="button" data-testid="next-step-skip" style={quiet} onClick={skip}>Skip</button>
        </div>
        : current.answer === 'open' && action.operation === 'open-layer' ? <div style={row}>
            <button type="button" data-testid="next-step-open" style={primary} onClick={() => openRow(action.row)}>Open {rowLabel(action.row)}</button>
            <button type="button" data-testid="next-step-skip" style={quiet} onClick={skip}>Skip</button>
        </div>
        : <form onSubmit={submit} style={row}>
            {current.answer === 'name' && <input data-testid="next-step-name" aria-label="Name" placeholder="Name" autoFocus style={input} value={name}
                disabled={!canWrite || busy} onChange={event => setName(event.target.value)} />}
            {current.answer === 'name' && choices.length > 1 && <select data-testid="next-step-subject" aria-label="Care team or setting" style={input} value={choice}
                disabled={!canWrite || busy} onChange={event => setChoice(event.target.value)}>{options(choices)}</select>}
            {current.answer === 'choose' && <select data-testid="next-step-choice" aria-label="Choice" style={input} value={choice}
                disabled={!canWrite || busy || !choices.length} onChange={event => setChoice(event.target.value)}>{options(choices)}</select>}
            {(action.operation === 'performers' || action.operation === 'functions') && <table data-testid="next-step-assign" style={{ flexBasis: '100%', fontSize: FONT.sm, borderCollapse: 'collapse' }}><tbody>
                {action.stepIds.map(step => <tr key={step}>
                    <td style={{ padding: '4px 14px 4px 0' }}>{model.elements[step]?.name ?? step}</td>
                    <td><select aria-label={`Answer for ${model.elements[step]?.name ?? step}`} style={input} value={assigned[step] ?? ''} disabled={!canWrite || busy || !choices.length}
                        onChange={event => setAssigned(previous => ({ ...previous, [step]: event.target.value }))}>{options(choices)}</select></td>
                </tr>)}
            </tbody></table>}
            <button type="submit" data-testid="next-step-save" style={{ ...primary, opacity: ready ? 1 : 0.45 }} disabled={!ready}>{busy ? 'Saving…' : 'Save'}</button>
            <button type="button" data-testid="next-step-skip" style={quiet} disabled={busy} onClick={skip}>Skip</button>
        </form>}

        {!canWrite && <p style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '10px 0 0' }}>Connect to a writable model to answer.</p>}
        {notice && <p role="status" style={{ fontSize: FONT.xs, color: COLOR.muted, margin: '10px 0 0' }}>{notice}</p>}
    </section>;
}
