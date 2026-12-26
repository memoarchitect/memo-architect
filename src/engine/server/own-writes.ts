// ─── The writes of one page, by file ─────────────────────────────────────────
//
// A page quotes the source its model was compiled from. Until the rebuild after a write reaches the page, its next
// write quotes the source from before the first one. That is not an external change: the only thing between the two
// is the page's own write. A chain links the sources that only one page's writes separate, so such a write is
// accepted. Any other change to the file, by another program or another page, starts a new chain.
// ─────────────────────────────────────────────────────────────────────────────

interface Chain<Element> {
    client: unknown;
    /** The source the last write of the chain left. */
    head: string;
    /** Each earlier source, with what the model compiled from it held for the elements the chain wrote. */
    earlier: Map<string, Map<string, Element>>;
    written: Set<string>;
}

export class OwnWrites<Element> {
    private readonly chains = new Map<string, Chain<Element>>();

    /** Whether only this client's writes lie between the source it quotes and the current one. */
    follows(file: string, quoted: string, current: string, client: unknown): boolean {
        const chain = this.chains.get(file);
        return chain !== undefined && chain.client === client && chain.head === current && chain.earlier.has(quoted);
    }

    /** What the model compiled from `quoted` held for an element written since. */
    heldAt(file: string, quoted: string, id: string): Element | undefined {
        return this.chains.get(file)?.earlier.get(quoted)?.get(id);
    }

    /** Record a write that took a file from `before` to `after`, and the element it changed as `quoted` held it. */
    record(
        file: string, before: string, after: string, client: unknown,
        element?: { quoted: string; id: string; held: Element },
    ): void {
        if (after === before) return;
        const known = this.chains.get(file);
        const chain: Chain<Element> = known && known.client === client && known.head === before
            ? known : { client, head: before, earlier: new Map(), written: new Set() };
        if (!chain.earlier.has(before)) chain.earlier.set(before, new Map());
        if (element) {
            chain.written.add(element.id);
            const held = chain.earlier.get(element.quoted);
            if (held && !held.has(element.id)) held.set(element.id, element.held);
        }
        chain.head = after;
        this.chains.set(file, chain);
    }

    /** A model was published: a page now quotes these sources, and holds these elements. */
    published(sources: Readonly<Record<string, string>>, elements: Readonly<Record<string, Element>>): void {
        for (const [file, chain] of this.chains) {
            const held = chain.earlier.get(sources[file] ?? '');
            if (held) for (const id of chain.written) if (elements[id]) held.set(id, elements[id]);
        }
    }
}
