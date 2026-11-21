import type { CSSProperties, ReactNode } from 'react';
import type { MemoModelDTO } from '@memoarchitect/tools/browser';
import { presentElement } from '../lib/element-presentation';
import { ControlIcon } from './TraceControls';
import './element-chip.css';

type Element = MemoModelDTO['elements'][string];



/**
 * One model element in a list: a rounded rectangle in its kind's colour, with its stereotype
 * («System function») above its name, as a diagram shows it. Clickable when `onClick` is given,
 * and removable when `onRemove` is.
 */
export function ElementChip({ model, element, onClick, onRemove, removeDisabled, title, children }: {
    model: MemoModelDTO;
    element: Element;
    onClick?: () => void;
    onRemove?: () => void;
    removeDisabled?: boolean;
    title?: string;
    /** Extra text after the name, such as the scenario a step belongs to. */
    children?: ReactNode;
}) {
    const presentation = presentElement(model, element);
    const style = { '--chip-color': presentation.color } as CSSProperties;
    const body = <>
        <small className="memo-element-chip-stereotype">«{presentation.stereotype}»</small>
        <span className="memo-element-chip-name">{presentation.name}</span>
        {children && <small className="memo-element-chip-note">{children}</small>}
    </>;
    return <span className="memo-element-chip" style={style} title={title}>
        {onClick ? <button type="button" className="memo-element-chip-body" onClick={onClick}>{body}</button> : <span className="memo-element-chip-body">{body}</span>}
        {onRemove && <button type="button" className="memo-element-chip-remove" aria-label={`Remove ${element.name}`} disabled={removeDisabled} onClick={onRemove}>{ControlIcon.close}</button>}
    </span>;
}
