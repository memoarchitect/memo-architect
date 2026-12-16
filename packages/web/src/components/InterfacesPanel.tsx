// ─── The kept interface questions ─────────────────────────────────────────────
//
// The panel on the left of the Interfaces page, in the place and the manner of the traceability matrices: what has
// been kept, and + New for a fresh question. A question is kept as an interface document (a DHF document asking
// `select: interfaces`); pages saved before documents held them, dashboards with an `{{interfaces:…}}` directive,
// are listed below them as Older pages, by who sees them. A long list is filtered by the search box.

import type { DashboardScope } from '@engine/browser';
import { SCOPE_LABEL } from '../dashboard/dashboards';
import { listsBySystem, systemSections, type SystemSection } from '../lib/system-sections';
import { useModelStore } from '../store/model-store';
import { SystemSectionRow } from './SystemSectionRow';
import { interfaceHome, sameQuery, type InterfacesQuery, type SavedInterfaces } from '../lib/interfaces-page';
import { useMemo, useState } from 'react';
import { ExplorerTreeRow } from './ExplorerTreeRow';
import { ExplorerFolderRow } from './ExplorerFolderRow';
import { ExplorerShell, NewButton } from './ExplorerShell';
import { usePlaceName } from '../navigation/place-name';
import { COLOR, FONT } from '../styles/tokens';

type Section = { key: string; label: string; items: SavedInterfaces[]; system?: SystemSection<SavedInterfaces> };

const keyOf = (page: SavedInterfaces) => (page.source === 'document' ? `doc:${page.doc.id}` : `dash:${page.dashboard.id}`);
const titleOf = (page: SavedInterfaces) => (page.source === 'document' ? page.doc.title : page.dashboard.title);
const idOf = (page: SavedInterfaces) => (page.source === 'document' ? page.doc.id : page.dashboard.id);

export function InterfacesPanel({ saved, selected, selectedDoc, onSelect, onNew }: {
    saved: readonly SavedInterfaces[];
    /** The question the page is showing, so an older page asking it is marked. */
    selected: InterfacesQuery;
    /** The document the page is showing, if one is. */
    selectedDoc?: string;
    onSelect: (page: SavedInterfaces) => void;
    onNew: () => void;
}) {
    const place = usePlaceName('Interfaces');
    const [folded, setFolded] = useState<Set<string>>(new Set());
    const [filter, setFilter] = useState('');

    const membership = useModelStore(s => s.model?.workspaceMembership);
    const sections = useMemo<Section[]>(() => {
        const needle = filter.trim().toLowerCase();
        const shown = needle ? saved.filter(page => `${titleOf(page)} ${idOf(page)}`.toLowerCase().includes(needle)) : saved;
        const documents = shown.filter(page => page.source === 'document').sort((x, y) => idOf(x).localeCompare(idOf(y)));
        const older = (scope: DashboardScope) => shown.filter(page => page.source === 'dashboard' && page.dashboard.scope === scope);
        const kept: Section[] = listsBySystem(membership)
            ? systemSections(documents, page => interfaceHome(page, membership), membership).map(system => ({ key: system.key, label: system.label, items: system.items, system }))
            : [{ key: 'documents', label: 'Interface documents', items: documents }];
        return [
            ...kept,
            { key: 'shared', label: `Older pages · ${SCOPE_LABEL.shared}`, items: older('shared') },
            { key: 'user', label: `Older pages · ${SCOPE_LABEL.user}`, items: older('user') },
        ].filter(section => section.items.length > 0);
    }, [saved, filter, membership]);

    const toggle = (key: string) => setFolded(current => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
    });

    const isSelected = (page: SavedInterfaces) =>
        page.source === 'document' ? page.doc.id === selectedDoc : !selectedDoc && sameQuery(page.query, selected);

    return (
        <ExplorerShell
            title={place}
            label="Interface documents"
            actions={<NewButton label="New interface question" onClick={onNew} title="Ask about other parts" />}
        >
            {saved.length > 8 && (
                <div style={{ padding: '6px 10px 2px' }}>
                    <input
                        type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter documents"
                        aria-label="Filter interface documents"
                        style={{ width: '100%', padding: '5px 8px', border: `1px solid ${COLOR.border}`, borderRadius: '6px', fontSize: FONT.xs, background: COLOR.surface, color: COLOR.primary }}
                    />
                </div>
            )}
            <div role="tree" aria-label="Interface documents" style={{ overflow: 'auto', flex: 1, padding: '4px 0' }}>
                {saved.length === 0 && (
                    <div style={{ padding: '10px 12px', fontSize: FONT.xs, color: COLOR.faint }}>
                        Nothing kept yet. Choose a part, or two, and use Create interface document to keep the question with your own write-up,
                        ready to export to Word or PDF.
                    </div>
                )}
                {saved.length > 0 && sections.length === 0 && (
                    <div style={{ padding: '10px 12px', fontSize: FONT.xs, color: COLOR.faint }}>Nothing matches “{filter}”.</div>
                )}
                {sections.map(section => (
                    <div key={section.key}>
                        {section.system ? (
                            <SystemSectionRow section={section.system} id={`interfaces:${section.key}`} expanded={!folded.has(section.key)} onToggle={() => toggle(section.key)} />
                        ) : (
                            <ExplorerFolderRow
                                id={`interfaces:${section.key}`}
                                heading
                                label={section.label}
                                count={section.items.length}
                                countColor={COLOR.muted}
                                expanded={!folded.has(section.key)}
                                onToggle={() => toggle(section.key)}
                            />
                        )}
                        {!folded.has(section.key) && section.items.map(page => (
                            <ExplorerTreeRow
                                key={keyOf(page)}
                                id={keyOf(page)}
                                label={titleOf(page)}
                                title={page.source === 'document' ? `${page.doc.id}: dhf/documents/${page.doc.id}.md` : page.dashboard.path}
                                depth={1}
                                hasChildren={false}
                                expanded={false}
                                selected={isSelected(page)}
                                onClick={() => onSelect(page)}
                            />
                        ))}
                    </div>
                ))}
            </div>
        </ExplorerShell>
    );
}
