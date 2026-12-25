// ─── An element's heading ────────────────────────────────────────────────────
//
// The name and stereotype every element is drawn with, wherever it is drawn: the
// name, and under it the ontology kind it is («Logical component») in the kind's
// colour. A frame — the box a diagram is drawn inside — reads on one line as
// `name : Type`, the SysML way to say what the frame is. What the words and the
// colour are is `lib/element-presentation.ts`'s; this only lays them out.
// ─────────────────────────────────────────────────────────────────────────────

import type { CSSProperties } from 'react';
import { useModelStore } from '../store/model-store';
import { presentElement } from '../lib/element-presentation';
import { inkColor } from '../lib/element-colors';
import { FONT } from '../styles/tokens';

export interface ElementHeadingStyle {
    textColor?: string;
    fontSize?: number;
    fontWeight?: number;
    textAlign?: 'left' | 'center' | 'right';
    /** Extra style for the whole heading, such as vertical text. */
    container?: CSSProperties;
}

export function ElementHeading({ name, kind, color, nameColor = '#0F172A', frame = false, singleLine = false, style }: {
    name: string;
    kind: string;
    /** The colour a view's legend gives this element; the kind's colour when it gives none. */
    color?: string;
    nameColor?: string;
    /** One row, `name : Type`, for the box a diagram is drawn inside. */
    frame?: boolean;
    /** One name line, so a header keeps the height a layout reserved for it. */
    singleLine?: boolean;
    style?: ElementHeadingStyle;
}) {
    const presentation = presentElement(useModelStore.getState().model, { name, kind });
    const accent = color ?? presentation.color;
    const textAlign = style?.textAlign ?? 'left';
    const typedName = presentation.typeName && presentation.typeName !== name ? `${name} : ${presentation.typeName}` : name;
    return (
        <span title={`${name} : ${presentation.typeName}`} style={{ display: 'flex', flexDirection: frame ? 'row' : 'column', alignItems: textAlign === 'right' ? 'flex-end' : textAlign === 'center' ? 'center' : frame ? 'baseline' : 'flex-start', gap: frame ? 6 : 1, minWidth: 0, overflow: 'hidden', flex: 1, textAlign, ...style?.container }}>
            {!frame && (
                <span style={{ display: 'block', maxWidth: '100%', fontSize: '9px', lineHeight: 1.15, fontWeight: 650, letterSpacing: '0.055em', color: style?.textColor ?? inkColor(accent), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {`«${presentation.construct}»`}
                </span>
            )}
            <span style={{
                // In a frame the name and type share one row: the name takes only its own width, and when the
                // row is short the type gives way first, so neither is squeezed to an ellipsis while there is room.
                display: frame || singleLine ? 'block' : '-webkit-box', width: frame ? 'auto' : '100%', minWidth: 0,
                flex: frame ? '0 1 auto' : undefined,
                fontSize: style?.fontSize ?? (frame ? FONT.md : FONT.sm), lineHeight: 1.2, fontWeight: style?.fontWeight ?? 700,
                color: style?.textColor ?? nameColor, whiteSpace: frame || singleLine ? 'nowrap' : 'normal', overflow: 'hidden',
                textOverflow: 'ellipsis', WebkitBoxOrient: 'vertical', WebkitLineClamp: frame || singleLine ? undefined : 2,
                overflowWrap: 'anywhere',
            }}>
                {frame ? name : typedName}
            </span>
            {frame && (
                <span style={{ display: 'block', maxWidth: '100%', minWidth: 0, flex: '0 100 auto', fontSize: '9px', lineHeight: 1.15, fontWeight: 650, letterSpacing: '0.055em', color: style?.textColor ?? inkColor(accent), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {`: ${presentation.typeName}`}
                </span>
            )}
        </span>
    );
}
