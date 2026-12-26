// What is known of one thing, beside the list it was chosen from: a tag, its name and its actions, then tabs. The tabs'
// contents are the caller's; `PropertyGrid` and `FoldingSections` are the two most of them are made of.

import { useState, type ReactNode } from 'react';
import { inkColor } from '../../lib/ink-color';
import { COLOR } from '../../styles/tokens';
import { Segmented } from '../ui/Controls';
import { DisclosureButton } from '../ui/DisclosureButton';
import './ui-core.css';

export interface InspectorTab { id: string; label: string; /** How many things are in it. */ count?: number; content: ReactNode }

export interface TabbedInspectorProps {
    label: string;
    title: ReactNode;
    badge?: { label: string; color?: string };
    subtitle?: ReactNode;
    actions?: ReactNode;
    tabs: readonly InspectorTab[];
    /** The open tab, when the caller keeps it (in the address, say). */
    tab?: string;
    onTab?: (id: string) => void;
}

export function TabbedInspector({ label, title, badge, subtitle, actions, tabs, tab, onTab }: TabbedInspectorProps) {
    const [own, setOwn] = useState<string>();
    const wanted = tab ?? own;
    // A tab the thing now shown does not have gives way to the first one.
    const open = tabs.find(candidate => candidate.id === wanted) ?? tabs[0];
    const color = badge?.color ?? COLOR.muted;
    return <aside className="uc-inspector" aria-label={label}>
        <header>
            <div>
                {badge && <span className="uc-badge" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color: inkColor(color) }}>{badge.label}</span>}
                <h2>{title}</h2>
                {subtitle && <p>{subtitle}</p>}
            </div>
            {actions && <div className="uc-inspector-actions">{actions}</div>}
        </header>
        {tabs.length > 1 && <Segmented label={`${label} tabs`} wrap value={open.id} onChange={id => { setOwn(id); onTab?.(id); }}
            options={tabs.map(({ id, label: name, count }) => ({ value: id, label: count === undefined ? name : `${name} (${count})` }))} />}
        {open && <div className="uc-inspector-body">{open.content}</div>}
    </aside>;
}

export interface Property { label: string; value: ReactNode; title?: string }

/** Names and their values, in two columns. A property with no value is left out. */
export function PropertyGrid({ properties, empty = 'No properties.' }: { properties: readonly Property[]; empty?: ReactNode }) {
    const stated = properties.filter(({ value }) => value !== undefined && value !== null && value !== '' && value !== false);
    if (stated.length === 0) return <p className="uc-empty">{empty}</p>;
    return <dl className="uc-properties">{stated.map(({ label, value, title }) => <div key={label} title={title}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}

export interface FoldingSection { id: string; label: string; count?: number; content: ReactNode; startFolded?: boolean }

/** Titled sections that fold one by one. */
export function FoldingSections({ sections, empty = 'Nothing to show.' }: { sections: readonly FoldingSection[]; empty?: ReactNode }) {
    const [turned, setTurned] = useState<Readonly<Record<string, boolean>>>({});
    if (sections.length === 0) return <p className="uc-empty">{empty}</p>;
    return <div className="uc-sections">{sections.map(({ id, label, count, content, startFolded = false }) => {
        const expanded = turned[id] ?? !startFolded;
        return <section key={id}>
            <DisclosureButton expanded={expanded} onClick={() => setTurned({ ...turned, [id]: !expanded })}>{label}{count !== undefined && <span>{count}</span>}</DisclosureButton>
            {expanded && <div>{content}</div>}
        </section>;
    })}</div>;
}
