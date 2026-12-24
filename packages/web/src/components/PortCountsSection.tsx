// The hardware ports of a part, counted by the technology their type says, and the speed of the links between them.
// The engine's readings (`portCounts`, `linkSpeeds`) say what is counted and what a link can run at; this draws them.
// Opening a number lists the ports it counts, so the ones with no type stated can be found and typed.

import { useMemo, useState } from 'react';
import { linkSpeeds, portCounts, type CountedPort, type LinkEndSpeed, type LinkSpeed, type MemoModelDTO, type PortTypeCount } from '@engine/browser';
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
    const end = ({ portId, partId, typeLabel, maximum }: LinkEndSpeed) => (
        <><div>{name(partId)}, {typeLabel ?? 'type not stated'}</div><small>{name(portId)}{maximum && `, up to ${maximum}`}</small></>
    );
    const linkColumns: SheetColumn<LinkSpeed>[] = [
        { id: 'link', label: 'Link', value: link => link.name },
        { id: 'from', label: 'From', value: link => name(link.from.partId), render: link => end(link.from) },
        { id: 'to', label: 'To', value: link => name(link.to.partId), render: link => end(link.to) },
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
            {links.length > 0 && (
                <PageSection title="Links and speed" note={other ? `Between ${name(part)} and ${name(other)}` : `${links.length} ${links.length === 1 ? 'link' : 'links'}`}
                    action={links.length > SHOWN_LINKS && <button type="button" className="ui-pill" onClick={() => setAllLinks(all => !all)}>{allLinks ? 'Show fewer' : `Show all ${links.length}`}</button>}>
                    <DataSheet label="Links and speed" columns={linkColumns} rows={allLinks ? links : links.slice(0, SHOWN_LINKS)} rowId={link => link.id} />
                </PageSection>
            )}
        </>
    );
}
