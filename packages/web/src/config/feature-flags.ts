// ─── Feature flags ───────────────────────────────────────────────────────────
//
// The single registry of optional Architect surfaces. Nothing else in the web
// app decides on its own whether a feature is on: components ask
// `isFeatureEnabled(id)` and the answer comes from here.
//
// A person switches an experimental feature on in Settings (Features); that is
// saved with their other choices and is the normal way to get one. The CLI grant
// below remains for a developer who wants every one at once. A stable feature
// marked `canTurnOff` is on for everyone and a person may switch it off there
// (`featuresOff` in memo.user.yaml; a project may set that default for its team).
//
// Grants arrive from the CLI. `memo-architect --experimental` (and
// `memo-architect dev --experimental`, `build --experimental`) makes the server
// splice `window.__MEMO_FLAGS__` into index.html before the bundle runs, so the
// first paint already knows what to show — no flicker, no round trip.
//
// Adding a feature is a single entry below. The CLI needs no change: it grants
// the *stage*, and this registry decides which features that stage covers.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `stable` ships to everyone. `experimental` is off unless the CLI granted it —
 * for surfaces that are not ready to be part of the regulated workflow.
 */
export type FeatureStage = 'stable' | 'experimental';

export interface FeatureFlag {
    /** Stable id used by `isFeatureEnabled` and in the `--experimental` docs. */
    id: FeatureId;
    /** Human label, for the flag listing in `memo-architect features`. */
    label: string;
    /** Why the feature is gated. */
    description: string;
    stage: FeatureStage;
    /**
     * Works only against a running server (`memo-architect dev`), so it is hidden in a static viewer built
     * by `memo-architect build`, which has the model but nothing to answer a request.
     */
    needsServer?: boolean;
    /** A stable feature a person may switch off for themselves in Settings › Features. */
    canTurnOff?: boolean;
}

export type FeatureId = 'ai-tools' | 'ontology' | 'import' | 'model-tools' | 'analysis' | 'guide' | 'next-step' | 'custom-dashboards';

export const FEATURE_FLAGS: readonly FeatureFlag[] = [
    {
        id: 'ai-tools',
        label: 'AI Tools',
        description:
            'Model Assistant (model Q&A and proposed edits) and SysML Generator '
            + '(natural language → SysML v2). Nothing generated reaches a file until the engineer approves it.',
        stage: 'stable',
        needsServer: true,
        canTurnOff: true,
    },
    {
        id: 'ontology',
        label: 'Ontology Explorer',
        description: 'Direct ontology browsing is an advanced workbench surface and stays off in the default regulated workspace.',
        stage: 'experimental',
    },
    {
        id: 'import',
        label: 'Import',
        description: 'Model import is an advanced transformation surface and stays off in the default regulated workspace.',
        stage: 'experimental',
    },
    {
        id: 'model-tools',
        label: 'Model Tools',
        description: 'Matrices, diagnostics, review, and workflow tools are available together only in the experimental workbench.',
        stage: 'experimental',
    },
    {
        id: 'guide',
        label: 'Guided Pathways',
        description: 'Open the model’s method, its layer workbenches, and guidance for the next step.',
        stage: 'stable',
        canTurnOff: true,
    },
    {
        id: 'next-step',
        label: 'Next step',
        description: 'Guided Pathways asks one question at a time about one element, picked from what the model holds, starting with the use case chain.',
        stage: 'experimental',
    },
    {
        id: 'custom-dashboards',
        label: 'Custom Dashboards',
        description: 'Markdown dashboards with live embeds.',
        stage: 'stable',
        canTurnOff: true,
    },
    {
        id: 'analysis',
        label: 'Analysis & Jupyter',
        description: 'Analysis provides direct access to the user’s live local JupyterLab notebook workspace.',
        stage: 'stable',
    },
];

/** Grants injected by the CLI. Absent means "nothing beyond stable". */
export interface FeatureGrants {
    /** Set by `--experimental`; unlocks every `experimental` flag. */
    experimental?: boolean;
}

declare global {
    interface Window {
        __MEMO_FLAGS__?: FeatureGrants;
    }
}

/** A viewer built by `memo-architect build` carries its model inline and has no server behind it. */
export function isStaticViewer(): boolean {
    return typeof window !== 'undefined' && Boolean((window as { __MEMO_DATA__?: unknown }).__MEMO_DATA__);
}

function grants(): FeatureGrants {
    if (typeof window === 'undefined') return {};
    return window.__MEMO_FLAGS__ ?? {};
}

/**
 * Whether `id` is available in this session.
 *
 * Read at render time rather than cached at module load: a static viewer built
 * by `memo-architect build` inlines the grants ahead of the bundle, but tests
 * and stories set them per case.
 */
export function isFeatureEnabled(id: FeatureId): boolean {
    const flag = FEATURE_FLAGS.find(f => f.id === id);
    // An unregistered id is a typo, not a hidden feature — fail closed.
    if (!flag) return false;
    if (flag.needsServer && isStaticViewer()) return false;
    if (flag.stage === 'stable') return !(flag.canTurnOff && userFeaturesOff.has(id));
    return grants().experimental === true || userFeatures.has(id);
}

/**
 * The experimental features this person switched on in Settings. The store
 * keeps the saved list (memo.user.yaml) and passes it here when it changes, so
 * this module stays free of the store. Components that call `isFeatureEnabled`
 * also subscribe to the store's `features`, which is what re-renders them.
 */
let userFeatures: ReadonlySet<string> = new Set();
/** The stable features this person switched off. */
let userFeaturesOff: ReadonlySet<string> = new Set();
export function setUserFeatures(ids: readonly string[], off: readonly string[] = []): void {
    userFeatures = new Set(ids);
    userFeaturesOff = new Set(off);
}

/** True when the CLI granted every experimental feature, so Settings cannot switch them off. */
export function experimentalGrantedByCli(): boolean {
    return grants().experimental === true;
}

/** Every flag with its resolved state, for `memo-architect features` and diagnostics. */
export function featureFlagStatus(): { flag: FeatureFlag; enabled: boolean }[] {
    return FEATURE_FLAGS.map(flag => ({ flag, enabled: isFeatureEnabled(flag.id) }));
}
