import { useEffect, useMemo, useState } from 'react';
import { enumLiteralOf, formatQuantity, kindAttributes, operationalConforms, usableByStep, usableKinds, type MemoModelDTO } from '@engine/browser';
import { AttributeField } from './element-profile/AttributeField';
import type { StepLinks } from '../lib/operational-steps';
import { attributeLabel, ontologyLabel } from '../lib/ontology-labels';
import './step-facts.css';

type Element = MemoModelDTO['elements'][string];
type Effort = ReturnType<StepLinks['effort']>;

/** `30 [min]` as `30 min`, `DemandLevelKind::high` as `high`. */
export function effortText(model: MemoModelDTO, { time, difficulty, criticality }: Effort) {
    const literal = (value?: string) => value && (enumLiteralOf(value) ?? value.split('::').at(-1));
    return {
        time: time && (formatQuantity(time, model.registries?.unitTable?.symbols) ?? time),
        difficulty: literal(difficulty),
        criticality: literal(criticality),
    };
}

/** The type of what a step uses, when its name does not already say it. */
export function usedType(model: MemoModelDTO, item: Element): string | undefined {
    if (item.kind === 'WorkflowResource' || !operationalConforms(model, item.id, 'WorkflowResource')) return undefined;
    const label = ontologyLabel(model.registries, item.kind);
    return item.name.toLowerCase().includes(label.toLowerCase()) ? undefined : label;
}

/** What a step uses, how long it takes, how demanding it is and what else the ontology links to it. Nothing is shown for what the model does not say. */
export function StepFacts({ model, stepId, links, onSelect, hides }: { model: MemoModelDTO; stepId: string; links: StepLinks; onSelect?: (id: string) => void; hides?: (item: Element) => boolean }) {
    const { time, difficulty, criticality } = effortText(model, links.effort(stepId));
    const groups = [{ title: 'Uses', items: links.uses(stepId) }, ...links.related(stepId)]
        .map(group => ({ ...group, items: hides ? group.items.filter(item => !hides(item)) : group.items })).filter(group => group.items.length);
    if (!groups.length && !time && !difficulty && !criticality) return null;
    return <small className="step-facts">
        {groups.map(group => <span key={group.title}><b>{group.title}</b> {group.items.map((item, index) => <span key={item.id}>{index > 0 && ', '}{onSelect
            ? <button type="button" onClick={() => onSelect(item.id)}>{item.name}</button> : item.name}{usedType(model, item) && ` (${usedType(model, item)})`}</span>)}</span>)}
        {time && <span><b>{attributeLabel('expectedDuration')}</b> {time}</span>}
        {difficulty && <span><b>{attributeLabel('expectedDifficulty')}</b> {difficulty}</span>}
        {criticality && <span><b>{attributeLabel('criticality')}</b> {criticality}</span>}
    </small>;
}

/** What none of these steps says yet, so a page can say it once instead of on every step. */
export function missingStepFacts(steps: readonly Element[], links: StepLinks): string | undefined {
    if (!steps.length) return undefined;
    const missing = [
        !steps.some(step => links.uses(step.id).length) && 'instruments',
        !steps.some(step => links.effort(step.id).time) && attributeLabel('expectedDuration').toLowerCase(),
        !steps.some(step => links.effort(step.id).difficulty) && attributeLabel('expectedDifficulty').toLowerCase(),
    ].filter((item): item is string => !!item);
    if (!missing.length) return undefined;
    return `Not specified for these steps: ${missing.join(', ')}.`;
}

export interface StepFieldsProps {
    model: MemoModelDTO;
    step: Element;
    links: StepLinks;
    disabled: boolean;
    onEffort: (step: Element, key: 'expectedDuration' | 'expectedDifficulty', value: string) => void;
    onUse: (step: Element, resourceId: string) => void;
    onNewResource: (step: Element, name: string, type: string) => void;
    onStopUsing: (step: Element, resourceId: string) => void;
}

/** Time, difficulty and what the step uses, each entered the way its type says. */
export function StepFields({ model, step, links, disabled, onEffort, onUse, onNewResource, onStopUsing }: StepFieldsProps) {
    const { time = '', difficulty = '' } = links.effort(step.id);
    const [draft, setDraft] = useState(time);
    const [naming, setNaming] = useState<string>();
    const [type, setType] = useState('');
    useEffect(() => { setDraft(time); }, [step.id, time]);
    useEffect(() => { setNaming(undefined); setType(''); }, [step.id]);
    const offered = useMemo(() => new Map(kindAttributes(model.registries?.kinds ?? [], 'ScenarioStep').map(item => [item.attribute.name, item.attribute])), [model.registries?.kinds]);
    const types = useMemo(() => usableKinds(model), [model]);
    const used = links.uses(step.id);
    const available = useMemo(() => Object.values(model.elements).filter(item => usableByStep(model, step.id, item.id)), [model, step.id])
        .filter(item => !used.includes(item)).sort((a, b) => a.name.localeCompare(b.name));
    const shared = { enumerations: model.enumerations, unitTable: model.registries?.unitTable, disabled };
    const add = () => { if (!naming?.trim() || !type) return; onNewResource(step, naming.trim(), type); setNaming(undefined); setType(''); };
    return <div className="step-fields">
        <div className="step-field" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && draft !== time) onEffort(step, 'expectedDuration', draft); }}>
            <span>{attributeLabel('expectedDuration')}</span>
            <AttributeField {...shared} name="expectedDuration" label={attributeLabel('expectedDuration')} attribute={offered.get('expectedDuration')} value={draft} onChange={setDraft} />
        </div>
        <div className="step-field">
            <span>{attributeLabel('expectedDifficulty')}</span>
            <AttributeField {...shared} name="expectedDifficulty" label={attributeLabel('expectedDifficulty')} attribute={offered.get('expectedDifficulty')} value={difficulty} onChange={value => onEffort(step, 'expectedDifficulty', value)} />
        </div>
        <div className="step-field step-field--wide" role="group" aria-label="Uses">
            <span>Uses</span>
            <div className="step-uses">
                {used.map(item => <span key={item.id} className="step-use" title={ontologyLabel(model.registries, item.kind)}>{item.name}
                    <button type="button" aria-label={`Stop using ${item.name}`} disabled={disabled} onClick={() => onStopUsing(step, item.id)}>×</button></span>)}
                {naming === undefined ? <select aria-label="Add something the step uses" value="" disabled={disabled}
                    onChange={event => { if (event.target.value === '__new') setNaming(''); else if (event.target.value) onUse(step, event.target.value); }}>
                    <option value="">+ Instrument…</option>
                    {available.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                    <option value="__new">New instrument…</option>
                </select> : <form onSubmit={event => { event.preventDefault(); add(); }}>
                    <select autoFocus aria-label="Type of the instrument" value={type} onChange={event => setType(event.target.value)}>
                        <option value="">Type…</option>
                        {types.map(({ kind, depth }) => <option key={kind.name} value={kind.name}>{'\u2003'.repeat(depth)}{kind.label}</option>)}
                    </select>
                    <input aria-label="Name of the instrument" placeholder="Name" value={naming} onChange={event => setNaming(event.target.value)}
                        onKeyDown={event => { if (event.key === 'Escape') setNaming(undefined); }} />
                    <button type="submit" disabled={disabled || !naming.trim() || !type}>Add</button>
                </form>}
            </div>
        </div>
    </div>;
}
