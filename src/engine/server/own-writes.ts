// ─── The writes of one page, by file ─────────────────────────────────────────
//
// A page quotes the source its model was compiled from. Until the rebuild after a write reaches the page, its next
// write quotes the source from before the first one. That is not an external change: the only thing between the two
// is the page's own write. A chain links the sources that only one page's writes separate, so such a write is
// accepted. Any other change to the file, by another program or another page, starts a new chain.
// ─────────────────────────────────────────────────────────────────────────────

interface Chain {
    client: unknown;
    /** The source the last write of the chain left. */
    head: string;
    /** The sources before it. */
    earlier: Set<string>;
}

export class OwnWrites {
    private readonly chains = new Map<string, Chain>();

    /** Whether only this client's writes lie between the source it quotes and the current one. */
    follows(file: string, quoted: string, current: string, client: unknown): boolean {
        const chain = this.chains.get(file);
        return chain !== undefined && chain.client === client && chain.head === current && chain.earlier.has(quoted);
    }

    /** Record a write that took a file from `before` to `after`. */
    record(file: string, before: string, after: string, client: unknown): void {
        if (after === before) return;
        const known = this.chains.get(file);
        const chain: Chain = known && known.client === client && known.head === before
            ? known : { client, head: before, earlier: new Set() };
        chain.earlier.add(before);
        chain.head = after;
        this.chains.set(file, chain);
    }
}
