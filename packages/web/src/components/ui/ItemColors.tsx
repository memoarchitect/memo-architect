// The part of a page that shows another item than the page itself, such as the Books shelf on Home: its tiles, covers
// and pictures take that item's colours (lib/item-colors.ts). It adds no box of its own.

import type { ReactNode } from 'react';
import { itemTones, type ItemFamily } from '../../lib/item-colors';

export function ItemColors({ of, children }: { of: ItemFamily | (string & {}); children: ReactNode }) {
    return <div style={{ display: 'contents', ...itemTones(of) }}>{children}</div>;
}
