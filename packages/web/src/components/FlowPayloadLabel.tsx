import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Segmented } from './ui/Controls';
import './flow-payload.css';
import { ChevronIcon } from './ui/ChevronIcon';
import { COLOR, FONT, RADIUS, SHADOW } from '../styles/tokens';
import type { FlowPayload, PayloadDefinition } from '../lib/flow-payload';

type Item = FlowPayload['items'][number];

function TypeLink({ definition, children, title }: {
    definition?: PayloadDefinition; children: string; title: string;
}) {
    if (!definition) return <span>{children}</span>;
    return <a className="flow-type" href={definition.href}
        title={`Open ${title} · ${definition.name}${definition.description ? '\n' + definition.description : ''}`}>
        {children}<span aria-hidden="true"> ↗</span>
    </a>;
}

function Rules({ definition, title }: { definition?: PayloadDefinition; title: string }) {
    const [expanded, setExpanded] = useState<string>();
    if (!definition?.constraints.length) return null;
    return <section className="flow-rules">
        <h4>{title}</h4>
        {definition.constraints.map(rule => {
            const open = expanded === rule.id;
            const inputs = Object.entries(rule.inputs ?? {}).map(([name, value]) => name + ' = ' + value);
            return <div key={rule.id}>
                <button type="button" aria-expanded={open} onClick={() => setExpanded(open ? undefined : rule.id)}>
                    <ChevronIcon expanded={open} />
                    {rule.description || rule.expression || rule.name}
                </button>
                {open && <div className="flow-rule-detail">
                    <a className="flow-type" href={rule.href}>{rule.name} ↗</a>
                    <span>{rule.owner === definition.name ? ' on ' : ' inherited from '}{rule.owner}</span>
                    {rule.description && rule.expression && <code>{rule.expression}</code>}
                    {!!inputs.length && <div>{inputs.join(' · ')}</div>}
                </div>}
            </div>;
        })}
    </section>;
}

function PayloadDetails({ item, payload }: { item: Item; payload: FlowPayload }) {
    const [section, setSection] = useState<'fields' | 'constraints'>('fields');
    const message = item.member ?? payload;
    const rules = (item.definition?.constraints.length ?? 0) + (message.definition?.constraints.length ?? 0)
        + (item.member ? payload.definition?.constraints.length ?? 0 : 0);
    return <div className="flow-details">
        {item.definition?.description && <p>{item.definition.description}</p>}
        {rules > 0 && <Segmented label="Item details" value={section} onChange={setSection} options={[
            { value: 'fields', label: `Fields (${message.fields.length})` },
            { value: 'constraints', label: `Constraints (${rules})` },
        ]} />}
        {section === 'constraints' && rules > 0 ? <>
            <Rules definition={item.definition} title="Data item" />
            <Rules definition={message.definition} title="ROS message" />
            {item.member && <Rules definition={payload.definition} title="Enclosing message" />}
        </> : <>
            <div className="flow-message">
                {item.member && <span>{item.member.name} · </span>}
                <TypeLink definition={message.definition} title="message definition">{message.message}</TypeLink>
            </div>
            {!message.fields.length && <p className="ui-sheet-note">The model gives no field list for this message.</p>}
            {message.fields.length > 0 && <table aria-label="ROS message fields">
                <thead><tr><th>Field</th><th>ROS type</th></tr></thead>
                <tbody>{message.fields.map((field, index) => {
                    const [type, ...name] = field.split(/\s+/);
                    return <tr key={index}>
                        <td><code>{name.length ? name.join(' ') : field}</code></td>
                        <td>{name.length ? type : ''}</td>
                    </tr>;
                })}</tbody>
            </table>}
        </>}
    </div>;
}

/** Keep the topic on its connector while the two disclosure levels are open. */
export interface FlowPayloadLabelProps {
    label: ReactNode;
    payload: FlowPayload;
    wasDragged: () => boolean;
}

export function FlowPayloadLabel({ label, payload, wasDragged }: FlowPayloadLabelProps) {
    const [open, setOpen] = useState(false);
    const [expanded, setExpanded] = useState<string>();
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const keyboardOpen = useRef(false);

    function close() {
        setExpanded(undefined);
        setOpen(false);
    }

    // The canvas scales and can rotate a label. Keep its contents upright,
    // at reading size, and on screen even at the edges of the viewport.
    useLayoutEffect(() => {
        if (!open || !trigger.current || !panel.current) return;
        if (keyboardOpen.current) {
            panel.current.querySelector('button')?.focus({ preventScroll: true });
            keyboardOpen.current = false;
        }
        const box = trigger.current.getBoundingClientRect();
        const body = panel.current;
        // Choose the anchor once for this topic. Changing the selected item
        // or opening a rule must not move the controls out from under the pointer.
        const margin = 8;
        const below = window.innerHeight - box.bottom - 2 * margin;
        const above = box.top - 2 * margin;
        const side = box.right + body.offsetWidth + 2 * margin <= window.innerWidth
            ? box.right + margin : box.left - body.offsetWidth - margin;
        const readingHeight = payload.items.length > 1 ? 480 : 410;
        const beside = Math.max(above, below) < readingHeight && side >= margin;
        const left = beside ? side : box.left + (box.width - body.offsetWidth) / 2;
        body.style.left = Math.max(margin, Math.min(left, window.innerWidth - body.offsetWidth - margin)) + 'px';
        if (beside || below >= above) {
            const top = beside ? Math.max(margin, Math.min(box.top, window.innerHeight - readingHeight - margin))
                : box.bottom + margin;
            body.style.top = top + 'px';
            body.style.bottom = '';
            body.style.maxHeight = Math.max(0, window.innerHeight - top - margin) + 'px';
        } else {
            body.style.top = '';
            body.style.bottom = (window.innerHeight - box.top + margin) + 'px';
            body.style.maxHeight = Math.max(0, above) + 'px';
        }
    }, [open, expanded, payload]);

    useEffect(() => {
        if (!open) return;
        const outside = (e: Event) => {
            if (!trigger.current?.contains(e.target as Node) && !panel.current?.contains(e.target as Node)) close();
        };
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close();
                trigger.current?.focus();
            }
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('wheel', outside, true);
        document.addEventListener('keydown', key);
        window.addEventListener('resize', close);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('wheel', outside, true);
            document.removeEventListener('keydown', key);
            window.removeEventListener('resize', close);
        };
    }, [open]);

    return <>
        <button type="button" ref={trigger} aria-expanded={open}
            onClick={event => {
                event.stopPropagation();
                if (event.detail && wasDragged()) return;
                keyboardOpen.current = event.detail === 0;
                if (open) close(); else setOpen(true);
            }}
            style={{ display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', gap: 3, font: 'inherit',
                color: open ? COLOR.primary : 'inherit', background: 'transparent', border: 0, padding: '3px 1px', cursor: 'pointer' }}>
            <ChevronIcon expanded={open} size={16} />
            {label}
        </button>
        {open && createPortal(
            <div ref={panel} role="group" aria-label="Logical data items"
                onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
                className="flow-popover nodrag nopan nowheel"
                style={{
                    '--flow-primary': COLOR.primary, '--flow-muted': COLOR.muted, '--flow-secondary': COLOR.secondary,
                    '--flow-line': COLOR.borderLight, '--flow-hover': COLOR.surfaceAlt,
                    background: COLOR.surface, border: '1px solid ' + COLOR.border, color: COLOR.primary,
                    borderRadius: RADIUS.md, boxShadow: SHADOW.lg, fontSize: FONT.sm,
                } as CSSProperties}>
                {payload.items.length > 1 && <div className="flow-packet">
                    <TypeLink definition={payload.definition} title="message definition">{payload.message}</TypeLink>
                    <span>{payload.items.length} items</span>
                </div>}
                {payload.items.map(item => {
                    const active = expanded === item.id;
                    return <section className="flow-item" key={item.id}>
                        <div className="flow-heading">
                            <button type="button" aria-expanded={active} aria-label={item.label}
                                onClick={() => setExpanded(active ? undefined : item.id)}>
                                <ChevronIcon expanded={active} size={16} />
                                {item.label}
                            </button>
                            {active && <TypeLink title="data item definition" definition={item.definition}>{item.type}</TypeLink>}
                        </div>
                        {active && <PayloadDetails item={item} payload={payload} />}
                    </section>;
                })}
            </div>, document.body)}
    </>;
}
