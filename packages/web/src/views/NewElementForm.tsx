// ─── The New element form ────────────────────────────────────────────────────
//
// "+ <kind>" anywhere opens this one form (mockup tab 3, sub-step 1):
//   • Name, and the SysML name derived from it (editable, unique in its owner);
//   • Kind, from the kinds the caller offers (a row's kinds, from the ontology);
//   • Inside: the system's definition, or a package of the project;
//   • the attributes the kind requires, entered the way their types say (they may
//     be left blank: a rule reports what is missing);
//   • "What will be written": the same create request with `preview`, its file,
//     owner, diff and the compiler's verdict.
// With `stepwise` (the Next step panel) it asks one thing at a time: the name first, with the SysML name and
// where it goes folded under "Declaration"; then each required attribute on its own, titled as the ontology
// declares it; then what will be written, and Create. A count above each says how far along it is.
// Create writes it; a caller that links it (a gap's "Create and link") does so in
// `onCreated`. The id is the compiled declaration's: the form names its owner and
// its SysML name, never an id of its own.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { findRelationshipDefinition, kindAttributes, usageNameFor, type MemoModelDTO } from '@engine/browser';
import { buildOwnershipTest } from './templates/composition-tree';
import { awaitSavedElement } from '../store/await-element';
import { useModelStore } from '../store/model-store';
import { sendElementCreate } from '../store/ws-client';
import { AttributeField } from '../components/element-profile/AttributeField';
import { WritePreviewBlock } from '../components/WritePreviewBlock';
import type { PreviewAnswer } from '../lib/write-preview';
import { attributeLabel } from '../lib/ontology-labels';

import './pathway-workbench.css';
const PREVIEW_DELAY_MS = 500;

interface Owner { key: string; id: string; file: string; label: string }

export function NewElementForm({ model, kinds: offeredKinds, addLabel, saveLabel = 'Create', onCreated, initiallyOpen = false, preferredFile, inside, disabled = false, onCancel, stepwise = false }: {
    model: MemoModelDTO;
    /** The kinds it may be: concrete ones are offered, from the ontology's registry. */
    kinds: readonly string[];
    addLabel: string;
    /** "Create", or "Create and link" when `onCreated` links it to the gap it came from. */
    saveLabel?: string;
    onCreated: (id: string) => void | Promise<void>;
    initiallyOpen?: boolean;
    preferredFile?: string;
    /** The system being worked on: its definition is offered first as where the element goes. */
    inside?: string;
    disabled?: boolean;
    onCancel?: () => void;
    /** Ask one thing at a time, with a count above each, rather than every field at once. */
    stepwise?: boolean;
}) {
    const [open, setOpen] = useState(initiallyOpen);
    const [name, setName] = useState('');
    const [sysmlName, setSysmlName] = useState<string>();
    const [kindName, setKindName] = useState('');
    const [ownerKey, setOwnerKey] = useState('');
    const [attributes, setAttributes] = useState<Record<string, string>>({});
    const [answer, setAnswer] = useState<PreviewAnswer>();
    const [checking, setChecking] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [page, setPage] = useState(0);
    const generation = useRef(0);

    const kinds = useMemo(() => model.registries?.kinds.filter(kind => offeredKinds.includes(kind.name) && !kind.isAbstract) ?? [], [model.registries, offeredKinds]);
    const kind = kinds.length === 1 ? kinds[0] : kinds.find(item => item.name === kindName);

    const system = inside ? model.elements[inside] : undefined;
    const systemDefinition = system && (system.isDefinition ? system : model.elements[model.workspaceMembership?.definitionOf?.[system.id] ?? '']);
    // A kind the system may own (they share a family below the ontology's roots) goes inside it. Any other kind (a
    // hazard, a risk, a requirement) is not part of the system: it goes in the system's package and is scoped to the
    // system's usage by `ScopedTo`, the ontology's relation for exactly that, which workspace membership follows.
    const ownedBySystem = Boolean(systemDefinition && kind && buildOwnershipTest(model.registries?.kinds)(systemDefinition, { kind: kind.name } as never));
    const scopedTo = useMemo(() => {
        if (!systemDefinition || ownedBySystem || !kind) return undefined;
        const definition = findRelationshipDefinition('ScopedTo', model.registries ?? { relationships: [], kinds: [] });
        const definitionOf = model.workspaceMembership?.definitionOf ?? {};
        const usage = Object.keys(definitionOf).find(id => definitionOf[id] === systemDefinition.id && model.elements[id] && !model.elements[id].isDefinition);
        return definition && usage ? { type: definition.name, usage } : undefined;
    }, [systemDefinition, ownedBySystem, kind, model]);

    // Where it can go: the system's own definition (a part of the system), then each writable package of the project.
    const owners = useMemo<Owner[]>(() => {
        const found: Owner[] = [];
        if (systemDefinition && ownedBySystem && systemDefinition.provenance?.declaration.writable !== false && model.sourceHashes?.[systemDefinition.file]) {
            found.push({ key: `def:${systemDefinition.id}`, id: systemDefinition.id, file: systemDefinition.file, label: `Inside ${systemDefinition.name}` });
        }
        const packages = new Map<string, Owner>();
        for (const element of Object.values(model.elements)) {
            if (!element.package || !element.file.endsWith('.sysml') || !model.sourceHashes?.[element.file] || element.provenance?.declaration.writable === false) continue;
            const key = `pkg:${element.package}|${element.file}`;
            if (!packages.has(key)) packages.set(key, { key, id: element.package, file: element.file, label: `${element.package} · ${element.file}` });
        }
        return [...found, ...[...packages.values()].sort((a, b) => a.label.localeCompare(b.label))];
    }, [model, systemDefinition, ownedBySystem]);
    const homeFile = preferredFile ?? systemDefinition?.file;
    const preferred = owners.find(owner => owner.file === homeFile && owner.key.startsWith('def:'))?.key ?? owners.find(owner => owner.file === homeFile)?.key;
    const owner = owners.find(item => item.key === (ownerKey || preferred || owners[0]?.key));

    const derived = usageNameFor(name.trim(), candidate => Boolean(owner && model.elements[`${owner.id}::${candidate}`])) ?? '';
    const shortName = (sysmlName ?? derived).trim();
    const taken = Boolean(owner && shortName && model.elements[`${owner.id}::${shortName}`]);
    const required = useMemo(() => kind ? kindAttributes(model.registries?.kinds ?? [], kind.name).filter(item => item.required) : [], [kind, model.registries?.kinds]);
    const request = owner && kind && shortName && name.trim() && !taken ? {
        id: `${owner.id}::${shortName}`, shortName, name: name.trim(), kind: kind.name, construct: kind.construct, layer: kind.layer,
        file: owner.file, package: owner.id, attributes: Object.fromEntries(Object.entries(attributes).filter(([, value]) => value !== '')),
    } : undefined;

    useEffect(() => {
        if (!open || !request || busy) { setAnswer(undefined); setChecking(false); return; }
        const mine = ++generation.current;
        setChecking(true);
        const timer = setTimeout(() => {
            void sendElementCreate({ ...request, preview: true }).then(result => {
                if (generation.current !== mine) return;
                setAnswer({ success: result.success, error: result.error, preview: result.preview });
                setChecking(false);
            }, cause => { if (generation.current === mine) { setAnswer({ success: false, error: String(cause?.message ?? cause) }); setChecking(false); } });
        }, PREVIEW_DELAY_MS);
        return () => clearTimeout(timer);
        // The request is rebuilt each render; its JSON is what changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, busy, JSON.stringify(request)]);

    const reset = () => { setName(''); setSysmlName(undefined); setAttributes({}); setAnswer(undefined); setError(''); setPage(0); };
    const save = async (event: FormEvent) => {
        event.preventDefault();
        if (disabled || busy || !request || !(answer?.success && answer.preview?.accepted)) return;
        const { activeView, workspace } = useModelStore.getState();
        setBusy(true);
        setError('');
        try {
            const result = await sendElementCreate(request);
            if (!result.success) throw new Error(result.error ?? 'The element could not be saved.');
            if (!useModelStore.getState().model?.elements[request.id]) await awaitSavedElement(request.id);
            if (scopedTo) {
                const linked = await useModelStore.getState().createRelationship({ type: scopedTo.type, sourceId: request.id, targetId: scopedTo.usage, direction: 'outgoing', selectedElementId: request.id });
                if (!linked.success) throw new Error(`Created, but not scoped to ${systemDefinition?.name}: ${linked.error ?? 'the link was refused.'}`);
            }
            setOpen(false);
            reset();
            const current = useModelStore.getState();
            if (current.activeView === activeView && current.workspace === workspace) await onCreated(request.id);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        } finally { setBusy(false); }
    };

    if (!kinds.length || !owners.length) return null;
    if (!open) return <button type="button" className="pathway-button" disabled={disabled} onClick={() => setOpen(true)}>{addLabel}</button>;
    const attributeField = (item: (typeof required)[number]) => <AttributeField name={item.attribute.name} attribute={item.attribute} value={attributes[item.attribute.name] ?? ''}
        enumerations={model.enumerations} unitTable={model.registries?.unitTable} onChange={next => setAttributes(current => ({ ...current, [item.attribute.name]: next }))} />;

    if (stepwise) {
        // The name, each required attribute, then the review: one page each.
        const pages = 1 + required.length + 1;
        const at = Math.min(page, pages - 1);
        const last = at === pages - 1;
        const attribute = at > 0 && !last ? required[at - 1] : undefined;
        const canGo = at === 0 ? Boolean(name.trim() && shortName && !taken && (kind || kinds.length === 1)) : true;
        const next = (event?: FormEvent) => { event?.preventDefault(); if (canGo) setPage(at + 1); };
        return <form className="pathway-context-link-form new-element-steps" data-testid="new-element-steps" aria-label={addLabel}
            onSubmit={event => (last ? void save(event) : next(event))}>
            <div className="new-element-steps-count" data-testid="new-element-step-count">
                <span>{at + 1} of {pages}</span>
                <span className="new-element-steps-bar" aria-hidden="true"><span style={{ width: `${((at + 1) / pages) * 100}%` }} /></span>
            </div>
            {at === 0 && <>
                <label className="new-element-steps-question">Name
                    <input type="text" autoFocus required placeholder="Enter a name" value={name} onChange={event => setName(event.target.value)} />
                </label>
                {kinds.length > 1 && <label>Kind <select required value={kindName} onChange={event => { setKindName(event.target.value); setAttributes({}); }}>
                    <option value="">Choose a kind…</option>
                    {kinds.map(item => <option key={item.name} value={item.name}>{item.label ?? item.name}</option>)}
                </select></label>}
                <details className="new-element-steps-details" open={taken || undefined}>
                    <summary>Declaration: {shortName || 'SysML name'} in {owner?.label.replace(/^Inside /, '') ?? '…'}</summary>
                    <label>SysML name
                        <input type="text" aria-describedby="new-element-sysml-name" value={shortName} placeholder="derived from the name" onChange={event => setSysmlName(event.target.value)} />
                        <small id="new-element-sysml-name">{taken ? `${shortName} is taken in ${owner?.label}; choose another.` : 'Derived from the name; editable, unique where it goes.'}</small>
                    </label>
                    <label>Owner <select required value={owner?.key ?? ''} onChange={event => setOwnerKey(event.target.value)}>
                        {owners.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
                    </select></label>
                </details>
            </>}
            {attribute && <label className="new-element-steps-question" key={attribute.attribute.name}>
                {attributeLabel(attribute.attribute.name)}
                <small>{attribute.attribute.doc ?? `${kind?.label ?? 'This element'} declares ${attributeLabel(attribute.attribute.name).toLowerCase()} as a required attribute. It may be left blank and completed later.`}</small>
                {attributeField(attribute)}
            </label>}
            {last && <>
                <p className="new-element-steps-question" style={{ margin: 0 }}>Review</p>
                <dl className="new-element-steps-review">
                    <dt>Name</dt><dd>{name.trim()}</dd>
                    {required.map(item => <div key={item.attribute.name} style={{ display: 'contents' }}>
                        <dt>{attributeLabel(item.attribute.name)}</dt><dd>{attributes[item.attribute.name] || <em>Not stated</em>}</dd>
                    </div>)}
                </dl>
                {request && <WritePreviewBlock title="What will be written" answer={answer} checking={checking} />}
            </>}
            {scopedTo && last && <p style={{ margin: 0, fontSize: 12 }}>Scoped to {systemDefinition?.name} by a <code>ScopedTo</code> link to {model.elements[scopedTo.usage]?.name ?? scopedTo.usage}.</p>}
            <div style={{ display: 'flex', gap: 8 }}>
                {at > 0 && <button type="button" className="pathway-button" disabled={busy} onClick={() => setPage(at - 1)}>Back</button>}
                {last
                    ? <button className="pathway-button pathway-button--primary" disabled={disabled || busy || checking || !request || !(answer?.success && answer.preview?.accepted)}>{busy ? 'Creating…' : saveLabel}</button>
                    : <button type="submit" className="pathway-button pathway-button--primary" disabled={!canGo}>Next</button>}
                <button type="button" className="pathway-button" disabled={busy} onClick={() => { setOpen(false); reset(); onCancel?.(); }}>Cancel</button>
            </div>
            {error && <p role="alert">{error}</p>}
        </form>;
    }

    return <form className="pathway-context-link-form" onSubmit={event => void save(event)} aria-label={addLabel}>
        <label>Name
            <input type="text" autoFocus required placeholder="Enter a name" value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label>SysML name
            <input type="text" aria-describedby="new-element-sysml-name" value={shortName} placeholder="derived from the name"
                onChange={event => setSysmlName(event.target.value)} />
            <small id="new-element-sysml-name">{taken ? `${shortName} is taken in ${owner?.label}; choose another.` : 'Derived from the name; editable, unique where it goes.'}</small>
        </label>
        {kinds.length > 1 && <label>Kind <select required value={kindName} onChange={event => { setKindName(event.target.value); setAttributes({}); }}>
            <option value="">Choose a kind…</option>
            {kinds.map(item => <option key={item.name} value={item.name}>{item.label ?? item.name}</option>)}
        </select></label>}
        <label>Inside <select required value={owner?.key ?? ''} onChange={event => setOwnerKey(event.target.value)}>
            {owners.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        {required.map(item => <label key={item.attribute.name}>{item.attribute.name} <small>required{item.attribute.doc ? ` · ${item.attribute.doc}` : ''}</small>
            <AttributeField name={item.attribute.name} attribute={item.attribute} value={attributes[item.attribute.name] ?? ''} enumerations={model.enumerations}
                unitTable={model.registries?.unitTable} onChange={next => setAttributes(current => ({ ...current, [item.attribute.name]: next }))} />
        </label>)}
        {scopedTo && <p style={{ margin: 0, fontSize: 12 }}>Scoped to {systemDefinition?.name}: a <code>ScopedTo</code> link to {model.elements[scopedTo.usage]?.name ?? scopedTo.usage} is written once it exists, so it shows in {systemDefinition?.name}&apos;s scope.</p>}
        {request && <WritePreviewBlock title="What will be written" answer={answer} checking={checking} />}
        <div style={{ display: 'flex', gap: 8 }}>
            <button className="pathway-button pathway-button--primary" disabled={disabled || busy || checking || !request || !(answer?.success && answer.preview?.accepted)}>{busy ? 'Creating…' : saveLabel}</button>
            <button type="button" className="pathway-button" disabled={busy} onClick={() => { setOpen(false); reset(); onCancel?.(); }}>Cancel</button>
        </div>
        {error && <p role="alert">{error}</p>}
    </form>;
}
