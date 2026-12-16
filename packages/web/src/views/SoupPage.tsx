// ─── SOUP ────────────────────────────────────────────────────────────────────
//
// All SOUP of the project on one page: four lists over the same links, one system filter and one search. A name opens its
// properties beside the list, so nothing here leads to another page. Computed in lib/soup-page.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo, useState, type ReactNode } from 'react';
import { useModelStore, type ActiveView } from '../store/model-store';
import { useNavigation } from '../navigation/use-navigation';
import { useSystemChoices } from '../store/system-choices';
import { SearchField, Segmented } from '../components/ui/Controls';
import { SystemSelect } from '../components/ui/SystemSelect';
import { attributeLabel } from '../lib/ontology-labels';
import { NO_SYSTEM } from '../lib/system-filter';
import { DEFAULT_SOUP_COLUMNS, filterSoupPage, soupPage, type SoupEntry, type SoupPage as Page, type SoupRequirement } from '../lib/soup-page';
import type { SoupLink } from '../lib/soup-view';
import { COLOR } from '../styles/tokens';
import './design-history.css';
import './soup-page.css';

type SoupTab = NonNullable<Extract<ActiveView, { type: 'soup' }>['tab']>;
const TABS: readonly { value: SoupTab; label: string; title: string }[] = [
    { value: 'list', label: 'Master list', title: 'Every SOUP and its versions' },
    { value: 'systems', label: 'Systems', title: 'The SOUP of each system' },
    { value: 'requirements', label: 'SOUP → Requirements', title: 'The requirements, tests and evidence of each SOUP' },
    { value: 'by-requirement', label: 'Requirements → SOUP', title: 'The SOUP, tests and evidence of each requirement' },
];

export function SoupPage({ tab = 'list' }: { tab?: SoupTab }) {
    const model = useModelStore(s => s.model);
    const system = useModelStore(s => s.tableSystem);
    const setSystem = useModelStore(s => s.setTableSystem);
    const columns = useModelStore(s => s.soupColumns) ?? DEFAULT_SOUP_COLUMNS;
    const workspaces = useSystemChoices();
    const { show } = useNavigation();
    const [search, setSearch] = useState('');
    const all = useMemo(() => (model ? soupPage(model, columns) : null), [model, columns]);
    const page = useMemo(() => (all ? filterSoupPage(all, system, search) : null), [all, system, search]);
    if (!all || !page) return <div style={{ padding: 40, color: COLOR.muted }}>Loading the model…</div>;

    const used = new Set(all.systems.map(one => one.id));
    const choices = workspaces.filter((line, at) => (used.has(line.value) || line.value === system) && workspaces.findIndex(other => other.value === line.value) === at)
        .map(line => ({ ...line, depth: 0 }));
    const rows = { list: page.entries, systems: page.systems, requirements: page.entries, 'by-requirement': page.requirements }[tab];
    return (
        <div data-testid="soup-page" style={{ flex: 1, overflow: 'auto', padding: '28px 40px', color: COLOR.primary, minHeight: 0 }}>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: '0 0 14px' }}>SOUP</h1>
            <Segmented label="What to show" options={TABS} value={tab} onChange={next => show({ type: 'soup', ...(next === 'list' ? {} : { tab: next }) })} />
            <div className="soup-filter">
                <SystemSelect label="System" choices={choices} value={system ?? ''} onChange={next => setSystem(next || null)}
                    leading={[{ value: '', label: 'All systems' }, { value: NO_SYSTEM, label: 'Not used by a system' }]} />
                <div className="soup-search"><SearchField value={search} onChange={setSearch} placeholder={tab === 'by-requirement' ? 'Find a requirement or SOUP' : 'Find SOUP'} /></div>
            </div>
            {all.entries.length === 0 ? <p className="dh-muted">The model has no SOUP yet.</p>
                : rows.length === 0 ? <p className="dh-muted">Nothing here matches the system and the search.</p>
                : tab === 'list' ? <MasterList entries={page.entries} columns={columns} />
                : tab === 'systems' ? <Systems systems={page.systems} />
                : tab === 'requirements' ? <SoupToRequirements entries={page.entries} />
                : <RequirementsToSoup requirements={page.requirements} />}
        </div>
    );
}

/** A name that opens the element's properties beside the list. */
function Open({ to, strong }: { to: SoupLink; strong?: boolean }) {
    const inspect = useModelStore(s => s.inspectElement);
    return <button type="button" className={strong ? 'soup-open soup-open--strong' : 'soup-open'} title="Show its properties" onClick={() => inspect(to.id)}>{to.name}</button>;
}
const Muted = ({ children }: { children: ReactNode }) => <span className="soup-muted">{children}</span>;
const Lines = ({ of, none }: { of: readonly ReactNode[]; none: string }) => (of.length === 0 ? <Muted>{none}</Muted> : <>{of.map((line, at) => <div key={at}>{line}</div>)}</>);

function Table({ heads, children }: { heads: readonly string[]; children: ReactNode }) {
    return <table className="dh-table soup-table"><thead><tr>{heads.map(head => <th key={head}>{head}</th>)}</tr></thead><tbody>{children}</tbody></table>;
}

function MasterList({ entries, columns }: { entries: SoupEntry[]; columns: readonly string[] }) {
    return (
        <Table heads={['SOUP', 'Version', 'In release', ...columns.map(attributeLabel), 'Used by']}>
            {entries.flatMap(entry => {
                const versions = entry.versions.length > 0 ? entry.versions : [undefined];
                return versions.map((version, at) => (
                    <tr key={`${entry.id} ${version?.id}`} data-testid="soup-entry" className={at > 0 ? 'soup-more' : undefined}>
                        {at === 0 && <td rowSpan={versions.length}><Open to={entry} strong />{entry.description && <div className="soup-muted soup-text">{entry.description}</div>}</td>}
                        <td>{version ? <Open to={{ id: version.id, name: version.revision }} /> : <Muted>No version</Muted>}</td>
                        <td>{version && <Lines of={version.releases.map(release => release.name)} none="—" />}</td>
                        {at === 0 && entry.values.map((value, column) => <td key={columns[column]} rowSpan={versions.length}>{value || <Muted>—</Muted>}</td>)}
                        {at === 0 && <td rowSpan={versions.length}><Lines of={entry.systems.map(system => system.name)} none="Not used by a system" /></td>}
                    </tr>
                ));
            })}
        </Table>
    );
}

function Systems({ systems }: { systems: Page['systems'] }) {
    return (
        <Table heads={['System', 'SOUP', 'Version in its release', 'Software that uses it']}>
            {systems.flatMap(system => system.soup.map(({ entry, versions, software }, at) => (
                <tr key={`${system.id} ${entry.id}`} data-testid="soup-system" className={at > 0 ? 'soup-more' : undefined}>
                    {at === 0 && <td rowSpan={system.soup.length}><Open to={system} strong /></td>}
                    <td><Open to={entry} /></td>
                    <td><Lines of={versions.map(version => version.revision)} none="Not in a release" /></td>
                    <td><Lines of={software.map(one => one.name)} none="—" /></td>
                </tr>
            )))}
        </Table>
    );
}

/** A requirement's tests with their evidence, one row each, after the cells that come before them. */
function testRows(key: string, requirement: SoupRequirement | undefined, before: (rowSpan: number) => ReactNode, starts: boolean) {
    const tests = requirement && requirement.tests.length > 0 ? requirement.tests : [undefined];
    return tests.map((test, at) => (
        <tr key={`${key} ${test?.id}`} data-testid="soup-trace" className={at > 0 || !starts ? 'soup-more' : undefined}>
            {at === 0 && before(tests.length)}
            <td>{test ? <Open to={test} /> : requirement && <Muted>No test</Muted>}</td>
            <td>{test && <Lines none="No evidence" of={test.evidence.map(run => <><Open to={run} /><div className="soup-muted">{[run.verdict || 'no verdict', run.version && `version ${run.version}`].filter(Boolean).join(' · ')}</div></>)} />}</td>
        </tr>
    ));
}
const Requirement = ({ of }: { of: SoupRequirement }) => <>{of.ref && <Muted>{of.ref} </Muted>}<Open to={of} /></>;
const rowsOf = (requirement: SoupRequirement) => Math.max(1, requirement.tests.length);

function SoupToRequirements({ entries }: { entries: SoupEntry[] }) {
    return (
        <Table heads={['SOUP', 'Requirement', 'Test', 'Evidence']}>
            {entries.flatMap(entry => {
                const span = Math.max(1, entry.requirements.reduce((sum, one) => sum + rowsOf(one), 0));
                const name = <td rowSpan={span}><Open to={entry} strong /></td>;
                if (entry.requirements.length === 0) return testRows(entry.id, undefined, () => <>{name}<td><Muted>No requirement</Muted></td></>, true);
                return entry.requirements.flatMap((one, at) => testRows(`${entry.id} ${one.id}`, one, rowSpan => <>{at === 0 && name}<td rowSpan={rowSpan}><Requirement of={one} /></td></>, at === 0));
            })}
        </Table>
    );
}

function RequirementsToSoup({ requirements }: { requirements: SoupRequirement[] }) {
    return (
        <Table heads={['Requirement', 'SOUP', 'Test', 'Evidence']}>
            {requirements.flatMap(one => testRows(one.id, one, rowSpan => <>
                <td rowSpan={rowSpan}><Requirement of={one} />{one.text && <div className="soup-muted soup-text">{one.text}</div>}</td>
                <td rowSpan={rowSpan}><Lines of={one.soup.map(soup => <Open to={soup} />)} none="—" /></td>
            </>, true))}
        </Table>
    );
}
