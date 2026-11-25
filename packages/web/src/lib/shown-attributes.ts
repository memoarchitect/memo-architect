import type { MemoElement } from '@memoarchitect/tools/browser';

/**
 * An element's attributes as a page lists them. A conjugated port's type reads `~Type`, as its declaration writes it:
 * the builder derives `usageType` from the declaration's type without the `~`, which is held on `portSpec`.
 */
export function shownAttributes(element: Pick<MemoElement, 'attributes' | 'portSpec'>): [string, string][] {
    const conjugated = element.portSpec?.isConjugated === true;
    return Object.entries(element.attributes ?? {}).map(([key, value]): [string, string] =>
        key === 'usageType' && conjugated && value && !value.startsWith('~') ? [key, `~${value}`] : [key, value]);
}
