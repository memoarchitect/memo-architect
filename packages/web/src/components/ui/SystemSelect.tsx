// The one way Architect offers a choice of system: a native select whose systems are indented under the
// system of systems or virtual system that holds them, with a word after a virtual system ("virtual") and a
// system others build ("external"). See docs/design/ui-guidelines.md, "Choosing a system".
//
// A view, not a model: it takes the lines to show (made by `systemChoices` in lib/workspace-scope.ts and
// given by `useSystemChoices`) and says which was chosen. What a choice does is the caller's.

import type { CSSProperties } from 'react';

/** How far each level is indented. A native option cannot be padded, so the indent is non-breaking spaces. */
const INDENT = '    ';

/** One line: a key unique to the line, what choosing it gives, its text, how deep it sits, an optional word after it. */
export interface SystemSelectLine {
    key: string;
    value: string;
    label: string;
    depth: number;
    tag?: string;
}

export interface SystemSelectProps {
    choices: readonly SystemSelectLine[];
    value: string;
    onChange: (value: string) => void;
    /** The control's accessible name, also what tests find it by. */
    label: string;
    /** Lines above the systems: "Whole model", or a placeholder while nothing is chosen. */
    leading?: readonly { value: string; label: string }[];
    disabled?: boolean;
    style?: CSSProperties;
    title?: string;
}

export function SystemSelect({ choices, value, onChange, label, leading = [], disabled, style, title }: SystemSelectProps) {
    return (
        <select aria-label={label} title={title} value={value} disabled={disabled} style={style} onChange={event => onChange(event.target.value)}>
            {leading.map(line => <option key={`leading:${line.value}:${line.label}`} value={line.value}>{line.label}</option>)}
            {choices.map(choice => (
                <option key={choice.key} value={choice.value}>
                    {INDENT.repeat(choice.depth)}{choice.label}{choice.tag ? ` · ${choice.tag}` : ''}
                </option>
            ))}
        </select>
    );
}
