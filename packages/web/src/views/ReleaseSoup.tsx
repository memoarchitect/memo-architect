// ─── The SOUP of one release ─────────────────────────────────────────────────
//
// Each SOUP item the release contains, at the version it contains, with the software that uses it. An item that
// software uses and the release names no version of is a row too. Computed in lib/soup-view.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { useState } from 'react';
import type { ReleaseSoupRow, SoupFact, SoupFinding, SoupLink } from '../lib/soup-view';
import { ChevronIcon } from '../components/ui/ChevronIcon';
import { COLOR, FONT } from '../styles/tokens';
import './design-history.css';

/** More names or facts than this fold behind their count. */
const FOLD_OVER = 4;
/** The facts of an item with many that stay in view. */
const FACTS_IN_VIEW = 2;

export function ReleaseSoup({ rows }: { rows: readonly ReleaseSoupRow[] }) {
    if (rows.length === 0) return <p className="dh-muted">This release contains no SOUP version, and no software is linked to a SOUP item.</p>;
    return (
        <table className="dh-table" data-testid="soup-list">
            <thead><tr>{['SOUP', 'Version', 'Software that uses it', 'Modules that use it'].map(h => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>
                {rows.map(({ item, versions, unplaced }) => (
                    <tr key={item.id} data-testid="soup-row">
                        <td style={{ maxWidth: 320 }}>{item.name}<Findings findings={item.findings} />{item.libraryName && <div><code>{item.libraryName}</code></div>}<Facts facts={item.facts} of={item.name} />
                            {item.components.length > 0 && <div className="release-soup-components"><Names links={item.components} noun={item.components.length === 1 ? 'component' : 'components'} of={item.name} fold /></div>}</td>
                        <td>
                            {versions.length === 0 ? <span className="dh-state--missing">No version in this release</span> : versions.map(version => (
                                <div key={version.id} className="release-soup-version">
                                    {version.revision}{version.status && ` · ${version.status}`}<Findings findings={version.findings} />
                                    <Facts facts={version.facts} of={`${item.name} ${version.revision}`} />
                                </div>
                            ))}
                        </td>
                        <td><Users links={item.software} unplaced={unplaced.software} noun="software items" of={item.name} /></td>
                        <td><Users links={item.modules} unplaced={unplaced.modules} noun="modules" of={item.name} /></td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function Findings({ findings }: { findings: SoupFinding[] }) {
    if (findings.length === 0) return null;
    return <span style={{ color: COLOR.warning }} title={findings.map(f => `${f.ruleId} ${f.description}`).join('\n')}> ⚠ {findings.length}</span>;
}

function Facts({ facts, of }: { facts: SoupFact[]; of: string }) {
    const [open, setOpen] = useState(false);
    if (facts.length === 0) return null;
    const folds = facts.length > FOLD_OVER;
    const hidden = facts.length - FACTS_IN_VIEW;
    const shown = folds && !open ? facts.slice(0, FACTS_IN_VIEW) : facts;
    return (
        <>
            <dl className="release-soup-facts" style={{ fontSize: FONT.xs, color: COLOR.muted }}>{shown.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
            {folds && (
                <button type="button" className="release-soup-fold" aria-expanded={open} aria-label={`${open ? 'Fewer' : `${hidden} more`} facts: ${of}`} onClick={() => setOpen(o => !o)}>
                    <ChevronIcon expanded={open} />{open ? 'Fewer facts' : `${hidden} more facts`}
                </button>
            )}
        </>
    );
}

function Names({ links, noun, of, fold = links.length > FOLD_OVER }: { links: SoupLink[]; noun: string; of: string; fold?: boolean }) {
    const [open, setOpen] = useState(false);
    if (links.length === 0) return <>—</>;
    const list = <ul className="release-soup-names">{links.map(link => <li key={link.id}>{link.name}</li>)}</ul>;
    if (!fold) return list;
    return (
        <>
            <button type="button" className="release-soup-fold" aria-expanded={open} aria-label={`${links.length} ${noun}: ${of}`} onClick={() => setOpen(o => !o)}>
                <ChevronIcon expanded={open} />{links.length} {noun}
            </button>
            {open && list}
        </>
    );
}

/** What uses an item in this system, then what uses it and is in no system yet. */
function Users({ links, unplaced, noun, of }: { links: SoupLink[]; unplaced: SoupLink[]; noun: string; of: string }) {
    if (unplaced.length === 0) return <Names links={links} noun={noun} of={of} />;
    return (
        <>
            {links.length > 0 && <Names links={links} noun={noun} of={of} />}
            <Names links={unplaced} noun="in no system" of={of} fold />
        </>
    );
}
