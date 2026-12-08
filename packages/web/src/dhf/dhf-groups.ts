// ─── DHF Document Categories ──────────────────────────────────────────────────
//
// The built-in document categories and their MEMO templates, derived from the
// frontmatter of the templates the ontology ships (`category:`, `title:`,
// `standard:`). Shared by the DHF explorer (grouping, colors) and the New
// Document wizard. Users can also file documents under a custom category or
// add category frontmatter to project templates under `dhf/templates/`.
// ─────────────────────────────────────────────────────────────────────────────

import type { DhfRepoTemplateInfo } from '@memoarchitect/tools/browser';
import { listBuiltInTemplates } from './built-in-templates';

export interface DhfTemplate {
    id: string;
    title: string;
    prefix: string;
    /** Short standard designation, e.g. "IEC 62304" or "ISO 14971" */
    standard?: string;
}

export interface DhfGroup {
    id: string;
    label: string;
    color: string;
    templates: DhfTemplate[];
}

export interface WizardCategory {
    id: string;
    label: string;
    color: string;
    builtInGroup: DhfGroup | null;
    memoTemplates: DhfTemplate[];
    projectTemplates: DhfRepoTemplateInfo[];
}

/**
 * Category id for user-defined categories that don't fit the built-in groups.
 * Documents created under earlier labels (such as standard names) land here
 * rather than disappearing: the explorer lists any unrecognized group label
 * as a custom category.
 */
export const OTHER_GROUP_ID = 'other';
export const OTHER_GROUP_COLOR = '#6B7280';

const CATEGORY_ORDER: readonly string[] = [
    'Project Management & Planning',
    'Needs & Requirements',
    'Architecture & Design',
    'Risk & Safety',
    'Verification & Validation',
    'Cybersecurity & Post-Market',
    'Regulatory & Compliance',
];

// A fixed palette indexed by a hash of the category id, so a group keeps its
// color when a sibling is added or removed.
const PALETTE = [
    '#dc2626', '#2563eb', '#7c3aed', '#0891b2',
    '#0d9488', '#4f46e5', '#059669', '#b45309', '#d97706',
];

function slugifyCategory(label: string): string {
    return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'category';
}

function colorFor(id: string): string {
    let hash = 0;
    for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
    return PALETTE[hash % PALETTE.length];
}

function shortStandard(designation: string | undefined): string | undefined {
    if (!designation) return undefined;
    return designation.split(':')[0].trim() || undefined;
}

function fallbackCategoryForDirectory(directory: string): string {
    return directory
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
}

function categoryOrderRank(label: string): number {
    const idx = CATEGORY_ORDER.indexOf(label);
    return idx === -1 ? CATEGORY_ORDER.length : idx;
}

/**
 * Derive a document ID prefix from a title, e.g.
 * "Clinical Evaluation Report" → "CER", "Notes" → "NOT".
 */
export function prefixFromTitle(title: string): string {
    const words = title.split(/[^a-zA-Z0-9]+/).filter(Boolean);
    if (words.length >= 2) return words.slice(0, 4).map(w => w[0].toUpperCase()).join('');
    if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
    return 'DOC';
}

function buildGroups(): DhfGroup[] {
    const byCategory = new Map<string, DhfTemplate[]>();

    for (const t of listBuiltInTemplates()) {
        const category = t.category?.trim() || fallbackCategoryForDirectory(t.directory);
        let bucket = byCategory.get(category);
        if (!bucket) {
            bucket = [];
            byCategory.set(category, bucket);
        }
        const title = t.title ?? t.id.slice(t.id.indexOf('/') + 1);
        bucket.push({
            id: t.id,
            title,
            prefix: prefixFromTitle(title),
            standard: shortStandard(t.standard),
        });
    }

    return [...byCategory.entries()]
        .sort(([a], [b]) => {
            const rankDiff = categoryOrderRank(a) - categoryOrderRank(b);
            return rankDiff !== 0 ? rankDiff : a.localeCompare(b);
        })
        .map(([label, templates]) => {
            const id = slugifyCategory(label);
            return {
                id,
                label,
                color: colorFor(id),
                templates: templates.sort((a, b) => a.title.localeCompare(b.title)),
            };
        });
}

export const DHF_GROUPS: DhfGroup[] = buildGroups();

/**
 * Build wizard categories combining MEMO categories and any custom categories
 * declared in `dhf/templates/*.md` frontmatter.
 *
 * When `showMemoTemplates` is false, only categories that hold at least one
 * project template are returned (built-in MEMO-only categories are omitted).
 */
export function buildCategoriesForWizard(
    repoTemplates: readonly DhfRepoTemplateInfo[],
    showMemoTemplates: boolean,
): WizardCategory[] {
    const builtInByLabel = new Map<string, DhfGroup>();
    for (const g of DHF_GROUPS) builtInByLabel.set(g.label.toLowerCase(), g);

    const byLabel = new Map<string, WizardCategory>();
    const builtInCategories: WizardCategory[] = [];
    const customCategories: WizardCategory[] = [];
    let uncategorized: WizardCategory | null = null;

    if (showMemoTemplates) {
        for (const g of DHF_GROUPS) {
            const entry: WizardCategory = {
                id: g.id,
                label: g.label,
                color: g.color,
                builtInGroup: g,
                memoTemplates: g.templates,
                projectTemplates: [],
            };
            builtInCategories.push(entry);
            byLabel.set(g.label.toLowerCase(), entry);
        }
    }

    for (const rt of repoTemplates) {
        const catLabel = rt.category?.trim();
        if (!catLabel) {
            if (!uncategorized) {
                uncategorized = {
                    id: 'uncategorized',
                    label: 'Uncategorized',
                    color: OTHER_GROUP_COLOR,
                    builtInGroup: null,
                    memoTemplates: [],
                    projectTemplates: [],
                };
            }
            uncategorized.projectTemplates.push(rt);
            continue;
        }
        const key = catLabel.toLowerCase();
        let entry = byLabel.get(key);
        if (!entry) {
            const builtIn = builtInByLabel.get(key);
            if (builtIn) {
                entry = {
                    id: builtIn.id,
                    label: builtIn.label,
                    color: builtIn.color,
                    builtInGroup: builtIn,
                    memoTemplates: showMemoTemplates ? builtIn.templates : [],
                    projectTemplates: [],
                };
                builtInCategories.push(entry);
            } else {
                const id = slugifyCategory(catLabel);
                entry = {
                    id,
                    label: catLabel,
                    color: colorFor(id),
                    builtInGroup: null,
                    memoTemplates: [],
                    projectTemplates: [],
                };
                customCategories.push(entry);
            }
            byLabel.set(key, entry);
        }
        entry.projectTemplates.push(rt);
    }

    customCategories.sort((a, b) => a.label.localeCompare(b.label));
    builtInCategories.sort((a, b) => {
        const rankDiff = categoryOrderRank(a.label) - categoryOrderRank(b.label);
        return rankDiff !== 0 ? rankDiff : a.label.localeCompare(b.label);
    });

    const combined = [
        ...customCategories,
        ...builtInCategories,
        ...(uncategorized ? [uncategorized] : []),
    ].filter(c => c.projectTemplates.length > 0 || c.memoTemplates.length > 0);

    for (const cat of combined) {
        cat.projectTemplates.sort((a, b) => a.title.localeCompare(b.title));
    }

    return combined;
}

/** Color for a group label, falling back to a hash color for custom categories */
export function groupColorForLabel(label: string): string {
    const match = DHF_GROUPS.find(g => g.label === label);
    if (match) return match.color;
    return label.trim() ? OTHER_GROUP_COLOR : OTHER_GROUP_COLOR;
}
