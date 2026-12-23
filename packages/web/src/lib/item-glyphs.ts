// ─── The icon of an item of the app ──────────────────────────────────────────
//
// One icon per page and tool, as an outline path (`Glyph`), so the app menu, Home and search show the same one.
// Its colour is lib/item-colors.ts.
// ─────────────────────────────────────────────────────────────────────────────

const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const DSM = `M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 3v18M15 3v18M3 9h18M3 15h18${dot(12, 6, 0.6)}${dot(18, 12, 0.6)}`;
const REVIEW = `M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z${dot(12, 12, 3)}`;
const SUSPECT = 'M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3ZM12 9v4M12 17h.01';
const PROJECTS = `${dot(18, 18, 3)}${dot(6, 6, 3)}M13 6h3a2 2 0 0 1 2 2v7M6 9v12`;

/** By the menu's id, and by the navigation's where it differs. */
export const ITEM_GLYPHS = {
    traceability: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
    review: REVIEW,
    'review-dashboard': REVIEW,
    statistics: 'M18 20V10M12 20V4M6 20v-6',
    suspect: SUSPECT,
    'suspect-links': SUSPECT,
    interfaces: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    releases: `M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z${dot(7, 7, 0.8)}`,
    projects: PROJECTS,
    change: PROJECTS,
    dsm: DSM,
    ontology: `${dot(12, 5, 2.5)}${dot(5, 19, 2.5)}${dot(19, 19, 2.5)}M12 7.5 6.5 16.5M12 7.5l5.5 9M7.5 19h9`,
} as const satisfies Record<string, string>;
