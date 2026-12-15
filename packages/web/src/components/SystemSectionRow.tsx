// The heading a system has in every explorer: its id, its name, how many things are under it, and "external" when
// others build it. A view only; what is under which system is lib/system-sections.ts.

import type { ReactNode } from 'react';
import type { SystemSection } from '../lib/system-sections';
import { useModelStore } from '../store/model-store';
import { COLOR, FONT } from '../styles/tokens';
import { ExplorerFolderRow } from './ExplorerFolderRow';

export function SystemSectionRow({ section, id, count = section.items.length, expanded, onToggle, tools, restTitle }: {
    section: Pick<SystemSection<unknown>, 'root' | 'label' | 'scope' | 'items'>;
    id: string;
    count?: number;
    expanded: boolean;
    onToggle: () => void;
    tools?: ReactNode;
    /** What the section for things with no system says on hover. */
    restTitle?: string;
}) {
    const system = useModelStore(s => (section.root ? s.model?.elements[section.root] : undefined));
    const external = system?.attributes?.origin?.split('::').pop() === 'external';
    const tag = section.scope === 'sos' ? 'system of systems' : section.scope === 'virtual' ? 'virtual' : external ? 'external' : undefined;
    return (
        <ExplorerFolderRow
            id={id}
            testId="system-section"
            heading
            ariaLabel={section.label}
            title={section.root ?? restTitle ?? 'Nothing in the model says which system these belong to'}
            label={<>
                {system?.displayId && (
                    <span className="font-mono" style={{ flexShrink: 0, color: COLOR.muted, background: COLOR.surfaceAlt, padding: '0 5px', borderRadius: 5, fontSize: FONT.xs, fontWeight: 400, marginRight: 6 }}>
                        {system.displayId}
                    </span>
                )}
                {section.label}
            </>}
            tag={tag && <span style={{ color: COLOR.faint, fontSize: FONT.badge, fontWeight: 400, marginLeft: 6 }}>{tag}</span>}
            count={count}
            countColor={COLOR.muted}
            expanded={expanded}
            onToggle={onToggle}
            tools={tools}
        />
    );
}
