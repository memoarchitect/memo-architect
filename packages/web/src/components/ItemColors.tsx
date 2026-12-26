// The part of a page that shows another item than the page itself, such as the Books shelf on Home: its tiles, covers
// and pictures take that item's colour (lib/item-colors.ts). It adds no box of its own.

import type { ReactNode } from 'react';
import { itemStyle, type ItemGroup } from '../lib/item-colors';

export function ItemColors({ of, children }: { of: ItemGroup | (string & {}); children: ReactNode }) {
    return <div style={{ display: 'contents', ...itemStyle(of) }}>{children}</div>;
}
