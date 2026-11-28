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
// Create writes it; a caller that links it (a gap's "Create and link") does so in
// `onCreated`. The id is the compiled declaration's: the form names its owner and
// its SysML name, never an id of its own.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { kindAttributes, usageNameFor, type MemoModelDTO } from '@memoarchitect/tools/browser';
import { awaitSavedElement } from '../store/await-element';
import { useModelStore } from '../store/model-store';
import { sendElementCreate } from '../store/ws-client';
import { AttributeField } from '../components/element-profile/AttributeField';
import { WritePreviewBlock } from '../components/WritePreviewBlock';
import type { PreviewAnswer } from '../lib/write-preview';

const PREVIEW_DELAY_MS = 500;

interface Owner { key: string; id: string; file: string; label: string }

export function NewElementForm({ model, kinds: offeredKinds, addLabel, saveLabel = 'Create', onCreated, initiallyOpen = false, preferredFile, inside, disabled = false, onCancel }: {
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
    const generation = useRef(0);

    const kinds = useMemo(() => model.registries?.kinds.filter(kind => offeredKinds.includes(kind.name) && !kind.isAbstract) ?? [], [model.registries, offeredKinds]);
    const kind = kinds.length === 1 ? kinds[0] : kinds.find(item => item.name === kindName);

    // Where it can go: the system's own definition (a part of the system), then each writable package of the project.
    const owners = useMemo<Owner[]>(() => {
        const found: Owner[] = [];
        const system = inside ? model.elements[inside] : undefined;
        const systemDefinition = system && (system.isDefinition ? system : model.elements[model.workspaceMembership?.definitionOf?.[system.id] ?? '']);
        if (systemDefinition && systemDefinition.provenance?.declaration.writable !== false && model.sourceHashes?.[systemDefinition.file]) {
            found.push({ key: `def:${systemDefinition.id}`, id: systemDefinition.id, file: systemDefinition.file, label: `Inside ${systemDefinition.name}` });
        }
        const packages = new Map<string, Owner>();
        for (const element of Object.values(model.elements)) {
            if (!element.package || !element.file.endsWith('.sysml') || !model.sourceHashes?.[element.file] || element.provenance?.declaration.writable === false) continue;
            const key = `pkg:${element.package}|${element.file}`;
            if (!packages.has(key)) packages.set(key, { key, id: element.package, file: element.file, label: `${element.package} · ${element.file}` });
        }
        return [...found, ...[...packages.values()].sort((a, b) => a.label.localeCompare(b.label))];
    }, [model, inside]);
    const preferred = owners.find(owner => owner.file === preferredFile && owner.key.startsWith('def:'))?.key ?? owners.find(owner => owner.file === preferredFile)?.key;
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

    const reset = () => { setName(''); setSysmlName(undefined); setAttributes({}); setAnswer(undefined); setError(''); };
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
        {request && <WritePreviewBlock title="What will be written" answer={answer} checking={checking} />}
        <div style={{ display: 'flex', gap: 8 }}>
            <button className="pathway-button pathway-button--primary" disabled={disabled || busy || checking || !request || !(answer?.success && answer.preview?.accepted)}>{busy ? 'Creating…' : saveLabel}</button>
            <button type="button" className="pathway-button" disabled={busy} onClick={() => { setOpen(false); reset(); onCancel?.(); }}>Cancel</button>
        </div>
        {error && <p role="alert">{error}</p>}
    </form>;
}
