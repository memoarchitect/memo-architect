// ─── The Interfaces page: asking, and keeping the answer as a document ─────────
//
// The page asks one question of the model: what interfaces cross part A's boundary, or join part A and part B,
// optionally only on ports of some types. memo-tools answers it and writes the answer (`interfacesDocument`).
//
// Kept, the question is an interface control document: a DHF document (dhf/documents/<id>.md) with the person's
// own write-up around a ```memo-query``` block that says `select: interfaces`. The block holds the question, not a
// copy of the answer, so the document is read from the model each time it opens or is exported, in the app
// (Word, PDF, HTML, Markdown) or by `memo-architect export doc <id> -f <format>`. Any other document can hold the
// same block in any section.
//
// Pages saved before this, as dashboards with an `{{interfaces:…}}` directive, are still found and still render.

import {
    interfacesQueryBlock, parseInterfacesDirective, type InterfacesSection, portTypesPhrase, type DashboardDTO, type InterfacesQuery, type MemoModelDTO, type WorkspaceMembershipDTO, homeOfView,
} from '@engine/browser';
import type { DhfDoc } from '../store/model-store';

export type { InterfacesQuery };

/** The template id an interface control document carries, so the Documents explorer can tell it apart. */
export const INTERFACE_TEMPLATE = 'interfaces/icd';
/** The group the Documents explorer files them under. */
export const INTERFACE_GROUP = 'Interfaces';

const nameOf = (model: MemoModelDTO | null, id: string) => model?.elements[id]?.name ?? id;
/** The port types asked for as they read in a sentence ("Physical", "ROS Publisher or Ethernet connector"). */
const typesLabel = (model: MemoModelDTO | null, ports: string) => (model ? portTypesPhrase(model, ports) : ports);

/** The title a document gets by default. */
export function defaultInterfacesTitle(model: MemoModelDTO | null, query: InterfacesQuery): string {
    const on = query.ports ? ` (${typesLabel(model, query.ports)})` : '';
    return query.with
        ? `Interfaces between ${nameOf(model, query.of)} and ${nameOf(model, query.with)}${on}`
        : `Interfaces of ${nameOf(model, query.of)}${on}`;
}

/**
 * A new interface control document: the person's sections to write around the generated one. The headings are a
 * start, not a form: everything but the block is theirs to rewrite.
 */
export function interfaceDocumentContent(model: MemoModelDTO | null, query: InterfacesQuery, id: string, title: string): string {
    const clean = title.replace(/\n/g, ' ').trim();
    const what = query.with
        ? `the interfaces between **${nameOf(model, query.of)}** and **${nameOf(model, query.with)}**`
        : `the interfaces of **${nameOf(model, query.of)}**: what it is, its ports, what each carries, and the parts it connects to`;
    const on = query.ports ? `, those of type ${typesLabel(model, query.ports)}` : '';
    // One block per section, each under its own heading: the author can move, drop or write around any of them.
    const block = (sections: InterfacesSection[]) => interfacesQueryBlock(query, { sections });
    return `---
id: ${id}
title: ${clean}
template: ${INTERFACE_TEMPLATE}
---

# ${clean}

This document describes ${what}${on}. The sections below are read from the model each time it opens or is exported; the text around them is yours.

## Overview

${block(['overview'])}

*Add why ${nameOf(model, query.of)} matters, who owns it, and what is out of scope.*

## Ports

${block(['ports'])}

## Port descriptions

${block(['port-details'])}

## Connected parts

${block(['connected-parts'])}

## Characteristics

${block(['characteristics'])}

## Gaps in the model

${block(['gaps'])}

## Notes

*Referenced documents, constraints, timing, error handling and safety considerations.*
`;
}

/** The question the first `select: interfaces` block (or `{{interfaces:…}}` directive) in a text asks, if any. */
export function interfacesQueryIn(content: string): InterfacesQuery | null {
    for (const block of content.matchAll(/```memo-query\r?\n([\s\S]*?)```/g)) {
        const lines = block[1].split('\n').map(line => line.trim());
        const get = (key: string) => lines.find(line => line.startsWith(`${key}:`))?.slice(key.length + 1).trim().replace(/^['"]|['"]$/g, '') ?? '';
        if (get('select') !== 'interfaces' || !get('of')) continue;
        return { of: get('of'), ...(get('with') ? { with: get('with') } : {}), ...(get('ports') ? { ports: get('ports') } : {}) };
    }
    const directive = /\{\{interfaces:([^}]+)\}\}/.exec(content)?.[1];
    return directive ? parseInterfacesDirective(directive) : null;
}

/** A kept question: an interface document, or a dashboard saved before documents held them. */
export type SavedInterfaces =
    | { source: 'document'; doc: DhfDoc; query: InterfacesQuery }
    | { source: 'dashboard'; dashboard: DashboardDTO; query: InterfacesQuery };

/**
 * The system a kept question is listed under: the one its document names, else that of the parts it asks about. An
 * interface between two systems is the system of systems'.
 */
export function interfaceHome(page: SavedInterfaces, membership: WorkspaceMembershipDTO | undefined): string | undefined {
    if (page.source === 'document' && page.doc.systemId) return page.doc.systemId;
    return homeOfView({ elementIds: [page.query.of, ...(page.query.with ? [page.query.with] : [])] }, membership);
}

/** The documents that are interface documents: their template says so, or they ask an interfaces question. */
export function interfaceDocuments(docs: readonly DhfDoc[]): SavedInterfaces[] {
    const found: SavedInterfaces[] = [];
    for (const doc of docs) {
        const query = interfacesQueryIn(doc.content);
        if (query && (doc.templateId === INTERFACE_TEMPLATE || doc.group === INTERFACE_GROUP)) found.push({ source: 'document', doc, query });
    }
    return found;
}

/** The dashboards that are an interfaces page, found by their directive. */
export function savedInterfaces(dashboards: readonly DashboardDTO[]): SavedInterfaces[] {
    const found: SavedInterfaces[] = [];
    for (const dashboard of dashboards) {
        const query = interfacesQueryIn(dashboard.content);
        if (query) found.push({ source: 'dashboard', dashboard, query });
    }
    return found;
}

/** The port types a question names, in one order: `A, B` and `B, A` ask the same. */
const portTypes = (ports?: string) => (ports ?? '').split(',').map(type => type.trim()).filter(Boolean).sort().join(',');

/** Whether two questions are the same. */
export function sameQuery(x: InterfacesQuery, y: InterfacesQuery): boolean {
    return x.of === y.of && (x.with ?? '') === (y.with ?? '') && portTypes(x.ports) === portTypes(y.ports);
}

/**
 * The system an interface document about a part is filed under, as the Documents explorer files a design history
 * file: the narrowest system (or system of systems) holding the part, never a virtual system, which groups parts
 * by reference and is no device's DHF. None when no system holds it; the document is then project-wide.
 */
export function documentSystemFor(model: MemoModelDTO | null, part: string): string | undefined {
    const membership = model?.workspaceMembership;
    if (!membership) return undefined;
    const real = new Map(membership.workspaces.filter(w => w.scope !== 'virtual').map(w => [w.root, w]));
    const holding = (membership.membership[part] ?? []).filter(root => real.has(root));
    // A holder that is the parent of another holder is broader than it.
    return holding.find(root => !holding.some(other => other !== root && real.get(other)?.parents?.includes(root)));
}

/** The next free id for an interface document under the project's numbering prefix: `DOC-ICD-001`. */
export function nextInterfaceDocumentId(docs: readonly DhfDoc[], prefix: string): string {
    const stem = `${prefix || 'DOC'}-ICD-`;
    const used = new Set(docs.map(d => d.id));
    for (let n = 1; ; n++) {
        const id = `${stem}${String(n).padStart(3, '0')}`;
        if (!used.has(id)) return id;
    }
}
