// The name of the place the page is, as the menu gives it (nav-sections.ts, placeOf). A page's explorer is titled with
// it, so the menu, the page's name bar and the panel all say the same thing; `fallback` is for a page the menu lacks.

import { useModelStore } from '../store/model-store';
import { placeOf } from './nav-sections';

export function usePlaceName(fallback: string): string {
    const activeView = useModelStore(s => s.activeView);
    const activeMode = useModelStore(s => s.activeMode);
    return placeOf(activeView, activeMode)?.label ?? fallback;
}
