// The hardware ports of a part, counted by the technology their type says, the speed of the links between them, and
// how fast two parts can communicate over every path of links between them.
// The engine's readings (`portCounts`, `linkSpeeds`, `linkPaths`) say what is counted and what a link can run at; this draws them.
// Opening a number lists the ports it counts, so the ones with no type stated can be found and typed.

import { useMemo, useState } from 'react';
import { linkPaths, linkSpeeds, portCounts, type CountedPort, type LinkEndSpeed, type LinkPath, type LinkSpeed, type MemoModelDTO, type PathLink, type PortTypeCount } from '@engine/browser';
import { DataSheet, KpiStrip, type SheetColumn } from './ui-core';
import { PageSection } from './ui/PageFrame';
import { STAT_COLOR } from '../styles/tokens';

/** The links shown before the reader asks for the rest. */
const SHOWN_LINKS = 25;

/** "2 USB, 2 Ethernet, 1 not stated" */
const breakdown = (types: readonly PortTypeCount[]) =>
    types.map(({ type, label, count }) => `${count} ${type ? label : 'not stated'}`).join(', ');

const runsAt = (link: LinkSpeed) => link.rate ?? (link.digital === false ? 'Not digital' : 'Not stated');
const limitOf = (link: LinkSpeed) => {
    if (link.digital === false) return 'Not digital';
    if (!link.limit) return 'Not stated';
    return link.limitFromOneEnd ? `${link.limit} or less` : link.limit;
};

const names = (list: readonly string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? '');

/** "115200 bit/s, set by Service line" */
function pathSpeed({ speed, basis, noFasterThan, links }: LinkPath): string {
    if (speed) return `${speed}${basis === 'ports' ? ' at most' : ''}, set by ${names(links.filter(link => link.slowest).map(link => link.name))}`;
    const unknown = links.filter(link => !link.speed).map(link => link.name);
    return `Not known: no speed is stated for ${names(unknown)}${noFasterThan ? `. The other links allow ${noFasterThan} at most` : ''}`;
}
const basisOf = (link: PathLink) => (link.basis === 'stated' ? 'Stated on the link' : link.basis === 'ports' ? `Most its ${link.limitFromOneEnd ? 'one stated port allows' : 'ports allow'}` : 'Not stated');

/** The ends of a link: the part and the port's type, over the port and the most it can carry. */
const linkEnd = (name: (id: string) => string, { portId, partId, typeLabel, maximum }: LinkEndSpeed) => (
    <><div>{name(partId)}, {typeLabel ?? 'type not stated'}</div><small>{name(portId)}{maximum && `, up to ${maximum}`}</small></>
);

function PathsSection({ model, part, other, name }: { model: MemoModelDTO; part: string; other: string; name: (id: string) => string }) {
    const found = useMemo(() => linkPaths(model, part, other), [model, part, other]);
    if (!found) return null;
    const { paths, gaps, more } = found;
    const columns: SheetColumn<PathLink>[] = [
        { id: 'link', label: 'Link', sortable: false, value: link => link.name, render: link => <>{link.name}{link.flowOnly && <div><small>A flow; no link is modelled</small></div>}</> },
        { id: 'from', label: 'From', sortable: false, value: link => name(link.from.partId), render: link => linkEnd(name, link.from) },
        { id: 'to', label: 'To', sortable: false, value: link => name(link.to.partId), render: link => linkEnd(name, link.to) },
        { id: 'speed', label: 'Speed', sortable: false, value: link => link.speed ?? 'Not known', render: link => (link.slowest ? <strong>{link.speed}</strong> : link.speed ?? 'Not known') },
        { id: 'basis', label: 'Where it comes from', sortable: false, value: basisOf },
    ];
    return (
        <PageSection title={`Speed from ${name(part)} to ${name(other)}`} note={paths.length > 1 ? `${more ? 'The first ' : ''}${paths.length} paths` : undefined}>
            {paths.map((path, at) => (
                <div key={path.links.map(link => link.id).join(' ')} style={{ marginBottom: 18 }}>
                    <p style={{ marginBottom: 10 }}>
                        <strong>{pathSpeed(path)}.</strong>
                        {path.through.length > 0 && ` Through ${names(path.through.map(name))}.`}
                        {path.oneWay && ` One way, from ${name(path.oneWay === 'there' ? part : other)} to ${name(path.oneWay === 'there' ? other : part)}.`}
                    </p>
                    <DataSheet label={`Path ${at + 1}`} columns={columns} rows={path.links} rowId={link => `${link.id} ${link.from.partId}`} />
                </div>
            ))}
            {paths.length === 0 && (
                <p role="status">{gaps.length > 0
                    ? `Not known. The links go through ${names(gaps.map(name))}, but the model does not say that ${gaps.length > 1 ? 'they pass' : 'it passes'} messages on. A flow between two ports of the device says so.`
                    : 'No digital links in the model lead from one to the other.'}</p>
            )}
        </PageSection>
    );
}

export function PortCountsSection({ model, part, other, onOpen }: {
    model: MemoModelDTO;
    part: string;
    /** With a second part, only the links between the two. */
    other?: string;
    onOpen: (elementId: string) => void;
}) {
    const counts = useMemo(() => portCounts(model, part), [model, part]);
    const links = useMemo(() => linkSpeeds(model, part, other), [model, part, other]);
    const [chosen, setChosen] = useState<string>();
    const [allLinks, setAllLinks] = useState(false);
    if (!counts || (counts.total === 0 && links.length === 0)) return null;

    const name = (id: string) => model.elements[id]?.name ?? id;
    const listed = counts.types.find(({ type }) => type === chosen);
    const portColumns: SheetColumn<CountedPort>[] = [
        { id: 'port', label: 'Port', value: port => name(port.portId) },
        { id: 'part', label: 'On', value: port => name(port.partId) },
        { id: 'type', label: listed?.type ? 'Type' : 'What crosses it', value: port => port.label ?? 'Not stated' },
    ];
    const linkColumns: SheetColumn<LinkSpeed>[] = [
        { id: 'link', label: 'Link', value: link => link.name },
        { id: 'from', label: 'From', value: link => name(link.from.partId), render: link => linkEnd(name, link.from) },
        { id: 'to', label: 'To', value: link => name(link.to.partId), render: link => linkEnd(name, link.to) },
        { id: 'rate', label: 'Runs at', value: runsAt, render: link => link.tooFast ? <span style={{ color: STAT_COLOR.bad }}>{link.rate}, faster than its ports allow</span> : runsAt(link) },
        { id: 'limit', label: 'Most it can run at', value: limitOf },
    ];

    return (
        <>
            {counts.total > 0 && (
                <PageSection title={`Hardware ports by type: ${counts.total}`} note={`On ${name(part)} and the parts in it. Choose a number to list its ports.`}>
                    <KpiStrip label="Hardware ports by type" selected={chosen} onOpen={type => setChosen(now => now === type ? undefined : type)}
                        items={counts.types.map(({ type, label, count, within }) => ({ id: type, label: type ? label : 'Type not stated', value: count, note: breakdown(within) || undefined }))} />
                    {listed && (
                        <DataSheet label={`${listed.type ? listed.label : 'Type not stated'}: ports`} columns={portColumns} rowId={port => `${port.partId} ${port.portId}`}
                            rows={counts.ports.filter(({ type }) => type === chosen)} onOpen={port => onOpen(port.portId)} />
                    )}
                </PageSection>
            )}
            {other && <PathsSection model={model} part={part} other={other} name={name} />}
            {links.length > 0 && (
                <PageSection title="Links and speed" note={other ? `Between ${name(part)} and ${name(other)}` : `${links.length} ${links.length === 1 ? 'link' : 'links'}`}
                    action={links.length > SHOWN_LINKS && <button type="button" className="ui-pill" onClick={() => setAllLinks(all => !all)}>{allLinks ? 'Show fewer' : `Show all ${links.length}`}</button>}>
                    <DataSheet label="Links and speed" columns={linkColumns} rows={allLinks ? links : links.slice(0, SHOWN_LINKS)} rowId={link => link.id} />
                </PageSection>
            )}
        </>
    );
}
