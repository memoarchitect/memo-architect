import { componentFunctionWorkspace, createComponentFunction } from '../lib/functional-authoring';
import { Fragment, createContext, lazy, Suspense, useContext, useState, useMemo, useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { alertDialog, askConfirm, askText } from './AppDialogs';
import { groupParentPath, siblingGroups, waitForPackage } from '../lib/element-package';
import { kindParents } from '../analysis/kind-hierarchy';
import { ALLOCATION_LABELS, allocationFilter, isFlatMode, nextAllocationFilter, partitionsOf, sharedIds, type AllocationFilter, type ExplorerPartition } from '../lib/explorer-modes';
import { SystemNavigator } from './SystemNavigator';
import { GLOBAL_SYSTEM, groupBySystem } from '../lib/system-grouping';
import { useNavigate } from 'react-router-dom';
import {
    useModelStore,
    getElementsByLayer,
    getDiagramsForViewpoint,
    getRelationshipsForElement,
    type ExplorerTab,
    type DhfDoc,
    type PackageMutationResult,
    sameFavorite,
} from '../store/model-store';
import { FavoriteToggle, favoriteActionLabel, useIsFavorite } from './FavoriteToggle';
import { LAYER_LABELS, LAYER_ORDER, normalizeLayerId, DIAGRAM_TYPE_META, VIEW_KIND_META, viewNaming, resolveActionFlowDiagramType } from '../constants';
import { FONT, COLOR, ICON } from '../styles/tokens';
import { WorkingSetsPanel as WorkingSetsContent } from './WorkingSetsPanel';
import { confirmViewpointDelete, confirmBulkElementDelete, confirmDocumentDelete, confirmElementDelete, confirmPackageContentsDelete, confirmViewDelete } from './confirm-destructive';
import { OntologyBrowserTab } from './OntologyBrowserTab';
import { DashboardSidebar } from './DashboardSidebar';
import { ExplorerElementIdentity } from './ExplorerElementIdentity';
import { ExplorerCountBadge } from './ExplorerCountBadge';
import { isSysmlMetaclass, type FavoriteDTO, type OperationalLevel, type MemoElement, type DiagramDTO, type KindDefinitionDTO, type MemoModelDTO, type ViewpointDTO, type ViewKind } from '@memoarchitect/tools/browser';
import type { OntologyPackageInfo } from '../types/ontology';
import { getBuiltInTemplate } from '../dhf/built-in-templates';
import { DHF_GROUPS, groupColorForLabel } from '../dhf/dhf-groups';
import { NewDocumentWizard, type NewDocSpec } from '../dhf/NewDocumentWizard';
import { isFeatureEnabled } from '../config/feature-flags';
import { diagramUrl, elementUrl } from '../router';
import { buildOwnershipTest } from '../views/templates/composition-tree';
import { packageDashboardId, viewpointDashboardId } from '../dashboard/viewpoint-dashboard';
import { viewpointsVisibleToRole } from '../lib/role-viewpoints';
import { featureViewpoints } from '../lib/feature-viewpoints';
import { ExplorerSystemFilter, UNASSIGNED_SYSTEM } from './ExplorerSystemFilter';
import { buildPackageForest } from '../lib/explorer-package-forest';
import { matrixScreenOf } from '../lib/matrix-views';
import { OntologyKindCatalog } from '../lib/ontology-kinds';
import { viewToPath } from '../view-routes';
import { useWorkspaceModel, useScopedValidation } from '../store/scoped-model';
import { ExplorerTechnologyFilter } from './ExplorerTechnologyFilter';
import { useOpenDomain } from '../lib/open-domain';
import { operationalLevelLabel } from '../lib/pathways';
import * as elementColors from '../lib/element-colors';

const ScenarioExplorer = lazy(() => import('../views/ScenarioEditor').then(module => ({ default: module.ScenarioEditor })));

// ─── SVG Chevron Icons ───────────────────────────────────────────────────────

export function ChevronIcon({ expanded, size = 14, color = COLOR.muted }: { expanded: boolean; size?: number; color?: string }) {
    return (
        <svg
            width={size} height={size}
            viewBox="0 0 16 16"
            fill="none"
            style={{
                transition: 'transform 150ms ease',
                transform: expanded ? 'rotate(90deg)' : 'rotate(0deg)',
                flexShrink: 0,
            }}
        >
            <path
                d="M6 4L10 8L6 12"
                stroke={color}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
    );
}

/** Standard collapse-all glyph for explorer trees; avoids the ambiguous ⇱ text symbol. */
function CollapseAllIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M3 3h4v4M13 3H9v4M3 13h4V9M13 13H9V9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M7 7 4 4M9 7l3-3M7 9l-3 3M9 9l3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

// ─── Tree Icons ──────────────────────────────────────────────────────────────

export function FolderIcon({ open, color = COLOR.muted, pkg = false }: { open: boolean; color?: string; pkg?: boolean }) {
    // A SysML package is a yellow folder, the one colour a reader learns to look for.
    if (pkg) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={COLOR.packageFolder} stroke={COLOR.packageFolderEdge} strokeWidth="1" strokeLinejoin="round" />
                {open && <path d="M1.5 6.5h13v6.5H1.5z" fill="#FFFFFF" opacity="0.35" />}
            </svg>
        );
    }
    if (open) {
        return (
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
                <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
                <path d="M1.5 5h13v8H1.5z" fill={color} opacity="0.08" />
            </svg>
        );
    }
    return (
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
            <path d="M1.5 3.5h4.8l1.2 1.5H14.5v8H1.5z" fill={color} opacity="0.15" stroke={color} strokeWidth="1" strokeLinejoin="round" />
        </svg>
    );
}

function ItemIcon({ color = COLOR.muted }: { color?: string }) {
    return (
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" style={{ flexShrink: 0 }}>
            <rect x="2" y="1.5" width="12" height="13" rx="1.5" fill={color} opacity="0.1" stroke={color} strokeWidth="1" />
            <line x1="5" y1="5.5" x2="11" y2="5.5" stroke={color} strokeWidth="0.8" opacity="0.5" />
            <line x1="5" y1="8" x2="11" y2="8" stroke={color} strokeWidth="0.8" opacity="0.5" />
            <line x1="5" y1="10.5" x2="9" y2="10.5" stroke={color} strokeWidth="0.8" opacity="0.5" />
        </svg>
    );
}

// ─── Explorer Context Menu ───────────────────────────────────────────────────

interface CtxMenuState {
    x: number;
    y: number;
    elementId?: string;
    /** Qualified name of the package the menu was opened on. */
    packageName?: string;
    kind?: string;
    /** The kinds of the elements under a package folder, in the layer the menu was opened in. */
    kinds?: string[];
    /** Every element under the folder, for "select all here". */
    elementIds?: string[];
    type: 'element' | 'folder' | 'kind' | 'group' | 'view-package';
}

/**
 * Say what a containment change did, and what it did not.
 *
 * These writes edit one declaration; they do not update the qualified names
 * that refer to it, because that needs cross-file name resolution MEMO does not
 * have yet. Swallowing that warning would present a model with dangling
 * references as a clean rename.
 */
export async function reportPackageResult(pending: Promise<PackageMutationResult>): Promise<void> {
    try {
        const result = await pending;
        if (!result.success) {
            void alertDialog(result.error ?? 'The containment change was refused.');
            return;
        }
        for (const warning of result.warnings ?? []) void alertDialog(warning.message);
    } catch (e) {
        void alertDialog(e instanceof Error ? e.message : String(e));
    }
}

function ChangeTypeModal({ elementId, currentKind, onClose }: { elementId: string; currentKind: string; onClose: () => void }) {
    const updateElementKind = useModelStore(s => s.updateElementKind);
    const model = useModelStore(s => s.model);
    const [selected, setSelected] = useState(currentKind);
    const ref = useRef<HTMLDivElement>(null);
    const ontologyKinds = useMemo(
        () => (model?.registries?.kinds ?? [])
            .filter(kind => !kind.isAbstract)
            .map(kind => kind.name)
            .sort((a, b) => a.localeCompare(b)),
        [model],
    );

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [onClose]);

    return (
        <div
            ref={ref}
            className="fixed z-50 rounded-lg overflow-hidden py-3 px-4"
            style={{
                top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: '#FFFFFF', border: '1px solid #E5E7EB',
                boxShadow: '0 8px 32px rgba(0,0,0,0.16)', minWidth: '320px',
            }}
        >
            <div className="font-semibold mb-3" style={{ color: '#1B3A4B', fontSize: '13px' }}>
                Change Element Type
            </div>
            <div className="text-xs mb-1" style={{ color: '#6B7280' }}>
                Current: <span style={{ color: '#DC2626', fontWeight: 600 }}>{currentKind}</span> (not in ontology)
            </div>
            <select
                value={selected}
                onChange={e => setSelected(e.target.value)}
                className="w-full px-3 py-2 rounded-lg mb-3 focus:outline-none"
                style={{ background: '#F9F9F8', border: '1px solid #E5E7EB', color: '#1B3A4B', fontSize: '13px' }}
            >
                {ontologyKinds.map(k => (
                    <option key={k} value={k}>{k}</option>
                ))}
            </select>
            <div className="flex gap-2 justify-end">
                <button
                    onClick={onClose}
                    className="px-3 py-1.5 rounded"
                    style={{ fontSize: '12px', color: '#6B7280', background: '#F0F0ED' }}
                >Cancel</button>
                <button
                    onClick={() => { updateElementKind(elementId, selected); onClose(); }}
                    className="px-3 py-1.5 rounded font-medium"
                    style={{ fontSize: '12px', color: '#FFFFFF', background: '#2DD4A8' }}
                >Apply</button>
            </div>
        </div>
    );
}

function ElementContextMenu({ menu, onClose }: { menu: CtxMenuState; onClose: () => void }) {
    const model = useModelStore(s => s.model);
    const selectElement = useModelStore(s => s.selectElement);
    const addElement = useModelStore(s => s.addElement);
    const moveElementToPackage = useModelStore(s => s.moveElementToPackage);
    const createPackage = useModelStore(s => s.createPackage);
    const renamePackage = useModelStore(s => s.renamePackage);
    const deletePackage = useModelStore(s => s.deletePackage);
    const deleteModelElement = useModelStore(s => s.deleteModelElement);
    const modelForCounts = useModelStore(s => s.model);
    const selectAllElements = useModelStore(s => s.selectAllElements);
    const availableOntologies = useModelStore(s => s.availableOntologies);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setSelectedOntologyKind = useModelStore(s => s.setSelectedOntologyKind);
    const setActiveView = useModelStore(s => s.setActiveView);
    const toggleFavorite = useModelStore(s => s.toggleFavorite);
    const favorites = useModelStore(s => s.favorites);
    const [showChangeType, setShowChangeType] = useState<{ elementId: string; currentKind: string } | null>(null);
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [onClose]);

    if (!model) return null;

    let title = '';
    let actions: { label: string; action: () => void; danger?: boolean }[] = [];

    if (menu.type === 'element' && menu.elementId) {
        const el = model.elements[menu.elementId];
        if (!el) return null;
        title = el.name;
        // Canonical types are supplied by MEMO at runtime. The old static
        // display palette is deliberately not an ontology validator: it would
        // mislabel valid derived types such as User and HardwareAssembly.
        const isUndefinedKind = !(model.registries?.kinds ?? []).some(kind => kind.name === el.kind);
        actions = [
            { label: 'View details', action: () => selectElement(el.id) },
            ...(useModelStore.getState().connected && !useModelStore.getState().pinned && componentFunctionWorkspace(model, el.id, useModelStore.getState().workspace) ? [{ label: 'Create component function…', action: () => { void createComponentFunction(el.id); } }] : []),
            {
                label: 'Move to package…',
                action: async () => {
                    const target = await askText(
                        'Move to which package? (qualified name, e.g. Plant::Hydraulics)', el.package || '');
                    if (target !== null) void reportPackageResult(moveElementToPackage(el.id, target.trim()));
                }
            },
            // A grouping package is the leaf-level container: it is declared
            // beside the element, inside the element's owner, and labels a
            // grouping without claiming the element decomposes into it.
            {
                label: 'Group in new package…',
                action: async () => {
                    const parent = groupParentPath(model, el);
                    const name = await askText(parent
                        ? `Name the group inside ${parent.split('::').pop()}`
                        : 'Name the group');
                    if (!name?.trim()) return;
                    const qualifiedName = `${parent}::${name.trim()}`;
                    void createPackage(name.trim(), parent).then(async created => {
                        if (!created.success) {
                            void alertDialog(created.error ?? 'The package could not be created.');
                            return;
                        }
                        await waitForPackage(qualifiedName);
                        return reportPackageResult(moveElementToPackage(el.id, qualifiedName));
                    });
                }
            },
            ...(siblingGroups(model, el).length > 0 ? [{
                label: 'Move into group…',
                action: async () => {
                    const parent = groupParentPath(model, el);
                    const groups = siblingGroups(model, el);
                    const name = await askText(`Move into which group? (${groups.join(', ')})`,
                        el.attributes?.['elementPackage'] ?? groups[0] ?? '');
                    if (!name?.trim()) return;
                    void reportPackageResult(moveElementToPackage(el.id, `${parent}::${name.trim()}`));
                }
            }] : []),
            { label: 'Copy ID', action: () => navigator.clipboard?.writeText(el.id) },
            {
                label: 'Delete element…',
                danger: true,
                action: async () => {
                    if (!confirmElementDelete(el.name)) return;
                    void deleteModelElement(el.id).then(result => {
                        if (!result.success) void alertDialog(result.error ?? 'The element could not be deleted.');
                    });
                },
            },
            ...(isUndefinedKind ? [{
                label: '⚠ Change Type…',
                action: () => setShowChangeType({ elementId: el.id, currentKind: el.kind }),
            }] : []),
        ];
    } else if (menu.type === 'folder' && menu.packageName) {
        const packageName = menu.packageName;
        title = `Package: ${packageName.split('::').pop()}`;
        // The package may hold several kinds; the new element needs one, so ask when it is not obvious.
        const kindsHere = menu.kinds ?? (menu.kind ? [menu.kind] : []);
        actions = [
            {
                label: 'Add Element here',
                action: async () => {
                    const kind = kindsHere.length === 1
                        ? kindsHere[0]
                        : (await askText(`Which kind of element?${kindsHere.length ? ` (${kindsHere.join(', ')})` : ''}`, kindsHere[0] ?? ''))?.trim();
                    if (!kind) return;
                    const name = await askText('Enter element name:');
                    if (name) addElement(kind, name, packageName);
                }
            },
            ...((menu.elementIds?.length ?? 0) > 0 ? [{
                label: `Select all ${menu.elementIds!.length} elements here`,
                action: () => selectAllElements(menu.elementIds!),
            }] : []),
            {
                label: 'New Package…',
                action: async () => {
                    const name = await askText('Enter package name:');
                    if (name) void reportPackageResult(createPackage(name.trim(), packageName));
                }
            },
            {
                label: 'Rename Package…',
                action: async () => {
                    const name = await askText('Enter new package name:', packageName.split('::').pop() ?? '');
                    if (name) void reportPackageResult(renamePackage(packageName, name.trim()));
                }
            },
            {
                label: 'Delete Package (keep contents)',
                danger: true,
                action: async () => {
                    if (await askConfirm(
                        `Remove the package "${packageName}"?\n\n`
                        + 'Everything it declares moves into the enclosing package. Qualified names that '
                        + 'refer to it will need updating by hand.')) {
                        void reportPackageResult(deletePackage(packageName));
                    }
                }
            },
            {
                label: 'Delete Package and contents…',
                danger: true,
                action: async () => {
                    const inside = Object.values(modelForCounts?.elements ?? {})
                        .filter(el => el.package === packageName || el.package?.startsWith(`${packageName}::`)).length;
                    if (await confirmPackageContentsDelete(packageName.split('::').pop() ?? packageName, inside)) {
                        void reportPackageResult(deletePackage(packageName, { deleteContents: true }));
                    }
                }
            }
        ];
    } else if (menu.type === 'view-package' && menu.packageName) {
        // The package a view is declared in, seen from the Views tree: its elements are views, so no "add element".
        const packageName = menu.packageName;
        title = `Package: ${packageName.split('::').pop()}`;
        actions = [
            {
                label: 'New Package…',
                action: async () => {
                    const name = await askText(`New package under ${packageName}`);
                    if (name?.trim()) void reportPackageResult(createPackage(name.trim(), packageName));
                }
            },
            {
                label: 'Rename Package…',
                action: async () => {
                    const name = await askText('Enter new package name:', packageName.split('::').pop() ?? '');
                    if (name?.trim()) void reportPackageResult(renamePackage(packageName, name.trim()));
                }
            },
            {
                label: 'Delete Package (keep contents)',
                danger: true,
                action: async () => {
                    if (await askConfirm(
                        `Remove the package "${packageName}"?\n\n`
                        + 'Everything it declares, the views included, moves into the enclosing package. '
                        + 'Qualified names that refer to it will need updating by hand.')) {
                        void reportPackageResult(deletePackage(packageName));
                    }
                }
            },
            {
                label: 'Delete Package and contents…',
                danger: true,
                action: async () => {
                    const inside = Object.values(modelForCounts?.elements ?? {})
                        .filter(el => el.package === packageName || el.package?.startsWith(`${packageName}::`)).length;
                    if (await confirmPackageContentsDelete(packageName.split('::').pop() ?? packageName, inside)) {
                        void reportPackageResult(deletePackage(packageName, { deleteContents: true }));
                    }
                }
            }
        ];
    } else if (menu.type === 'kind' && menu.kind) {
        title = `Category: ${menu.kind}`;
        const inPackage = menu.packageName ?? '';
        actions = [
            {
                label: 'Add Element',
                action: async () => {
                    const name = await askText('Enter element name:');
                    if (name) addElement(menu.kind!, name, inPackage);
                }
            },
            ...((menu.elementIds?.length ?? 0) > 0 ? [{
                label: `Select all ${menu.elementIds!.length} of this type`,
                action: () => selectAllElements(menu.elementIds!),
            }] : []),
            ...(isFeatureEnabled('ontology') ? availableOntologies.flatMap(pkg => pkg.layers
                .filter(layer => layer.kinds.some(k => k.name === menu.kind))
                .slice(0, 1)
                .map(layer => ({
                    label: 'View type in Ontology',
                    action: async () => {
                        setSelectedOntologyKind(menu.kind!);
                        setExplorerTab('ontologies');
                        setActiveMode('ontology');
                        setActiveView({ type: 'ontology-detail', packageName: pkg.name, layerId: layer.id });
                    },
                }))).slice(0, 1) : []),
            {
                label: 'New Package…',
                action: async () => {
                    const name = await askText('Enter package name:');
                    if (name) void reportPackageResult(createPackage(name.trim(), inPackage || undefined));
                }
            }
        ];
    }

    // An element, a package, or a type folder (in its package, when the folder is in one) can be a favorite.
    const favorite: FavoriteDTO | null =
        menu.type === 'element' && menu.elementId ? { type: 'element', ref: menu.elementId }
            : (menu.type === 'folder' || menu.type === 'view-package') && menu.packageName && !/^(?:sf|kt|kf|af|f):/.test(menu.packageName) ? { type: 'package', ref: menu.packageName }
                : menu.type === 'kind' && menu.kind ? { type: 'folder', ref: menu.kind, ...(menu.packageName ? { packageName: menu.packageName } : {}) }
                    : null;
    if (favorite) {
        const isFavorite = favorites.some(entry => sameFavorite(entry, favorite));
        actions = [{ label: favoriteActionLabel(isFavorite), action: () => toggleFavorite(favorite) }, ...actions];
    }

    if (!actions.length) return null;

    return (
        <>
            <div
                ref={ref}
                className="fixed z-50 rounded-lg overflow-hidden py-1"
                style={{
                    left: menu.x, top: menu.y,
                    background: COLOR.surface, border: `1px solid ${COLOR.border}`,
                    boxShadow: '0 4px 16px rgba(0,0,0,0.12)', minWidth: '220px',
                }}
            >
                <div className="px-3 py-1.5 font-bold truncate bg-slate-50" style={{ color: COLOR.primary, fontSize: FONT.xs, borderBottom: `1px solid ${COLOR.border}` }}>
                    {title}
                </div>
                {actions.map((a, i) => (
                    <div
                        key={i}
                        className="px-3 py-2 cursor-pointer transition-colors"
                        style={{
                            color: a.danger ? '#DC2626' : COLOR.secondary,
                            fontSize: FONT.explorer.item
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        onClick={() => { a.action(); if (!showChangeType) onClose(); }}
                    >
                        {a.label}
                    </div>
                ))}
            </div>
            {showChangeType && (
                <ChangeTypeModal
                    elementId={showChangeType.elementId}
                    currentKind={showChangeType.currentKind}
                    onClose={() => { setShowChangeType(null); onClose(); }}
                />
            )}
        </>
    );
}

// ─── Tab Switcher ────────────────────────────────────────────────────────────

function TabBar({ active, onChange }: { active: ExplorerTab; onChange: (tab: ExplorerTab) => void }) {
    const tabs: { id: ExplorerTab; label: string }[] = [
        { id: 'model', label: 'Model' },
        { id: 'views', label: 'Views' },
        { id: 'worksets', label: 'Sets' },
        { id: 'ontologies', label: 'Onto' },
    ];
    return (
        <div className="flex" style={{ borderBottom: `1px solid ${COLOR.border}` }}>
            {tabs.map(tab => (
                <button
                    key={tab.id}
                    onClick={() => onChange(tab.id)}
                    className="flex-1 px-3 py-2.5 font-medium transition-colors"
                    style={{
                        fontSize: FONT.explorer.tab,
                        ...(active === tab.id
                            ? { color: COLOR.accentDark, borderBottom: `2px solid ${COLOR.accent}`, background: '#FAFAF8' }
                            : { color: COLOR.faint, borderBottom: '2px solid transparent' }),
                    }}
                >
                    {tab.label}
                </button>
            ))}
        </div>
    );
}

// ─── Model Tree Persistence ─────────────────────────────────────────────────

export interface TreeNode {
    /** `f:<qualified name>` for a package, the element id for an element. */
    id: string;
    name: string;
    type: 'folder' | 'element';
    children: TreeNode[];
    element?: ExplorerElement;
    /** The synthetic "Usages (n)" folder holding one definition's usages. */
    isUsagesFolder?: boolean;
    /** For a kind's folder: the extension the kind belongs to (`ROS 2`), shown beside its name. */
    tag?: string;
    /** This node was folded under the definition it is a usage of. */
    isUsage?: boolean;
}

/**
 * A model element decorated for display.
 *
 * The explorer shows an element under the id and name a READER knows it by,
 * which is not always what the builder produced: an authored `providedId`
 * outranks the generated `shortId`, and a usage with no name of its own is
 * best labelled with the one on its definition.
 */
export type ExplorerElement = MemoElement & {
    /** The compiled `displayId`, kept under this name for the rows that read it. */
    __displayId?: string;
    /** True for a definition, resolved once so rows need not re-derive it. */
    __isDef?: boolean;
    /** The name the element is declared with; `name` is what the row shows. */
    __identifier?: string;
};

/**
 * The containment tree, built from package membership.
 *
 * A container here is a SysML package — the model's own containment axis — so
 * the tree shows what the source says rather than a grouping the client
 * invented. `packages` is passed separately from the elements because a package
 * that declares nothing is still a package, and deriving the branches from
 * membership alone would hide every empty one.
 */
export function buildTree(elements: MemoElement[], packages: { qualifiedName: string }[] = []): TreeNode[] {
    const root: TreeNode[] = [];

    /** Walk to a package's node, creating the branch it sits on. */
    const branchFor = (qualifiedName: string): TreeNode[] => {
        let level = root;
        let path = '';
        for (const segment of qualifiedName.split('::').filter(Boolean)) {
            path = path ? `${path}::${segment}` : segment;
            const key = `f:${path}`;
            let node = level.find(child => child.id === key);
            if (!node) {
                node = { id: key, name: segment, type: 'folder', children: [] };
                level.push(node);
            }
            level = node.children;
        }
        return level;
    };

    // Declared packages first, so an empty one is a visible container rather
    // than a branch that only exists while something happens to sit in it.
    for (const pkg of packages) branchFor(pkg.qualifiedName);

    for (const el of [...elements].sort((a, b) => a.name.localeCompare(b.name))) {
        branchFor(el.package ?? '').push({
            id: el.id,
            name: el.name,
            type: 'element',
            children: [],
            element: el,
        });
    }

    // Sort children: Folders first, then alphabetical Name
    const sortNodes = (nodes: TreeNode[]) => {
        nodes.sort((a, b) => {
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            return a.name.localeCompare(b.name);
        });
        for (const node of nodes) {
            if (node.children.length > 0) sortNodes(node.children);
        }
    };
    sortNodes(root);

    return root;
}

/**
 * Explorer content is semantic containment first, package containment second.
 *
 * Within one exact element type, a child declared inside another element belongs
 * below that owner even if both declarations happen to carry package names.
 * Roots without an owner are grouped by their SysML package path. This keeps a
 * functional decomposition readable as `SystemFunction → parent → child`, yet
 * still gives unowned functions a stable package home.
 */
export function buildOwnerThenPackageTree(elements: MemoElement[]): TreeNode[] {
    const nodes = new Map<string, TreeNode>();
    for (const element of elements) {
        nodes.set(element.id, {
            id: element.id,
            name: element.name,
            type: 'element',
            element,
            children: [],
        });
    }

    const roots: TreeNode[] = [];
    for (const node of nodes.values()) {
        const owner = node.element?.owner ? nodes.get(node.element.owner) : undefined;
        if (owner) owner.children.push(node);
        else roots.push(node);
    }

    const tree: TreeNode[] = [];
    const branchFor = (qualifiedName: string): TreeNode[] => {
        let level = tree;
        let path = '';
        for (const segment of qualifiedName.split('::').filter(Boolean)) {
            path = path ? `${path}::${segment}` : segment;
            const id = `f:${path}`;
            let folder = level.find(node => node.id === id);
            if (!folder) {
                folder = { id, name: segment, type: 'folder', children: [] };
                level.push(folder);
            }
            level = folder.children;
        }
        return level;
    };

    for (const root of roots) {
        branchFor(root.element?.package ?? '').push(root);
    }

    const sort = (nodesToSort: TreeNode[]) => {
        nodesToSort.sort((a, b) => {
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            return a.name.localeCompare(b.name);
        });
        nodesToSort.forEach(node => sort(node.children));
    };
    sort(tree);
    return tree;
}

/** Semantic ownership navigation for nested part and port usages. */
export function buildOwnershipTree(elements: MemoElement[]): TreeNode[] {
    if (!elements.some(element => Boolean(element.owner))) return [];
    const nodes = new Map<string, TreeNode>();
    for (const element of elements) {
        if (element.construct !== 'part' && element.construct !== 'port') continue;
        nodes.set(element.id, { id: element.id, name: element.name, type: 'element', element, children: [] });
    }
    const roots: TreeNode[] = [];
    for (const node of nodes.values()) {
        const owner = node.element?.owner;
        const parent = owner ? nodes.get(owner) : undefined;
        if (parent) parent.children.push(node);
        else roots.push(node);
    }
    const sort = (items: TreeNode[]) => {
        items.sort((a, b) => a.name.localeCompare(b.name));
        items.forEach(item => sort(item.children));
    };
    sort(roots);
    return roots;
}

/**
 * The package a folder row stands for: `f:<package>` is the package, and `kf:<package>:<Kind>` is a kind
 * folder inside one, so dropping on it drops into that package.
 */
function folderPackage(id: string): string {
    const inner = /^(?:kf|af):([^|]*)\|/.exec(id);
    return inner ? inner[1] : id.replace(/^f:/, '').split('|')[0];
}

/**
 * The menu a folder row opens. A type folder (`kt:<type>`, or `kf:<package>|<type>` inside a package) is the
 * folder for one element type, so it opens the type menu; a package folder (`f:<package>`) the package menu.
 */
export function folderMenuTarget(id: string): { type: 'kind'; kind: string; packageName?: string } | { type: 'folder'; packageName: string } {
    const top = /^kt:(.+)$/.exec(id);
    if (top) return { type: 'kind', kind: top[1] };
    const inPackage = /^kf:([^|]*)\|(.+)$/.exec(id);
    if (inPackage) return { type: 'kind', kind: inPackage[2], ...(inPackage[1] ? { packageName: inPackage[1] } : {}) };
    return { type: 'folder', packageName: folderPackage(id) };
}

/** A folded usage is tinted so it reads as an instance, not a peer definition. */
const USAGE_TINT = '#7C3AED';

/** Which group a subtree sits in, so a row listed under two groups (a shared element) expands in one only. */
const ExpandScopeContext = createContext('');
/** The elements more than one system holds. They carry a Shared badge in every explorer mode. */
const SharedIdsContext = createContext<ReadonlySet<string>>(new Set());

export function RecursiveTree({
    nodes,
    level,
    compose = 0,
    expanded,
    toggleExpand,
    selectedElementId,
    selectElement,
    selectedElementIds,
    toggleElementSelection,
    violationCounts,
    baseColor,
    onContextMenu,
    onDragStart,
    onDrop,
    isUndefined,
}: {
    nodes: TreeNode[];
    level: number;
    /** How many elements deep the rows are: a part composed under an element steps in, a folder does not. */
    compose?: number;
    expanded: Set<string>;
    toggleExpand: (id: string, e?: React.MouseEvent) => void;
    selectedElementId: string | null;
    selectElement: (id: string) => void;
    selectedElementIds: Set<string>;
    toggleElementSelection: (id: string) => void;
    violationCounts: Map<string, number>;
    baseColor: string;
    onContextMenu: (e: React.MouseEvent, type: CtxMenuState['type'], id: string) => void;
    onDragStart: (e: React.DragEvent, node: TreeNode) => void;
    onDrop: (e: React.DragEvent, folderPath: string) => void;
    isUndefined?: boolean;
}) {
    const scope = useContext(ExpandScopeContext);
    const shared = useContext(SharedIdsContext);
    const keyOf = (id: string) => (scope ? `${scope}|${id}` : id);
    return (
        <>
            {nodes.map(node => {
                if (node.type === 'folder') {
                    const isExpanded = expanded.has(keyOf(node.id));
                    return (
                        <div
                            key={node.id}
                            style={{ marginLeft: node.isUsagesFolder ? `${16 + compose * ELEMENT_INDENT}px` : level > 0 ? '16px' : '0' }}
                            draggable
                            onDragStart={e => onDragStart(e, node)}
                            onDragOver={e => e.preventDefault()}
                            onDrop={e => onDrop(e, folderPackage(node.id))}
                        >
                            <div
                                className="flex items-center gap-1.5 px-2 py-1 cursor-pointer select-none"
                                style={{ borderRadius: '4px', margin: '0 4px' }}
                                onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                onClick={() => toggleExpand(keyOf(node.id))}
                                onContextMenu={e => onContextMenu(e, 'folder', node.id)}
                            >
                                <ChevronIcon expanded={isExpanded} size={12} color={COLOR.muted} />
                                <FolderIcon open={isExpanded} color={node.isUsagesFolder ? USAGE_TINT : baseColor} pkg={node.id.startsWith('f:') || node.id.startsWith('sf:')} />
                                <span
                                    className="font-medium flex-1 truncate"
                                    style={{
                                        color: node.isUsagesFolder ? USAGE_TINT : COLOR.secondary,
                                        fontSize: FONT.explorer.kind,
                                        fontStyle: node.isUsagesFolder ? 'italic' : 'normal',
                                    }}
                                >
                                    {node.name}
                                    {node.tag ? <span style={{ color: COLOR.faint, fontWeight: 400, marginLeft: '6px' }} title={`A kind of the ${node.tag} extension`}>{node.tag}</span> : null}
                                </span>
                                <ExplorerCountBadge count={countExplorerRows(node.children)} color={COLOR.muted} />
                            </div>
                            {isExpanded && (
                                <RecursiveTree
                                    nodes={node.children}
                                    level={level + 1}
                                    compose={compose}
                                    expanded={expanded}
                                    toggleExpand={toggleExpand}
                                    selectedElementId={selectedElementId}
                                    selectElement={selectElement}
                                    selectedElementIds={selectedElementIds}
                                    toggleElementSelection={toggleElementSelection}
                                    violationCounts={violationCounts}
                                    baseColor={node.isUsagesFolder ? USAGE_TINT : baseColor}
                                    onContextMenu={onContextMenu}
                                    onDragStart={onDragStart}
                                    onDrop={onDrop}
                                    isUndefined={isUndefined}
                                />
                            )}
                        </div>
                    );
                } else {
                    const el = node.element!;
                    const isSelected = selectedElementId === el.id;
                    const isChecked = selectedElementIds.has(el.id);
                    const vCount = violationCounts.get(el.id) || 0;
                    const layerClr = node.isUsage ? USAGE_TINT : elementColors.elementColor(el);
                    // An element row now carries children of its own — the parts
                    // it composes, and its Usages folder — so it needs the same
                    // disclosure control a package folder has.
                    const hasChildren = node.children.length > 0;
                    const isOpen = expanded.has(keyOf(el.id));

                    return (
                        <Fragment key={el.id}>
                        <div
                            className="group flex items-center gap-1.5 px-2 py-1 cursor-pointer"
                            style={{
                                borderRadius: '4px',
                                margin: '0 4px',
                                // Folders already indent what they hold; only a part composed under an element steps in further.
                                marginLeft: compose * ELEMENT_INDENT + (node.isUsage ? 16 : 0) + (hasChildren ? 0 : 16) + 'px',
                                background: isChecked ? '#FFF3CD' : isSelected ? COLOR.accent + '18' : 'transparent',
                                fontWeight: isSelected || isChecked ? 500 : 400,
                            }}
                            draggable
                            onDragStart={e => { e.stopPropagation(); onDragStart(e, { type: 'element', element: el, id: el.id, name: el.name, children: [] }); }}
                            onMouseEnter={e => { if (!isSelected && !isChecked) e.currentTarget.style.background = '#F0F0ED'; }}
                            onMouseLeave={e => { e.currentTarget.style.background = isChecked ? '#FFF3CD' : isSelected ? COLOR.accent + '18' : 'transparent'; }}
                            onClick={e => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey) {
                                    e.preventDefault();
                                    toggleElementSelection(el.id);
                                } else {
                                    // Selecting a parent also opens it: the row
                                    // is both the element and the way into it.
                                    selectElement(el.id);
                                    if (hasChildren) toggleExpand(keyOf(el.id));
                                }
                            }}
                            onContextMenu={e => onContextMenu(e, 'element', el.id)}
                        >
                            {hasChildren ? (
                                <span
                                    onClick={e => { e.stopPropagation(); toggleExpand(keyOf(el.id)); }}
                                    className="cursor-pointer flex items-center justify-center"
                                    style={{ width: '14px', height: '14px', flexShrink: 0 }}
                                >
                                    <ChevronIcon expanded={isOpen} size={12} color={COLOR.muted} />
                                </span>
                            ) : null}
                            {/* Checkbox — visible when checked or on hover via CSS group */}
                            <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => { e.stopPropagation(); toggleElementSelection(el.id); }}
                                onClick={e => e.stopPropagation()}
                                className="flex-shrink-0"
                                style={{
                                    width: '12px', height: '12px', cursor: 'pointer',
                                    opacity: isChecked ? 1 : 0,
                                    transition: 'opacity 120ms',
                                    accentColor: '#2DD4A8',
                                }}
                                onMouseEnter={e => { (e.currentTarget as HTMLInputElement).style.opacity = '1'; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLInputElement).style.opacity = isChecked ? '1' : '0'; }}
                            />
                            <ItemIcon color={isUndefined ? '#F59E0B' : layerClr} />
                            <ExplorerElementIdentity element={el} selected={isSelected} tint={node.isUsage ? USAGE_TINT : undefined} />
                            {shared.has(el.id) && (
                                <span title="Held by more than one system" style={{ background: '#E0F2FE', color: '#0369A1', fontSize: '10px', fontWeight: 600, borderRadius: '9999px', padding: '0 6px', flexShrink: 0 }}>Shared</span>
                            )}
                            {hasChildren && (
                                <span
                                    className="px-1.5 py-0.5 rounded-full ml-auto text-xs"
                                    style={{
                                        background: '#F3F4F6', color: '#6B7280', fontSize: '11px',
                                        fontWeight: 500, minWidth: '16px', textAlign: 'center',
                                    }}
                                >
                                    {node.children.length}
                                </span>
                            )}
                            {isUndefined && (
                                <span title={`Kind "${el.kind}" is not defined in the ontology`}
                                    style={{ color: '#F59E0B', fontSize: '12px', flexShrink: 0 }}>⚠</span>
                            )}
                            {vCount > 0 && (
                                <span
                                    className="px-1 py-0.5 rounded-full"
                                    style={{
                                        background: '#FEF2F2',
                                        color: '#DC2626',
                                        fontSize: FONT.explorer.count,
                                        fontWeight: 600,
                                        minWidth: '16px',
                                        textAlign: 'center',
                                    }}
                                >
                                    {vCount}
                                </span>
                            )}
                        </div>
                        {hasChildren && isOpen && (
                            <RecursiveTree
                                nodes={node.children}
                                level={level + 1}
                                compose={compose + 1}
                                expanded={expanded}
                                toggleExpand={toggleExpand}
                                selectedElementId={selectedElementId}
                                selectElement={selectElement}
                                selectedElementIds={selectedElementIds}
                                toggleElementSelection={toggleElementSelection}
                                violationCounts={violationCounts}
                                baseColor={baseColor}
                                onContextMenu={onContextMenu}
                                onDragStart={onDragStart}
                                onDrop={onDrop}
                                isUndefined={isUndefined}
                            />
                        )}
                        </Fragment>
                    );
                }
            })}
        </>
    );
}

// ─── Model Explorer ──────────────────────────────────────────────────────────

// ─── Ontology-layer group helpers ────────────────────────────────────────────

interface LayerGroup {
    id: string;
    label: string;
    color: string;
    kinds: string[];
}

function isDiagramOnlyElement(kind: string, sourceLayer: string, sourcePackage?: string): boolean {
    // A viewpoint is presentation apparatus, not model content: it frames views
    // and is read in the Viewpoints tree. It became an element so that nesting
    // could be modelled, and it must not arrive in the Model Explorer as an
    // undefined kind on the strength of that.
    return kind.endsWith('View') || kind.endsWith('Viewpoint')
        || sourceLayer === 'viewpoints'
        || sourceLayer === 'views'
        || sourcePackage === 'viewpoints'
        || sourcePackage === 'views';
}

function isExplorerHiddenElement(kind: string, sourceLayer: string, sourcePackage?: string): boolean {
    // `ItemDefinition` used to be hidden here, on the grounds that an untyped
    // item is not yet a MEMO element. Under the construct rule it has a home
    // the moment it is authored — Items, then its layer — and hiding it made
    // the one thing worth seeing invisible: 394 of the 440 in a real model were untyped
    // usages in an ARCHITECTURE layer, which is exactly the gap the
    // "architecture defines, assurance states" guideline exists to surface.
    return isDiagramOnlyElement(kind, sourceLayer, sourcePackage);
}

/** Build kind-name → source-area map from the ontology registry. */
function buildKindToLayerIdMap(
    registryKinds: KindDefinitionDTO[],
): Record<string, string> {
    const map: Record<string, string> = {};
    for (const kind of registryKinds) {
        map[kind.name] = kind.namespace?.[0] ?? kind.layer;
    }
    return map;
}

/**
 * Build kind-name → namespace sub-group map from selected ontology packages
 * (e.g. Hazard → "risk" from architecture/risk/). Kinds declared directly
 * under a layer directory carry no sub-group.
 */
function buildKindToSubGroupMap(
    registryKinds: KindDefinitionDTO[],
): Record<string, string | undefined> {
    const map: Record<string, string | undefined> = {};
    for (const kind of registryKinds) {
        map[kind.name] = kind.namespace?.[1];
    }
    return map;
}

function subGroupLabel(id: string): string {
    return id
        .split(/[_-]/)
        .map(w => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
}

/** The extension a kind belongs to (`ROS 2` for `RosNode` and the project's own ROS subtypes), if any. */
export function kindExtensionTag(kind: string, kinds: readonly KindDefinitionDTO[]): string | undefined {
    return kinds.find(definition => definition.name === kind)?.extension?.label;
}

export function kindFolderLabel(kind: string, kinds: readonly KindDefinitionDTO[]): string {
    // The type's own label from the ontology, else its declared name. Always singular: the count badge
    // beside the folder already says how many there are.
    return kinds.find(definition => definition.name === kind)?.label ?? kind;
}

/** One layer inside a domain group (e.g. Safety Risk inside Assurance). */
export interface ExplorerSubGroup {
    /** Layer id ('' for kinds the builder gave no layer). */
    id: string;
    label: string;
    color: string;
    kinds: Map<string, TreeNode[]>;
    /**
     * The layer's elements in the packages that declare them: what the tree draws. `kinds` stays for
     * the counts and the selections that ask "all of this type".
     */
    tree: TreeNode[];
}

const ARTIFACT_CATEGORIES = ['documents', 'assets', 'templates', 'analyses', 'adrs', 'reviews'] as const;

/** Stable user-facing artifact branch, independent of ontology source folders. */
export function artifactCategory(kind: string, superType?: string): typeof ARTIFACT_CATEGORIES[number] {
    const type = `${kind} ${superType ?? ''}`.toLowerCase();
    if (/(review|approval)/.test(type)) return 'reviews';
    if (/(adr|decision)/.test(type)) return 'adrs';
    if (/(template|pattern)/.test(type)) return 'templates';
    if (/(analysis|notebook|worksheet|matrix)/.test(type)) return 'analyses';
    if (/(asset|capture|image|media|file)/.test(type)) return 'assets';
    return 'documents';
}

/**
 * Group model elements by ontology layer, then by namespace sub-group, for
 * the Model Explorer tree (e.g. Architecture → Risk → Hazard → elements).
 * Recognized native SysML activity notation is grouped separately as diagram
 * content. Elements whose kind is neither native notation nor declared by a
 * selected ontology land in "Undefined — Not in Ontology".
 * Exported for tests.
 */
/**
 * Fold a kind's elements into folders by the grouping package they sit in.
 *
 * SysML lets a package group members inside a usage body — `part scrHome {
 * package grpHeader { … } }` — and the builder records which one an element
 * landed in as `elementPackage`. Without this the Catalog flattens all of them
 * under their kind, so a screen's header, body and footer groups arrive as one
 * undifferentiated list and the grouping the author wrote is invisible.
 *
 * Elements with no grouping package keep their position rather than being
 * pushed below the folders: a kind is usually mostly ungrouped, and sinking
 * those under a couple of folders would reorder the common case to serve the
 * rare one. Folders appear where their first member would have been.
 */
function groupByElementPackage(nodes: TreeNode[]): TreeNode[] {
    const folders = new Map<string, TreeNode>();
    const ordered: TreeNode[] = [];
    for (const node of nodes) {
        const packageName = node.element?.attributes?.['elementPackage'];
        if (!packageName) {
            ordered.push(node);
            continue;
        }
        let folder = folders.get(packageName);
        if (!folder) {
            folder = { id: `pkg:${packageName}`, name: packageName, type: 'folder', children: [] };
            folders.set(packageName, folder);
            ordered.push(folder);
        }
        folder.children.push(node);
    }
    return ordered;
}

/**
 * The explorer's taxonomy, read from the ontology that declares it.
 *
 * `ExplorerClassification` maps a source namespace to its explorer domain and
 * group; `LayerRendering` gives each one a label and a colour. Architect
 * carries none of this itself. It used to — a hand-maintained copy of the same
 * facts — and the copy drifted: it invented a `behavior` layer while EXPL-011
 * in the ontology said behavior belongs to architecture/functional, and it put
 * `core` in a domain of its own while EXPL-029 files it under
 * assurance/evidence.
 *
 * Order comes from declaration order, because that is the only statement of
 * intent the ontology makes about sequence, and it is the order the
 * methodology is read in.
 */
export interface ExplorerTaxonomy {
    /** namespace (normalised) → {domain, group} */
    placement: Map<string, { domain: string; group: string }>;
    /** kind name → {domain, group}, for kinds the ontology declares */
    byKind: Map<string, { domain: string; group: string }>;
    /** group id → the domain that contains it */
    groupDomain: Map<string, string>;
    domainRank: (id: string) => number;
    groupRank: (id: string) => number;
    label: (id: string) => string | undefined;
    color: (id: string) => string | undefined;
}

export function explorerTaxonomy(ontologies: OntologyPackageInfo[]): ExplorerTaxonomy {
    const placement = new Map<string, { domain: string; group: string }>();
    const byKind = new Map<string, { domain: string; group: string }>();
    const groupDomain = new Map<string, string>();
    const domainOrder: string[] = [];
    const groupOrder: string[] = [];
    const labels = new Map<string, string>();
    const colors = new Map<string, string>();

    const note = (domain: string, group: string) => {
        if (domain && !domainOrder.includes(domain)) domainOrder.push(domain);
        if (group && !groupOrder.includes(group)) groupOrder.push(group);
        if (group && domain && !groupDomain.has(group)) groupDomain.set(group, domain);
    };

    for (const pkg of ontologies) {
        for (const entry of pkg.layerPalette ?? []) {
            const id = normalizeLayerId(entry.layerId);
            if (!labels.has(id)) { labels.set(id, entry.layerLabel); colors.set(id, entry.layerColor); }
        }
        for (const entry of pkg.explorerPlacements ?? []) {
            const domain = normalizeLayerId(entry.explorerDomain);
            const group = normalizeLayerId(entry.explorerGroup);
            placement.set(normalizeLayerId(entry.sourceNamespace), { domain, group });
            note(domain, group);
        }
        // `layers` arrives with the classification already applied: its id is
        // the domain and each kind's `group` is the group. That is what places
        // a kind the ontology declares, whatever namespace it was authored in.
        for (const layer of pkg.layers ?? []) {
            const domain = normalizeLayerId(layer.id);
            for (const kind of layer.kinds ?? []) {
                const group = normalizeLayerId(kind.group ?? '');
                // A classified placement is never replaced by an unclassified one. A methodology
                // package's source directory sits inside the ontology's, so it lists the ontology's own
                // kinds too, with no group of its own; letting it win put the model binding in a bare Core.
                const earlier = byKind.get(kind.name);
                if (!earlier || (!earlier.group && group)) byKind.set(kind.name, { domain, group });
                note(domain, group);
            }
        }
    }

    const rank = (order: string[]) => (id: string) => {
        const index = order.indexOf(id);
        return index < 0 ? order.length : index;
    };
    return {
        placement, byKind, groupDomain,
        domainRank: rank(domainOrder),
        groupRank: rank(groupOrder),
        label: id => labels.get(id),
        color: id => colors.get(id),
    };
}

/** The rows under some explorer nodes, as the explorer's count badges show them. */
const countExplorerRows = (nodes: TreeNode[]): number =>
    nodes.reduce((sum, n) => sum + (n.type === 'element' ? 1 : countExplorerRows(n.children)), 0);

export const countExplorerSubGroup = (sub: ExplorerSubGroup): number =>
    Array.from(sub.kinds.values()).reduce((sum, nodes) => sum + countExplorerRows(nodes), 0);

/**
 * The explorer's badge counts, per domain and per group, so a page that
 * reports coverage (the dashboard) shows the numbers the explorer shows rather
 * than re-deriving a placement of its own from `el.layer`.
 */
export function explorerRowCounts(
    groupTree: { group: LayerGroup; subGroups: ExplorerSubGroup[] }[],
): { byDomain: Map<string, number>; byGroup: Map<string, number> } {
    const byDomain = new Map<string, number>();
    const byGroup = new Map<string, number>();
    for (const { group, subGroups } of groupTree) {
        for (const sub of subGroups) {
            const n = countExplorerSubGroup(sub);
            const domain = group.id.replace(/^domain:/, '');
            byDomain.set(domain, (byDomain.get(domain) ?? 0) + n);
            if (sub.id) byGroup.set(sub.id, (byGroup.get(sub.id) ?? 0) + n);
        }
    }
    return { byDomain, byGroup };
}

/** The ids of the elements the explorer lists under one domain (`architecture`, `assurance`, ...). */
export function explorerDomainIds(
    groupTree: { group: LayerGroup; subGroups: ExplorerSubGroup[] }[], domain: string,
): Set<string> {
    const ids = new Set<string>();
    const walk = (nodes: TreeNode[]) => {
        for (const node of nodes) {
            if (node.type === 'element') ids.add(node.id);
            walk(node.children);
        }
    };
    for (const { group, subGroups } of groupTree) {
        if (group.id !== `domain:${domain}`) continue;
        for (const sub of subGroups) for (const nodes of sub.kinds.values()) walk(nodes);
    }
    return ids;
}

export function computeExplorerGroupTree(
    elements: MemoElement[],
    searchTerm: string,
    registryKinds: KindDefinitionDTO[],
    availableOntologies: OntologyPackageInfo[],
    _declaredPackages: { qualifiedName: string }[] = [],
    kindFilter?: ReadonlySet<string>,
    relationships: { type?: string; sourceId?: string; targetId?: string }[] = [],
    viewpoints: ViewpointDTO[] = [],
    modes?: {
        /** The groups a root is listed under (see lib/explorer-modes.ts); undefined leaves it to the domains. */
        partition?: (el: MemoElement) => ExplorerPartition[] | undefined;
        /** List definitions and usages as separate rows: no folding of usages, no nesting. */
        flat?: boolean;
        /** An attribute the person chose to split folders by (its enum literal is the folder name). */
        groupBy?: string;
        /** False lists elements by kind with no package folders in between. */
        packageFolders?: boolean;
        /** The operational level an element is at, from the model (see memo-tools `operationalLevels`); an element at none is listed as before. */
        levelOf?: (el: MemoElement) => OperationalLevel | undefined;
        /** The word for a level, from the method. */
        levelLabel?: (level: string) => string;
    },
): { group: LayerGroup; subGroups: ExplorerSubGroup[] }[] {
    const lower = searchTerm.toLowerCase();

    const kindToLayerId = buildKindToLayerIdMap(registryKinds);
    const kindToSubGroup = buildKindToSubGroupMap(registryKinds);

    // ─── Presentation elements belong to the Viewpoints explorer ────────────
    //
    // A view and everything declared alongside it in the same file describes
    // how the model is PRESENTED, not what the model contains. Leaking those
    // into the model tree put render directives beside the parts they render.
    const viewSourceFiles = new Set(
        elements.filter(el => el.construct === 'view').map(el => el.file).filter(Boolean),
    );
    const viewpointIds = new Set(viewpoints.map(viewpoint => viewpoint.id));
    const isPresentation = (el: MemoElement): boolean =>
        el.construct === 'view'
        || (!!el.file && viewSourceFiles.has(el.file))
        || viewpointIds.has(el.id);

    // ─── Rule 4: a relationship is an edge, so it is never a row ────────────
    //
    // `connection` is a construct, but it is the construct of the EDGES, and
    // this tree lists elements. A real model declares nineteen of them — `Composes`,
    // `DeploysOnto`, `RealizesInterface` — which arrived as a Connections
    // category listing the relationship vocabulary beside the model's parts.
    // Composition is read from the `composes` relationships, not from these,
    // so nothing in the tree depends on them being rows.
    const isRelationship = (el: MemoElement): boolean => el.construct === 'connection';

    /**
     * The type a folder names is the one the element DECLARES.
     *
     * This used to climb — through ontology superTypes and through project
     * definitions to what they specialize — until it reached a concrete
     * ontology kind, so that a folder always named something the ontology
     * knows. The cost was that it named something the AUTHOR did not write:
     * `RosPublisher` and `RosSubscriber` ports were filed under `SoftwarePort`,
     * and the type the model actually declares disappeared from the tree.
     *
     * A folder now names the direct type, and only that. If the model says
     * `RosSubscriber`, the folder says Ros Subscriber; if a project def
     * specializes two levels down from the ontology, that is the model's
     * structure and the reader is entitled to see it.
     */
    const resolveOntologyKind = (kind: string): string => kind;

    /** The type name a usage is typed by, however the builder recorded it. */
    const typeNameOf = (el: MemoElement): string =>
        el.attributes?.actionType || el.attributes?.usageType || el.kind || '';

    // ─── A definition the project declares is a row, used or not ────────────
    //
    // The Model Explorer lists the model, and a definition nothing uses yet is work in progress, not
    // clutter: hiding it hides the thing the author is in the middle of. Only a definition that
    // comes from a dependency (the ontology's own) stays out until something uses it, because the
    // ontology already lists its kinds and listing every one doubled the catalog.
    //
    // Usages are never hidden. A usage whose type is missing from the model still takes its place,
    // so a dangling type shows up as a row to chase rather than as a silent absence. A definition's
    // usages are folded beneath it, in a Usages folder.
    const usedDefinitions = new Set<string>();
    for (const el of elements) {
        const typeName = typeNameOf(el);
        if (!typeName) continue;
        usedDefinitions.add(typeName);
        if (typeName.includes('::')) usedDefinitions.add(typeName.split('::').pop()!);
    }
    const earnsARow = (el: MemoElement): boolean =>
        !el.isDefinition
        || el.provenance?.declaration.origin !== 'dependency'
        || usedDefinitions.has(el.name)
        // A usage names its type by the name the definition declares; `name` is the label once one is authored.
        || (!!el.shortName && usedDefinitions.has(el.shortName))
        || usedDefinitions.has(el.id);

    const validElements = new Map<string, ExplorerElement>();
    for (const el of elements) {
        if (kindFilter && !kindFilter.has(el.kind)) continue;
        const sourceLayer = kindToLayerId[el.kind] ?? el.layer;
        const sourcePackage = kindToSubGroup[el.kind];
        if (isExplorerHiddenElement(el.kind, sourceLayer, sourcePackage)) continue;
        if (isPresentation(el) || isRelationship(el)) continue;
        if (!earnsARow(el)) continue;
        const isDef = !!el.isDefinition;
        const resolvedKind = resolveOntologyKind(el.kind);

        // The id a row shows is decided when the model is compiled; nothing here chooses one.
        const displayId = el.displayId ?? el.id;
        // Its label when it states one, else its declared name: memo-tools has already put that in `name`.
        const displayName = el.name;
        // Search matches what the row shows as well as the identifier behind it.
        if (lower && !displayName.toLowerCase().includes(lower) && !(el.shortName ?? '').toLowerCase().includes(lower) && !resolvedKind.toLowerCase().includes(lower)) continue;

        validElements.set(el.id, {
            ...el,
            name: displayName,
            __identifier: el.name,
            kind: resolvedKind,
            __isDef: isDef,
            __displayId: displayId,
        });
    }

    const nodes = new Map<string, TreeNode>();
    /** Every name a node answers to, so a relationship end resolves whichever it names. */
    const lookup = new Map<string, TreeNode>();
    for (const el of validElements.values()) {
        const node: TreeNode = { id: el.id, name: el.name, type: 'element', element: el, children: [] };
        nodes.set(el.id, node);
        for (const key of [el.id, el.shortId, el.__identifier, el.name, el.attributes?.providedId]) {
            if (key) lookup.set(key, node);
        }
    }

    // ─── Composition comes from `composes`, where the model states it ───────
    //
    // `owner` is SysML syntactic nesting, which a model authored as flat
    // packages with explicit composition relationships does not use — leaving
    // every element a root and the tree flat. Read `composes` first and fall
    // back to ownership.
    // Nest only where one kind OWNS the other. `composes` carries both meanings:
    // a function decomposes into functions, and a function is also composed to
    // the ActionUsage that performs it and to the hardware it is allocated to.
    // An operative action is DONE BY a system, not part of one — so nesting
    // every `composes` put a traceability action inside the function tree and a
    // Hazard inside the Risk that concerns it.
    const owns = buildOwnershipTest(registryKinds);
    const parentOf = new Map<string, string>();
    for (const rel of relationships) {
        if (!rel?.sourceId || !rel?.targetId) continue;
        const type = (rel.type ?? '').toLowerCase();
        if (type !== 'composes' && type !== 'compose') continue;
        const source = lookup.get(rel.sourceId);
        const target = lookup.get(rel.targetId);
        if (source?.element && target?.element && !owns(source.element, target.element)) continue;
        parentOf.set(target?.id ?? rel.targetId, source?.id ?? rel.sourceId);
    }

    // ─── Fold each usage into the definition it is a usage of ───────────────
    //
    // A definition and its usages are one thing seen twice. Showing them as
    // unrelated siblings in separate type folders is what made the catalog
    // read as duplicated. The definition keeps the row; its usages move into a
    // "Usages" folder beneath it.
    const definitionNodes = new Map<string, TreeNode>();
    for (const node of nodes.values()) {
        if (!node.element?.__isDef) continue;
        // A usage names its type by the name the definition DECLARES, which is not `name` once a label is authored.
        for (const key of [node.element.__identifier, node.element.name, node.element.id, node.element.shortName]) if (key) definitionNodes.set(key, node);
    }
    const canonical = (node: TreeNode | undefined): TreeNode | undefined => {
        if (!node || node.element?.__isDef || modes?.flat) return node;
        const typeName = node.element ? typeNameOf(node.element) : '';
        const definition = definitionNodes.get(typeName)
            ?? (typeName.includes('::') ? definitionNodes.get(typeName.split('::').pop()!) : undefined);
        return definition && definition !== node ? definition : node;
    };

    const foldedInto = new Map<string, TreeNode>();
    const usagesOf = new Map<string, TreeNode[]>();
    for (const node of nodes.values()) {
        const target = canonical(node);
        if (!target || target === node) continue;
        foldedInto.set(node.id, target);
        node.isUsage = true;
        usagesOf.set(target.id, [...(usagesOf.get(target.id) ?? []), node]);
    }
    // Re-point composition onto the rows that survived the fold.
    for (const [childId, parentId] of [...parentOf]) {
        const child = canonical(lookup.get(childId) ?? nodes.get(childId));
        const parent = canonical(lookup.get(parentId) ?? nodes.get(parentId));
        if (!child || !parent) continue;
        parentOf.delete(childId);
        if (child !== parent) parentOf.set(child.id, parent.id);
    }

    /** A model may state a cycle; nesting one would hang the render. */
    const isAncestor = (node: TreeNode, candidate: TreeNode): boolean => {
        let current: TreeNode | undefined = candidate;
        const seen = new Set<string>();
        while (current) {
            if (current.id === node.id) return true;
            if (seen.has(current.id)) return false;
            seen.add(current.id);
            const parentId = parentOf.get(current.id);
            current = parentId ? (lookup.get(parentId) ?? nodes.get(parentId)) : undefined;
        }
        return false;
    };

    const roots: TreeNode[] = [];
    for (const node of nodes.values()) {
        if (foldedInto.has(node.id)) continue;
        const el = node.element!;
        let parent: TreeNode | undefined;
        if (modes?.flat) { roots.push(node); continue; }

        const composedUnder = parentOf.get(node.id) ?? parentOf.get(el.shortId ?? '')
            ?? parentOf.get(el.id) ?? parentOf.get(el.attributes?.providedId ?? '');
        if (composedUnder) parent = lookup.get(composedUnder) ?? nodes.get(composedUnder);

        if (!parent && el.owner) parent = lookup.get(el.owner) ?? nodes.get(el.owner);

        // `parentAction` gets the same ownership test as `composes`, and for
        // the same reason. A ComponentFunction authored in
        // architecture/functional/ was arriving with its parentAction pointing
        // at an ActionUsage declared in traceability/ — the action that
        // PERFORMS the function, in another layer and another file. Nesting
        // under it filed a third of the functional decomposition under
        // Behavior, where nobody reading the functional analysis would find
        // it. A performer is not a container.
        if (!parent && el.parentAction) {
            const candidate = lookup.get(el.parentAction) ?? nodes.get(el.parentAction);
            if (candidate?.element && candidate !== node && !isAncestor(node, candidate)
                && owns(candidate.element, el)) parent = candidate;
        }

        // Last resort: the qualified name itself states the containment.
        if (!parent) {
            let qualified = el.id;
            while (qualified.includes('::')) {
                qualified = qualified.substring(0, qualified.lastIndexOf('::'));
                // A qualified prefix is an id. Matching it against display names put the content of a
                // package named like the project under the element whose label is the project's name.
                const candidate = nodes.get(qualified);
                if (candidate && candidate !== node && !isAncestor(node, candidate)) { parent = candidate; break; }
            }
        }

        parent = canonical(parent);
        if (!parent || parent === node || isAncestor(node, parent)) roots.push(node);
        else parent.children.push(node);
    }

    const sortNodes = (nodesToSort: TreeNode[]) => {
        nodesToSort.sort((a, b) => {
            // The Usages folder is part of the row above it, so it leads.
            if (!!a.isUsagesFolder !== !!b.isUsagesFolder) return a.isUsagesFolder ? -1 : 1;
            if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
            // Authored ids carry the reading order (SPEC-2 before SPEC-10),
            // which only a numeric collation preserves.
            const idOf = (node: TreeNode) =>
                String(node.element?.__displayId ?? node.element?.attributes?.providedId ?? node.name);
            return idOf(a).localeCompare(idOf(b), undefined, { numeric: true });
        });
        nodesToSort.forEach(node => sortNodes(node.children));
    };
    for (const [nodeId, usages] of usagesOf) {
        const definition = nodes.get(nodeId);
        if (!definition || usages.length === 0) continue;
        definition.children.push({
            id: `u:${nodeId}`,
            name: `Usages (${usages.length})`,
            type: 'folder',
            isUsagesFolder: true,
            children: usages,
        });
    }
    for (const node of nodes.values()) {
        sortNodes(node.children);
    }

    // ─── The layer an element reports, and the domain that layer sits in ────
    //
    // The layer comes from the ELEMENT. `kindToLayerId` is the ontology's TOP
    // namespace — `architecture`, `assurance` — which is the DOMAIN, not the
    // layer; `kindToSubGroup` is the directory under it and is what lines up
    // with the layer an element reports. `unknown` is not a layer, it is the
    // builder declining to name one, so those kinds sit directly under their
    // construct rather than in a folder called Unknown.
    // ─── Where an element belongs, entirely as the ontology declares ───────
    //
    // Three ways in, in order of how directly the ontology states it:
    //
    //   1. The kind. `layers` arrives classified, so a kind the ontology
    //      declares already names its domain and group.
    //   2. The layer read as a GROUP. The builder stamps the directory a kind
    //      was authored under, and for `architecture/logical/` that string is
    //      already the group.
    //   3. The layer read as a SOURCE NAMESPACE. `behavior` is the case that
    //      matters: it is not a group, and EXPL-011 places it in
    //      architecture/functional. The four native SysML kinds the builder
    //      synthesizes arrive this way and no other.
    //
    // An element none of the three place is left undeclared, and shown as
    // such. Inventing a home for it is what produced a `behavior` layer.
    const taxonomy = explorerTaxonomy(availableOntologies);
    const placeOfKind = (el: MemoElement): { domain: string; group: string } | undefined => {
        const byKind = taxonomy.byKind.get(el.kind);
        if (byKind) return byKind;
        const layer = normalizeLayerId(el.layer ?? '');
        if (!layer || layer === 'unknown') return undefined;
        const asGroup = taxonomy.groupDomain.get(layer);
        if (asGroup) return { domain: asGroup, group: layer };
        return taxonomy.placement.get(layer);
    };
    // The ontology files its core namespace under Assurance as controlled-artifact evidence. A definition a
    // project writes on top of the generic MemoPart (a stakeholder, a set of external systems) is not evidence:
    // it belongs to the architecture layer the project put it in. The package says which, by the layer its name
    // carries (`project_architecture_logical_external_systems` is logical, `..._operational_stakeholders_common`
    // is operational); a definition in a package that names none, such as a shared library, takes the layer of
    // the elements of the kind it defines.
    const layerOfPackage = (el: MemoElement): string | undefined => {
        for (const token of (el.package ?? '').split(/[:_]+/)) {
            const group = normalizeLayerId(token);
            if (group && taxonomy.groupDomain.get(group) === 'architecture') return group;
        }
        return undefined;
    };
    const layerOfKind = new Map<string, string>();
    for (const element of elements) {
        const group = layerOfPackage(element);
        if (group && !layerOfKind.has(element.kind)) layerOfKind.set(element.kind, group);
    }
    const placeOf = (el: MemoElement): { domain: string; group: string } | undefined => {
        const place = placeOfKind(el);
        if (place?.group === 'evidence' && el.isDefinition) {
            const group = layerOfPackage(el) ?? layerOfKind.get(el.name);
            if (group) return { domain: 'architecture', group };
        }
        return place;
    };
    const layerOf = (el: MemoElement): string => placeOf(el)?.group ?? '';
    const domainOf = (el: MemoElement): string => placeOf(el)?.domain ?? '';

    // ─── Inside a domain: the layer, then the kind ──────────────────────────
    //
    // The construct is NOT a level here. A reader looking for the operational
    // analysis wants everything in it — the actions, the parts that perform
    // them, the use cases — and splitting that by construct first scattered
    // one layer across six branches. The construct still decides what is a row
    // at all (a connection is an edge, a view is furniture); it just does not
    // organise the tree.
    const toSubGroups = (rootsList: TreeNode[], groupColor: string): ExplorerSubGroup[] => {
        const byLayer = new Map<string, Map<string, TreeNode[]>>();
        for (const root of rootsList) {
            const el = root.element!;
            const layer = kindToLayerId[el.kind] === 'artifacts'
                ? artifactCategory(el.kind, registryKinds.find(d => d.name === el.kind)?.superType)
                : layerOf(el);
            if (!byLayer.has(layer)) byLayer.set(layer, new Map());
            const byKind = byLayer.get(layer)!;
            byKind.set(el.kind, [...(byKind.get(el.kind) ?? []), root]);
        }

        // Kinds are not rolled up to a shared ancestor: a folder names the
        // type the element declares, and nothing above it. This is what keeps
        // ForkNode and JoinNode in folders of their own without an exclusion
        // rule naming them.
        const buckets = new Map<string, Map<string, TreeNode[]>>();
        for (const [layer, byKind] of byLayer.entries()) {
            const layerBuckets = new Map<string, TreeNode[]>();
            for (const [kind, kindRoots] of byKind.entries()) {
                const tree = [...kindRoots];
                sortNodes(tree);
                layerBuckets.set(kind, groupByElementPackage(tree));
            }
            buckets.set(layer, layerBuckets);
        }

        const kindOrder = new Map(registryKinds.map((definition, index) => [definition.name, index]));
        const layerTree = (kinds: Map<string, TreeNode[]>): TreeNode[] => {
            const roots = [...kinds.values()].flatMap(kindRoots => kindRoots);
            sortNodes(roots);
            const forest = (members: TreeNode[], idScope?: string) => buildPackageForest<TreeNode>(members, {
                packageFolders: modes?.packageFolders,
                idScope,
                packageOf: node => node.element?.package ?? node.element?.attributes?.['elementPackage'],
                kindOf: node => node.element?.kind ?? '',
                kindRank: kind => kindOrder.get(kind) ?? Number.MAX_SAFE_INTEGER,
                kindLabel: kind => kindFolderLabel(kind, registryKinds),
                // A kind's folder (`kf:<branch>|<kind>`) carries the extension the kind belongs to.
                folder: (id, name, children) => ({
                    id, name, type: 'folder', children,
                    tag: id.startsWith('kf:') ? kindExtensionTag(id.slice(id.lastIndexOf('|') + 1), registryKinds) : undefined,
                }),
                // An imported item says the folder it came from; that hierarchy shows as folders inside its package.
                folderPathOf: node => {
                    const raw = node.element?.attributes?.[SOURCE_FOLDER_ATTRIBUTE];
                    return raw ? raw.split('|').map((part: string) => part.trim()).filter(Boolean) : undefined;
                },
                // The attribute the person chose to split folders by.
                attributeOf: modes?.groupBy
                    ? node => {
                        const raw = node.element?.attributes?.[modes.groupBy!];
                        return raw ? raw.split('::').pop() : undefined;
                    }
                    : undefined,
            });
            // A requirement's type (software, hardware, ...) is part of what it is, so a folder per type
            // present comes first, above any package: requirements group by type whatever package declares
            // them and whether packages show. What has no type is listed as before.
            const typeOf = (node: TreeNode) => node.element?.attributes?.[REQUIREMENT_TYPE_ATTRIBUTE]?.split('::').pop();
            // The element type comes first and the package below it: a reader looks for "workflows", then for which
            // package they are in. With package folders off the forest already lists by kind alone.
            const byKindOnly = (members: TreeNode[]): TreeNode[] => {
                if (modes?.packageFolders === false) return forest(members);
                const kinds = [...new Set(members.map(node => node.element?.kind ?? ''))]
                    .sort((a, b) => (kindOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (kindOrder.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b));
                return kinds.map(kind => {
                    const ofKind = members.filter(node => (node.element?.kind ?? '') === kind);
                    return { id: `kt:${kind}`, name: kindFolderLabel(kind, registryKinds), tag: kindExtensionTag(kind, registryKinds), type: 'folder' as const, children: forest(ofKind, kind) };
                });
            };
            // A use case or workflow is clinical or system by its type, and what sits in a workflow is at that
            // level too (the model says which). Clinical comes first, then System, above the element type;
            // what is at neither level is listed as before.
            const byKind = (members: TreeNode[]): TreeNode[] => {
                const levelOf = modes?.levelOf;
                if (!levelOf) return byKindOnly(members);
                const at = (level: OperationalLevel) => members.filter(node => node.element && levelOf(node.element) === level);
                const clinical = at('clinical');
                const operational = at('operational');
                if (clinical.length + operational.length === 0) return byKindOnly(members);
                const rest = members.filter(node => !clinical.includes(node) && !operational.includes(node));
                const level = (id: string, name: string, of: TreeNode[]): TreeNode[] =>
                    of.length === 0 ? [] : [{ id: `lv:${id}`, name, type: 'folder' as const, children: byKindOnly(of) }];
                const label = modes?.levelLabel ?? ((at: string) => at.charAt(0).toUpperCase() + at.slice(1));
                return [...level('clinical', label('clinical'), clinical), ...level('operational', label('operational'), operational), ...byKindOnly(rest)];
            };
            const typed = roots.filter(node => typeOf(node));
            if (typed.length === 0) return byKind(roots);
            const types = [...new Set(typed.map(node => typeOf(node)!))].sort();
            const typeLabel = (type: string) => (type.length <= 3 ? type.toUpperCase() : type.charAt(0).toUpperCase() + type.slice(1));
            // What has no type (the user needs) is listed by its own kind, not by whichever package holds it.
            const untyped = roots.filter(node => !typeOf(node));
            const untypedKinds = [...new Set(untyped.map(node => node.element?.kind ?? ''))]
                .sort((a, b) => (kindOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (kindOrder.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b));
            return [
                ...types.map(type => ({
                    id: `rt:${type}`, name: typeLabel(type), type: 'folder' as const,
                    children: byKind(typed.filter(node => typeOf(node) === type)),
                })),
                ...untypedKinds.map(kind => ({
                    id: `uk:${kind}`, name: kindFolderLabel(kind, registryKinds), type: 'folder' as const,
                    children: forest(untyped.filter(node => node.element?.kind === kind)),
                })),
            ];
        };

        const isArtifactCategory = (id: string) => ARTIFACT_CATEGORIES.includes(id as never);
        return [...buckets.entries()]
            .sort(([a], [b]) => (isArtifactCategory(a) && isArtifactCategory(b))
                ? ARTIFACT_CATEGORIES.indexOf(a as never) - ARTIFACT_CATEGORIES.indexOf(b as never)
                : taxonomy.groupRank(a) - taxonomy.groupRank(b) || a.localeCompare(b))
            .map(([id, kinds]) => ({
                id,
                label: id ? (taxonomy.label(id) ?? LAYER_LABELS[id] ?? subGroupLabel(id)) : '',
                color: id
                    ? (taxonomy.color(id) ?? elementColors.layerColor(id))
                    : groupColor,
                kinds,
                tree: layerTree(byLayer.get(id)!),
            }));
    };

    const groups: { group: LayerGroup; subGroups: ExplorerSubGroup[] }[] = [];

    // A mode may list a root under groups of its own before the ontology's domains see it.
    const partitions = new Map<string, { partition: ExplorerPartition; roots: TreeNode[] }>();
    const unpartitioned: TreeNode[] = [];
    for (const root of roots) {
        const listed = modes?.partition?.(root.element!);
        if (!listed || listed.length === 0) { unpartitioned.push(root); continue; }
        for (const partition of listed) {
            const entry = partitions.get(partition.id) ?? { partition, roots: [] };
            entry.roots.push(root);
            partitions.set(partition.id, entry);
        }
    }
    const partitionGroups = [...partitions.values()]
        .sort((a, b) => a.partition.rank - b.partition.rank || a.partition.label.localeCompare(b.partition.label))
        .map(({ partition, roots: listed }) => ({
            partition,
            entry: {
                group: {
                    id: `mode:${partition.id}`, label: partition.label, color: partition.color,
                    kinds: [...new Set(listed.map(root => root.element!.kind))],
                },
                subGroups: toSubGroups(listed, partition.color),
            },
        }));
    for (const { partition, entry } of partitionGroups) if (partition.rank < 900) groups.push(entry);

    const byDomain = new Map<string, TreeNode[]>();
    const domainless: TreeNode[] = [];
    for (const root of unpartitioned) {
        const domain = domainOf(root.element!);
        if (!domain) { domainless.push(root); continue; }
        byDomain.set(domain, [...(byDomain.get(domain) ?? []), root]);
    }

    for (const [domain, domainRoots] of [...byDomain.entries()]
        .sort(([a], [b]) => taxonomy.domainRank(a) - taxonomy.domainRank(b) || a.localeCompare(b))) {
        const color = taxonomy.color(domain) ?? elementColors.layerColor(domain);
        groups.push({
            group: {
                id: `domain:${domain}`,
                label: taxonomy.label(domain) ?? subGroupLabel(domain),
                color,
                kinds: [...new Set(domainRoots.map(root => root.element!.kind))],
            },
            subGroups: toSubGroups(domainRoots, color),
        });
    }

    // ─── What the ontology does not place, split by whether SysML knows it ──
    //
    // Two different findings, and reading them as one hid the difference. An
    // element whose kind IS a SysML metaclass is valid SysML the ontology has
    // not classified — `EnumerationDefinition` is a real model's case, and the
    // question it raises is whether the ontology should classify it. An
    // element SysML does not know either is neither modelled nor standard, and
    // the question is what it is at all.
    //
    // The vocabulary is `SYSML_METACLASS_NAME_LIST`, generated from
    // SysML.ecore, so "is this SysML" is answered by the standard rather than
    // by a list maintained here.
    const sysmlRoots = domainless.filter(root => isSysmlMetaclass(root.element!.kind));
    const unknownRoots = domainless.filter(root => !isSysmlMetaclass(root.element!.kind));

    if (sysmlRoots.length > 0) {
        const sysmlColor = '#64748B';
        groups.push({
            group: {
                id: 'sysml',
                label: 'SysML — Not Classified by the Ontology',
                color: sysmlColor,
                kinds: [...new Set(sysmlRoots.map(root => root.element!.kind))],
            },
            subGroups: toSubGroups(sysmlRoots, sysmlColor),
        });
    }

    if (unknownRoots.length > 0) {
        const undefColor = '#F59E0B';
        groups.push({
            group: {
                id: 'undefined',
                label: 'Undefined — Neither Ontology nor SysML',
                color: undefColor,
                kinds: [...new Set(unknownRoots.map(root => root.element!.kind))],
            },
            subGroups: toSubGroups(unknownRoots, undefColor),
        });
    }

    for (const { partition, entry } of partitionGroups) if (partition.rank >= 900) groups.push(entry);

    return groups;
}


function ModelExplorerContent({ searchTerm }: { searchTerm: string }) {
    const navigate = useNavigate();
    // The explorer reads the workspace's model, not the domain's: it is what chooses the domain, and lists them all.
    const model = useWorkspaceModel();
    const selectedElementId = useModelStore(s => s.selectedElementId);
    const selectElement = useModelStore(s => s.selectElement);
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectedElementIds = useModelStore(s => s.selectedElementIds);
    const toggleElementSelection = useModelStore(s => s.toggleElementSelection);
    const selectAllElements = useModelStore(s => s.selectAllElements);
    const clearElementSelection = useModelStore(s => s.clearElementSelection);
    const moveElementToPackage = useModelStore(s => s.moveElementToPackage);
    const movePackage = useModelStore(s => s.movePackage);
    const validation = useScopedValidation();
    const availableOntologies = useModelStore(s => s.availableOntologies);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const setActiveMode = useModelStore(s => s.setActiveMode);
    const setSelectedOntologyKind = useModelStore(s => s.setSelectedOntologyKind);
    const registryKinds = model?.registries?.kinds ?? [];
    const explorerMode = useModelStore(s => s.explorerMode);
    const workspace = useModelStore(s => s.workspace);
    const membership = model?.workspaceMembership;
    const shared = useMemo(() => sharedIds(membership), [membership]);

    const selectElementAndNavigate = useCallback((id: string) => {
        selectElement(id);
        setActiveView({ type: 'element-detail', elementId: id });
        const el = model?.elements?.[id];
        if (el) navigate(elementUrl(el));
    }, [selectElement, setActiveView, model, navigate]);

    // The model tab has two readings. The CATALOG groups by layer and kind,
    // which is how you find an element you can name. The BREAKDOWN nests by
    // composition, which is how you read a system — a port belongs on its
    // component, not in a folder of every port in the model.
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const initializedTypeBranches = useRef(false);
    const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null);
    const [dragging, setDragging] = useState<{ id: string; kind: string } | null>(null);
    // The kinds listed are the store's, so the sidebar can open the explorer on an extension's kinds.
    const explorerKinds = useModelStore(s => s.explorerKinds);
    const setExplorerKinds = useModelStore(s => s.setExplorerKinds);
    const kindFilter = useMemo(() => new Set(explorerKinds), [explorerKinds]);
    const setKindFilter = (next: Set<string> | ((current: Set<string>) => Set<string>)) =>
        setExplorerKinds([...(typeof next === 'function' ? next(new Set(useModelStore.getState().explorerKinds)) : next)]);

    const toggleExpand = useCallback((key: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        setExpanded(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }, []);

    const onContextMenu = useCallback((e: React.MouseEvent, type: CtxMenuState['type'], id: string, kind?: string, extra?: Partial<CtxMenuState>) => {
        e.preventDefault();
        if (type === 'folder') {
            setCtxMenu({ x: e.clientX, y: e.clientY, ...folderMenuTarget(id), ...extra });
            return;
        }
        setCtxMenu({
            x: e.clientX,
            y: e.clientY,
            type,
            elementId: type === 'element' ? id : undefined,
            kind: kind || (type === 'kind' ? id.replace('k:', '').split(':').pop() : undefined),
            ...extra,
        });
    }, []);

    const groupBy = useModelStore(s => s.explorerSplit);
    const packageFolders = useModelStore(s => s.packageFolders);
    // The types worth filtering by: the ontology's element kinds the model has elements of. Enumerations,
    // attribute and metadata definitions are vocabulary, not elements, and a type with none is no filter.
    const [kindSearch, setKindSearch] = useState('');
    const kindCounts = useMemo(() => {
        const counts = new Map<string, number>();
        for (const element of Object.values(model?.elements ?? {})) counts.set(element.kind, (counts.get(element.kind) ?? 0) + 1);
        return counts;
    }, [model?.elements]);
    // The ontology's own element types the model holds: the catalog every type picker asks.
    const filterableKinds = useMemo(() => {
        const taxonomy = explorerTaxonomy(availableOntologies).byKind;
        return OntologyKindCatalog.of(model, name => taxonomy.has(name)).elementKinds({ withSubtypes: false });
    }, [model, availableOntologies]);
    const shownKinds = useMemo(() => {
        const words = kindSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
        return filterableKinds.filter(kind => words.every(word => `${kind.label ?? ''} ${kind.name}`.toLowerCase().includes(word)));
    }, [filterableKinds, kindSearch]);
    const explorerDomain = useModelStore(s => s.explorerDomain);
    const setExplorerDomain = useModelStore(s => s.setExplorerDomain);
    /** Choosing a domain starts afresh: the element that was open belongs to what was chosen before. */
    const chooseDomain = useOpenDomain();

    // Build the tree from the ontology registry and its source namespaces.
    const explorerSystems = useModelStore(s => s.explorerSystems);
    const systemFiltered = Boolean(explorerDomain && SYSTEM_FILTER_DOMAINS.has(explorerDomain) && explorerSystems.length > 0);
    const allocation = useModelStore(s => s.explorerAllocation);
    const allocationFiltered = explorerDomain === ALLOCATION_DOMAIN && allocation !== 'all';
    const shownElements = useMemo(() => {
        let all = Object.values(model?.elements ?? {});
        if (allocationFiltered) all = all.filter(el => allocationFilter(el.id, membership, allocation));
        if (!systemFiltered) return all;
        const chosen = new Set(explorerSystems);
        const unassigned = new Set(membership?.unassigned ?? []);
        return all.filter(el => (membership?.membership[el.id] ?? []).some(root => chosen.has(root))
            || (chosen.has(UNASSIGNED_SYSTEM) && unassigned.has(el.id)));
    }, [model?.elements, membership, explorerSystems, systemFiltered, allocationFiltered, allocation]);
    const groupTree = useMemo(
        () => model ? computeExplorerGroupTree(
            shownElements,
            searchTerm,
            model.registries?.kinds ?? [],
            availableOntologies,
            model.packages ?? [],
            kindFilter.size ? kindFilter : undefined,
            model.relationships ?? [],
            model.viewpoints ?? [],
            {
                partition: el => partitionsOf(el, { mode: explorerMode, membership, workspace }),
                flat: isFlatMode(explorerMode),
                groupBy: groupBy || undefined,
                packageFolders,
                levelOf: el => model.operationalLevels?.[el.id],
                levelLabel: level => operationalLevelLabel(useModelStore.getState().guide, level),
            },
        ) : [],
        [model, shownElements, searchTerm, availableOntologies, kindFilter, explorerMode, membership, workspace, groupBy, packageFolders],
    );

    // The domain the person opened the model on (Architecture, Assurance, ...) is the only group shown, and it is
    // open; the rest of the tree is one click away.
    const visibleGroups = useMemo(
        () => (explorerDomain ? groupTree.filter(entry => entry.group.id === `domain:${explorerDomain}`) : groupTree),
        [groupTree, explorerDomain],
    );
    useEffect(() => {
        if (!explorerDomain) return;
        setExpanded(current => new Set(current).add(`g:domain:${explorerDomain}`));
    }, [explorerDomain, groupTree.length]);

    // The explorer opens fully collapsed.
    //
    // Every type branch used to be opened once, on the theory that it saved a
    // click. With usages folded under their definitions and composition now
    // nesting the tree, opening every type branch renders most of the model at
    // once — the layer groups themselves scroll off the top, so the reader
    // cannot see what layers exist. Seed an empty set and let them open what
    // they came for; the ref still guards against re-seeding over their choice.
    useEffect(() => {
        if (initializedTypeBranches.current || groupTree.length === 0) return;
        initializedTypeBranches.current = true;
        setExpanded(new Set());
    }, [groupTree]);

    useEffect(() => {
        const expandSearchResults = () => {
            if (!searchTerm.trim()) return;
            const next = new Set<string>();
            for (const { group, subGroups } of groupTree) {
                next.add(`g:${group.id}`);
                for (const sub of subGroups) {
                    if (sub.id) next.add(`sg:${group.id}:${sub.id}`);
                    for (const kind of sub.kinds.keys()) next.add(`k:${group.id}:${sub.id ? `${sub.id}:` : ''}${kind}`);
                    // Every package and kind folder below the layer, and every element that has rows of its own.
                    const scope = `${group.id.startsWith('mode:') ? group.id : ''}|${sub.id}`;
                    const open = (nodes: TreeNode[]) => {
                        for (const node of nodes) {
                            if (node.children.length > 0) { next.add(`${scope}|${node.id}`); open(node.children); }
                        }
                    };
                    open(sub.tree);
                }
            }
            setExpanded(next);
        };
        const collapseTree = () => setExpanded(new Set());
        window.addEventListener('memo:expand-explorer-search', expandSearchResults);
        window.addEventListener('memo:collapse-explorer-tree', collapseTree);
        return () => {
            window.removeEventListener('memo:expand-explorer-search', expandSearchResults);
            window.removeEventListener('memo:collapse-explorer-tree', collapseTree);
        };
    }, [groupTree, searchTerm]);

    // ─── DnD Handlers ───

    const handleDragStart = useCallback((e: React.DragEvent, node: TreeNode, kind: string) => {
        setDragging({ id: node.id, kind });
        e.dataTransfer.setData('application/memo-node', JSON.stringify({
            id: node.id,
            type: node.type,
            kind: kind,
            name: node.name,
            elementId: node.element?.id,
            packageName: node.type === 'folder' ? folderPackage(node.id) : undefined
        }));
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const handleDragOver = useCallback((e: React.DragEvent, targetKind: string) => {
        if (dragging?.kind === targetKind) {
            e.preventDefault(); // Allow drop
            e.dataTransfer.dropEffect = 'move';
        }
    }, [dragging]);

    const handleDrop = useCallback((e: React.DragEvent, targetPackage: string, targetKind: string) => {
        e.preventDefault();
        setDragging(null);
        try {
            const data = JSON.parse(e.dataTransfer.getData('application/memo-node'));
            if (data.kind !== targetKind) return;

            // A drop is a containment change, so it is the same server write the
            // context menu makes — the tree updates when the model does.
            if (data.type === 'element') {
                void reportPackageResult(moveElementToPackage(data.elementId, targetPackage));
            } else if (data.type === 'folder') {
                if (targetPackage === data.packageName || targetPackage.startsWith(`${data.packageName}::`)) return;
                void reportPackageResult(movePackage(data.packageName, targetPackage));
            }
        } catch (err) {
            console.error('Drop error:', err);
        }
    }, [moveElementToPackage, movePackage]);

    // Violation counts per element
    const violationCounts = useMemo(() => {
        const counts = new Map<string, number>();
        if (validation) {
            for (const v of validation.violations) {
                counts.set(v.elementId, (counts.get(v.elementId) || 0) + 1);
            }
        }
        return counts;
    }, [validation]);

    // Collect all visible element IDs for "Select All Matching"
    const allVisibleElementIds = useMemo(() => {
        const ids: string[] = [];
        const countElements = (nodes: TreeNode[]) => {
            for (const n of nodes) {
                if (n.type === 'element' && n.element) ids.push(n.element.id);
                else countElements(n.children);
            }
        };
        for (const { subGroups } of groupTree) {
            for (const sub of subGroups) {
                for (const nodes of sub.kinds.values()) countElements(nodes);
            }
        }
        return ids;
    }, [groupTree]);

    const selectionCount = selectedElementIds.size;
    const deleteModelElements = useModelStore(s => s.deleteModelElements);
    const [bulkDeleting, setBulkDeleting] = useState(false);
    const deleteSelection = async () => {
        const ids = [...selectedElementIds];
        if (bulkDeleting || ids.length === 0 || !await confirmBulkElementDelete(ids.length)) return;
        setBulkDeleting(true);
        try {
            const { failed } = await deleteModelElements(ids);
            if (failed.length > 0) {
                await alertDialog(`${failed.length} of ${ids.length} could not be deleted:\n\n`
                    + failed.slice(0, 5).map(f => `${f.id}: ${f.error}`).join('\n')
                    + (failed.length > 5 ? `\n…and ${failed.length - 5} more.` : ''));
            }
        } finally {
            setBulkDeleting(false);
        }
    };

    if (explorerMode === 'navigator') {
        return (
            <div className="flex-1 flex flex-col overflow-hidden">
                {model && <SystemNavigator model={model} workspace={workspace} onSelect={selectElementAndNavigate} />}
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col overflow-hidden">
            {explorerMode === 'system' && membership?.missingSystem && (
                <div className="px-3 py-2 flex-shrink-0" style={{ background: '#FFFBEB', color: '#92400E', fontSize: FONT.xs }}>
                    This model declares no System, so nothing can be grouped by system (rule CR-ONT-084). Declare a part def that specializes System.
                </div>
            )}
            {explorerDomain && SYSTEM_FILTER_DOMAINS.has(explorerDomain) && <ExplorerSystemFilter />}
            <ExplorerTechnologyFilter />
            <details className="px-3 py-1.5 flex-shrink-0" style={{ borderBottom: `1px solid ${COLOR.border}`, fontSize: FONT.xs }}>
                <summary style={{ cursor: 'pointer', color: COLOR.secondary }}>Filter element types{kindFilter.size ? ` (${kindFilter.size})` : ''}</summary>
                <div className="mt-1">
                    <input
                        type="text" value={kindSearch} onChange={event => setKindSearch(event.target.value)} aria-label="Find an element type"
                        placeholder="Find a type…" className="w-full px-2 py-1 rounded mb-1"
                        style={{ border: `1px solid ${COLOR.border}`, fontSize: FONT.xs }}
                    />
                    <div className="flex gap-3 mb-1">
                        <button onClick={() => setKindFilter(new Set())} style={{ color: COLOR.accent, fontSize: FONT.xs }}>Show all</button>
                        {shownKinds.length > 0 && (
                            <button onClick={() => setKindFilter(new Set(shownKinds.map(kind => kind.name)))} style={{ color: COLOR.accent, fontSize: FONT.xs }}>
                                Only these {shownKinds.length}
                            </button>
                        )}
                    </div>
                    <div className="max-h-40 overflow-y-auto">
                        {shownKinds.map(kind => (
                            <label key={kind.name} className="flex items-center gap-1 py-0.5">
                                <input type="checkbox" checked={!kindFilter.size || kindFilter.has(kind.name)} onChange={() => setKindFilter(current => {
                                    const next = current.size ? new Set(current) : new Set(filterableKinds.map(def => def.name));
                                    if (next.has(kind.name)) next.delete(kind.name); else next.add(kind.name);
                                    return next;
                                })} />
                                <span className="flex-1 truncate">{kind.label || kind.name}</span>
                                <span style={{ color: COLOR.faint }}>{kindCounts.get(kind.name)}</span>
                            </label>
                        ))}
                        {shownKinds.length === 0 && <div style={{ color: COLOR.faint }}>No element type matches.</div>}
                    </div>
                </div>
            </details>
            {/* ── Multi-select toolbar ── */}
            {selectionCount > 0 && (
                <div
                    className="flex items-center gap-2 px-3 py-1.5 flex-shrink-0"
                    style={{ background: '#FFFBEB', borderBottom: '1px solid #FDE68A', fontSize: '12px' }}
                >
                    <span style={{ color: '#92400E', fontWeight: 600 }}>{selectionCount} selected</span>
                    <span style={{ color: '#B45309' }}>— Cmd/Ctrl+click to multi-select</span>
                    <button
                        onClick={() => void deleteSelection()}
                        disabled={bulkDeleting}
                        className="ml-auto px-2 py-0.5 rounded"
                        style={{ color: '#FFFFFF', background: '#DC2626', fontSize: '12px', fontWeight: 500, opacity: bulkDeleting ? 0.6 : 1 }}
                    >{bulkDeleting ? 'Deleting…' : 'Delete…'}</button>
                    <button
                        onClick={clearElementSelection}
                        className="px-2 py-0.5 rounded"
                        style={{ color: '#92400E', background: '#FDE68A', fontSize: '12px', fontWeight: 500 }}
                    >Clear</button>
                </div>
            )}
            {/* ── "Select all matching" when search is active ── */}
            {searchTerm && allVisibleElementIds.length > 0 && (
                <div
                    className="flex items-center gap-2 px-3 py-1"
                    style={{ background: '#F0F9FF', borderBottom: '1px solid #BAE6FD', fontSize: '12px' }}
                >
                    <span style={{ color: '#0369A1' }}>{allVisibleElementIds.length} matching</span>
                    <button
                        onClick={() => selectAllElements(allVisibleElementIds)}
                        className="ml-auto px-2 py-0.5 rounded"
                        style={{ color: '#0369A1', background: '#BAE6FD', fontSize: '12px', fontWeight: 500 }}
                    >Select All</button>
                </div>
            )}
            <SharedIdsContext.Provider value={shared}>
            <div className="flex-1 overflow-y-auto py-1" style={{ fontSize: FONT.explorer.item }}>
                {(() => {
                    // The model's domains, always offered: opening on one is not a one-way door, and All brings the rest back.
                    const domains = groupTree.filter(entry => entry.group.id.startsWith('domain:'));
                    if (domains.length < 2) return null;
                    const choices: { id: string | null; label: string }[] = [
                        { id: null, label: 'All' },
                        ...domains.map(entry => ({ id: entry.group.id.replace(/^domain:/, ''), label: entry.group.label })),
                    ];
                    return (
                        <div role="group" aria-label="Show domain" className="flex flex-wrap gap-1 px-3 py-1.5">
                            {choices.map(choice => {
                                const active = (explorerDomain ?? null) === choice.id;
                                return (
                                    <button key={choice.label} type="button" aria-pressed={active} onClick={() => chooseDomain(choice.id)}
                                        style={{
                                            fontSize: FONT.xs, padding: '2px 10px', borderRadius: 10, cursor: 'pointer',
                                            border: `1px solid ${active ? COLOR.primary : COLOR.border}`,
                                            background: active ? COLOR.primary : COLOR.surface, color: active ? COLOR.surface : COLOR.secondary,
                                        }}>{choice.label}</button>
                                );
                            })}
                        </div>
                    );
                })()}
                {visibleGroups.map(({ group, subGroups }) => {
                    const groupKey = `g:${group.id}`;
                    const isExpanded = expanded.has(groupKey);
                    const isUndefinedGroup = group.id === 'undefined';

                    const countSubGroup = countExplorerSubGroup;

                    const totalCount = subGroups.reduce((sum, sub) => sum + countSubGroup(sub), 0);

                    return (
                        <ExpandScopeContext.Provider key={group.id} value={group.id.startsWith('mode:') ? group.id : ''}>
                        <div className="mb-0.5">
                            {/* ── Group header (folder-like) ── */}
                            <div
                                className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none"
                                style={{
                                    margin: '0 4px', borderRadius: '4px',
                                    ...(isUndefinedGroup ? { background: '#FFF3CD' } : {}),
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = isUndefinedGroup ? '#FDE68A' : '#F0F0ED'}
                                onMouseLeave={e => e.currentTarget.style.background = isUndefinedGroup ? '#FFF3CD' : 'transparent'}
                                onClick={() => toggleExpand(groupKey)}
                                onContextMenu={e => onContextMenu(e, 'group', groupKey)}
                            >
                                <ChevronIcon expanded={isExpanded} size={14} color={group.color} />
                                {isUndefinedGroup
                                    ? <span style={{ fontSize: '14px', lineHeight: 1, flexShrink: 0 }}>⚠</span>
                                    : <FolderIcon open={isExpanded} color={group.color} />
                                }
                                <span
                                    className="font-semibold flex-1 truncate"
                                    style={{ color: isUndefinedGroup ? '#92400E' : COLOR.primary, fontSize: FONT.explorer.group }}
                                >
                                    {group.label}
                                </span>
                                <span
                                    className="px-1.5 py-0.5 rounded-full"
                                    style={{
                                        background: group.color + '25',
                                        color: group.color,
                                        fontSize: FONT.explorer.count,
                                        fontWeight: 600,
                                        minWidth: '20px',
                                        textAlign: 'center',
                                    }}
                                >
                                    {totalCount}
                                </span>
                            </div>

                            {/* ── Kind folders (shared by root kinds and sub-groups) ── */}
                            {(() => {
                            const renderKind = (kind: string, nodes: TreeNode[], subId: string) => {
                                const kindKey = `k:${group.id}:${subId ? subId + ':' : ''}${kind}`;
                                const isKindExpanded = expanded.has(kindKey);

                                // Find layer color for this kind from the first element found
                                const findLayer = (ns: TreeNode[]): string | undefined => {
                                    for (const n of ns) {
                                        if (n.type === 'element') return n.element?.layer;
                                        const l = findLayer(n.children);
                                        if (l) return l;
                                    }
                                };
                                const kindLayer = findLayer(nodes);
                                const layerColor = isUndefinedGroup ? '#F59E0B' : elementColors.kindColor(kind);
                                const hasOntologyKind = registryKinds.some(definition => definition.name === kind);

                                // Flat list of all element IDs in this kind (for select-all)
                                const collectIds = (ns: TreeNode[]): string[] =>
                                    ns.flatMap(n => n.type === 'element' && n.element ? [n.element.id] : collectIds(n.children));
                                const kindElementIds = collectIds(nodes);

                                return (
                                    <div
                                        key={kind}
                                        style={{ marginLeft: '16px' }}
                                        onDragOver={e => handleDragOver(e, kind)}
                                        onDrop={e => handleDrop(e, '', kind)}
                                    >
                                        <div
                                            className="group flex items-center gap-1.5 px-2 py-1 cursor-pointer select-none"
                                            style={{ borderRadius: '4px', margin: '0 4px' }}
                                            onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                            onClick={() => toggleExpand(kindKey)}
                                            onContextMenu={e => onContextMenu(e, 'kind', kindKey, kind)}
                                        >
                                            <ChevronIcon expanded={isKindExpanded} size={12} color={COLOR.muted} />
                                            <FolderIcon open={isKindExpanded} color={layerColor} />
                                            <span
                                                className="font-medium flex-1 truncate"
                                                style={{ color: isUndefinedGroup ? '#B45309' : COLOR.secondary, fontSize: FONT.explorer.kind }}
                                            >
                                                {kindFolderLabel(kind, model?.registries?.kinds ?? [])}
                                                {kindExtensionTag(kind, model?.registries?.kinds ?? []) ? <span style={{ color: COLOR.faint, fontWeight: 400, marginLeft: '6px' }} title={`A kind of the ${kindExtensionTag(kind, model?.registries?.kinds ?? [])} extension`}>{kindExtensionTag(kind, model?.registries?.kinds ?? [])}</span> : null}
                                                {isUndefinedGroup && <span style={{ color: '#F59E0B', marginLeft: '4px' }}>·</span>}
                                            </span>
                                            {/* Context actions expand to the left on hover; the count stays aligned right. */}
                                            <div className="flex max-w-0 items-center gap-1 overflow-hidden opacity-0 invisible pointer-events-none transition-all duration-150 group-hover:max-w-[4.5rem] group-hover:opacity-100 group-hover:visible group-hover:pointer-events-auto">
                                                <button
                                                    onClick={e => { e.stopPropagation(); selectAllElements(kindElementIds); }}
                                                    title="Select all elements of this type"
                                                    aria-label="Select all elements of this type"
                                                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-slate-100"
                                                    style={{ color: COLOR.faint, fontSize: '17px' }}
                                                >☑</button>
                                                {hasOntologyKind && isFeatureEnabled('ontology') && (
                                                    <button
                                                        onClick={e => {
                                                            e.stopPropagation();
                                                            for (const pkg of availableOntologies) {
                                                                for (const layer of pkg.layers) {
                                                                    if (layer.kinds.some(k => k.name === kind)) {
                                                                        setSelectedOntologyKind(kind);
                                                                        setExplorerTab('ontologies');
                                                                        setActiveMode('ontology');
                                                                        setActiveView({ type: 'ontology-detail', packageName: pkg.name, layerId: layer.id });
                                                                        return;
                                                                    }
                                                                }
                                                            }
                                                        }}
                                                        title="View type in Ontology"
                                                        aria-label="View type in Ontology"
                                                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-slate-100"
                                                        style={{ color: COLOR.faint, fontSize: '17px' }}
                                                    >⬡</button>
                                                )}
                                            </div>
                                            <ExplorerCountBadge
                                                count={kindElementIds.length}
                                                color={layerColor}
                                                title={`${kindElementIds.length} ${kindElementIds.length === 1 ? 'element' : 'elements'}`}
                                            />
                                        </div>

                                        {/* ── Recursive Tree Content ── */}
                                        {isKindExpanded && (
                                            <RecursiveTree
                                                nodes={nodes}
                                                level={0}
                                                expanded={expanded}
                                                toggleExpand={toggleExpand}
                                                selectedElementId={selectedElementId}
                                                selectElement={selectElementAndNavigate}
                                                selectedElementIds={selectedElementIds}
                                                toggleElementSelection={toggleElementSelection}
                                                violationCounts={violationCounts}
                                                baseColor={layerColor}
                                                onContextMenu={(e, type, id) => onContextMenu(e, type, id, kind)}
                                                onDragStart={(e, node) => handleDragStart(e, node, kind)}
                                                onDrop={(e, folderPath) => handleDrop(e, folderPath, kind)}
                                                isUndefined={isUndefinedGroup}
                                            />
                                        )}
                                    </div>
                                );
                            };

                            // The layer's packages and what they hold; the kind rows above stay for the
                            // groups that have no layer to split by package.
                            // A package or kind folder in a layer: the menu knows which kinds and elements are under it.
                            const layerMenu = (sub: ExplorerSubGroup, e: React.MouseEvent, type: CtxMenuState['type'], id: string) => {
                                const find = (nodes: TreeNode[]): TreeNode | undefined => {
                                    for (const node of nodes) {
                                        if (node.id === id) return node;
                                        const inner = find(node.children);
                                        if (inner) return inner;
                                    }
                                };
                                const node = type === 'element' ? undefined : find(sub.tree);
                                const members: ExplorerElement[] = [];
                                const walk = (nodes: TreeNode[]) => nodes.forEach(n => { if (n.type === 'element' && n.element) members.push(n.element); walk(n.children); });
                                if (node) walk(node.children);
                                const kinds = [...new Set(members.map(m => m.kind))];
                                const elementIds = members.map(m => m.id);
                                if (id.startsWith('kf:')) {
                                    const [, pkg, kind] = /^kf:([^|]*)\|(.+)$/.exec(id) ?? [];
                                    return onContextMenu(e, 'kind', id, kind, { packageName: pkg, elementIds });
                                }
                                if (id.startsWith('af:')) {
                                    return onContextMenu(e, 'folder', id, undefined, { packageName: folderPackage(id), kinds, elementIds });
                                }
                                return onContextMenu(e, type, id, undefined, { kinds, elementIds });
                            };
                            const renderLayerTree = (sub: ExplorerSubGroup) => (
                                <ExpandScopeContext.Provider value={`${group.id.startsWith('mode:') ? group.id : ''}|${sub.id}`}>
                                    <div style={{ marginLeft: '8px' }}>
                                        <RecursiveTree
                                            nodes={sub.tree}
                                            level={0}
                                            expanded={expanded}
                                            toggleExpand={toggleExpand}
                                            selectedElementId={selectedElementId}
                                            selectElement={selectElementAndNavigate}
                                            selectedElementIds={selectedElementIds}
                                            toggleElementSelection={toggleElementSelection}
                                            violationCounts={violationCounts}
                                            baseColor={sub.color}
                                            onContextMenu={(e, type, id) => layerMenu(sub, e, type, id)}
                                            onDragStart={(e, node) => handleDragStart(e, node, '')}
                                            onDrop={(e, folderPath) => handleDrop(e, folderPath, '')}
                                            isUndefined={isUndefinedGroup}
                                        />
                                    </div>
                                </ExpandScopeContext.Provider>
                            );
                            if (!isExpanded) return null;
                            return subGroups.map(sub => {
                                // Kinds the builder gave no layer render flat,
                                // straight under the domain.
                                if (!sub.id) {
                                    return (
                                        <div key="__root">
                                            {Array.from(sub.kinds.entries()).map(([kind, nodes]) => renderKind(kind, nodes, ''))}
                                        </div>
                                    );
                                }
                                const subKey = `sg:${group.id}:${sub.id}`;
                                const isSubExpanded = expanded.has(subKey);
                                const subCount = countSubGroup(sub);
                                return (
                                    <div key={sub.id} style={{ marginLeft: '16px' }}>
                                        {/* ── Namespace sub-group header (e.g. Risk within Architecture) ── */}
                                        <div
                                            className="flex items-center gap-1.5 px-2 py-1 cursor-pointer select-none"
                                            style={{ borderRadius: '4px', margin: '0 4px' }}
                                            onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                            onClick={() => toggleExpand(subKey)}
                                        >
                                            <ChevronIcon expanded={isSubExpanded} size={13} color={sub.color} />
                                            <FolderIcon open={isSubExpanded} color={sub.color} />
                                            <span
                                                className="font-semibold flex-1 truncate"
                                                style={{ color: COLOR.primary, fontSize: FONT.explorer.kind }}
                                            >
                                                {sub.label}
                                            </span>
                                            <span
                                                className="px-1.5 py-0.5 rounded-full"
                                                style={{
                                                    background: sub.color + '25',
                                                    color: sub.color,
                                                    fontSize: FONT.explorer.count,
                                                    fontWeight: 600,
                                                    minWidth: '20px',
                                                    textAlign: 'center',
                                                }}
                                            >
                                                {subCount}
                                            </span>
                                        </div>
                                        {isSubExpanded && renderLayerTree(sub)}
                                    </div>
                                );
                            });
                            })()}
                        </div>
                        </ExpandScopeContext.Provider>
                    );
                })}
            </div>
            </SharedIdsContext.Provider>
            {ctxMenu && <ElementContextMenu menu={ctxMenu} onClose={() => setCtxMenu(null)} />}
        </div>
    );
}

// ─── View Explorer ───────────────────────────────────────────────────────────

function DiagramTypeBadge({ diagram }: { diagram: DiagramDTO }) {
    const viewMeta = viewNaming(diagram);
    if (viewMeta && !['afd', 'ofd', 'ffd'].includes(diagram.diagramType.toLowerCase())) {
        return (
            <span className="px-1.5 py-0.5 rounded font-semibold"
                style={{ background: viewMeta.color + '20', color: viewMeta.color, fontSize: FONT.badge }}
                title={viewMeta.fullName}
            >
                {viewMeta.code}
            </span>
        );
    }
    const resolvedType = ['afd', 'ofd', 'ffd'].includes(diagram.diagramType.toLowerCase())
        ? resolveActionFlowDiagramType(diagram)
        : diagram.diagramType;
    const meta = DIAGRAM_TYPE_META[resolvedType];
    if (!meta) return null;
    return (
        <span className="px-1.5 py-0.5 rounded font-semibold"
            style={{ background: meta.color + '20', color: meta.color, fontSize: FONT.badge }}
            title={meta.fullName}
        >
            {meta.code}
        </span>
    );
}

// ─── New Diagram Modal ───────────────────────────────────────────────────────

function NewDiagramModal({ viewpointId, onClose }: { viewpointId: string; onClose: () => void }) {
    const createDiagram = useModelStore(s => s.createDiagram);
    const [name, setName] = useState('Untitled');
    const [diagramType, setDiagramType] = useState('bdd');
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [onClose]);

    const handleCreate = () => {
        if (!name.trim()) return;
        createDiagram({ name: name.trim(), diagramType, viewpointId });
        onClose();
    };

    return (
        <div
            ref={ref}
            className="fixed z-50 rounded-lg overflow-hidden py-3 px-4"
            style={{
                top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
                background: '#FFFFFF', border: '1px solid #E5E7EB',
                boxShadow: '0 8px 32px rgba(0,0,0,0.16)', minWidth: '300px',
            }}
        >
            <div className="font-semibold mb-3" style={{ color: COLOR.primary, fontSize: '13px' }}>New Model View</div>
            <label className="block mb-1" style={{ fontSize: FONT.xs, color: COLOR.secondary }}>Name</label>
            <input
                autoFocus
                value={name}
                onChange={e => setName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') onClose(); }}
                className="w-full px-3 py-2 rounded-lg mb-3 focus:outline-none"
                style={{ background: '#F9F9F8', border: '1px solid #E5E7EB', color: COLOR.primary, fontSize: '13px' }}
            />
            <label className="block mb-1" style={{ fontSize: FONT.xs, color: COLOR.secondary }}>Type</label>
            <select
                value={diagramType}
                onChange={e => setDiagramType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg mb-4 focus:outline-none"
                style={{ background: '#F9F9F8', border: '1px solid #E5E7EB', color: COLOR.primary, fontSize: '13px' }}
            >
                {Object.entries(DIAGRAM_TYPE_META).map(([key, meta]) => (
                    <option key={key} value={key}>{meta.fullName} ({meta.code})</option>
                ))}
            </select>
            <div className="flex gap-2 justify-end">
                <button onClick={onClose} className="px-3 py-1.5 rounded" style={{ fontSize: '12px', color: COLOR.secondary, background: '#F0F0ED' }}>Cancel</button>
                <button onClick={handleCreate} className="px-3 py-1.5 rounded font-medium" style={{ fontSize: '12px', color: '#FFFFFF', background: COLOR.accent }}>Create</button>
            </div>
        </div>
    );
}

// ─── Collapsible sub-section inside a viewpoint ──────────────────────────────

/**
 * Buckets the view deriver invents for views it cannot file under a real
 * viewpoint: `__unassigned` for a missing viewpointDefinition binding,
 * `__model` for renderer samples. Neither is authored in the model, so neither
 * is shown as a viewpoint — both land in Uncategorized.
 */
const SYNTHETIC_VIEWPOINT_IDS = new Set(['__unassigned', '__model']);

/** Expansion key for the Uncategorized section; shared with the /viewpoints page. */
const FEATURE_VP_PREFIX = 'fvp:';
/** Pixels a composed element sits to the right of the element that composes it. */
const ELEMENT_INDENT = 16;
export const UNCATEGORIZED_ID = '__uncategorized';

/**
 * Order viewpoints by their authored MEMO V-model placement. Architecture is
 * read top-to-bottom, followed by the left-to-right assurance disciplines.
 * Viewpoints outside those lanes remain alphabetic rather than receiving a
 * UI-invented place in the ontology.
 */
export function sortViewpointsByOntologyLayer(viewpoints: ViewpointDTO[]): ViewpointDTO[] {
    const laneRank = (viewpoint: ViewpointDTO) =>
        viewpoint.explorerLane === 'architecture' ? 0
            : viewpoint.explorerLane === 'assurance' ? 1
                : 2;
    return viewpoints.slice().sort((a, b) => {
        const laneDifference = laneRank(a) - laneRank(b);
        if (laneDifference !== 0) return laneDifference;
        if (laneRank(a) < 2) {
            const orderDifference = (a.explorerOrder ?? Number.MAX_SAFE_INTEGER)
                - (b.explorerOrder ?? Number.MAX_SAFE_INTEGER);
            if (orderDifference !== 0) return orderDifference;
        }
        return a.label.localeCompare(b.label);
    });
}

/**
 * Drop the leading word every viewpoint label shares.
 *
 * Inside one product's model the system name is on every label ("Pump
 * Cybersecurity Viewpoint", "Pump Functional Viewpoint", …) where it
 * distinguishes nothing and costs the width that the actual subject needs. A
 * prefix only counts as noise when *all* of them carry it, so a model with a
 * genuine "Pump …" viewpoint alongside others is left alone.
 */
export function stripSharedLabelPrefix(labels: string[]): string[] {
    if (labels.length < 2) return labels;
    const first = labels[0].split(' ');
    if (first.length < 2) return labels;
    const prefix = first[0];
    const shared = labels.every(l => {
        const words = l.split(' ');
        return words.length > 1 && words[0] === prefix;
    });
    return shared ? labels.map(l => l.slice(prefix.length + 1)) : labels;
}

/**
 * Split the model's views into the viewpoints that claim them and everything
 * left over.
 *
 * Uncategorized is computed by subtraction, not by looking for the synthetic
 * ids: a view whose viewpointId resolves to no viewpoint at all is just as
 * unfiled as one with no binding, and must not disappear from the tree.
 */
export function partitionViewsByViewpoint(model: MemoModelDTO | null): {
    viewpoints: ViewpointDTO[];
    uncategorized: DiagramDTO[];
} {
    const viewpoints = sortViewpointsByOntologyLayer(
        (model?.viewpoints ?? []).filter(vp => !SYNTHETIC_VIEWPOINT_IDS.has(vp.id)),
    );

    const claimed = new Set<string>();
    for (const vp of viewpoints) {
        for (const diagram of getDiagramsForViewpoint(model, vp.id)) claimed.add(diagram.id);
    }
    return {
        viewpoints,
        uncategorized: (model?.diagrams ?? []).filter(diagram => !claimed.has(diagram.id)),
    };
}

/**
 * Arrange viewpoints into the tree they declare.
 *
 * Viewpoints nest, for system-of-systems modelling: the viewpoint that frames
 * the whole system of systems declares one viewpoint per constituent system. A
 * viewpoint whose parent is not in this model is a root — the tree must never
 * drop a viewpoint because the parent it names is absent — and a viewpoint that
 * names itself, or takes part in a cycle, is a root for the same reason.
 */
export function buildViewpointTree(viewpoints: ViewpointDTO[]): {
    rootViewpoints: ViewpointDTO[];
    viewpointChildren: Map<string, ViewpointDTO[]>;
} {
    const byId = new Map(viewpoints.map(vp => [vp.id, vp]));
    const parentOf = (vp: ViewpointDTO): string | undefined => {
        const seen = new Set<string>([vp.id]);
        for (let cursor = vp.parentId; cursor; cursor = byId.get(cursor)?.parentId) {
            if (seen.has(cursor)) return undefined;
            seen.add(cursor);
        }
        return vp.parentId && byId.has(vp.parentId) ? vp.parentId : undefined;
    };

    const viewpointChildren = new Map<string, ViewpointDTO[]>();
    const rootViewpoints: ViewpointDTO[] = [];
    for (const vp of viewpoints) {
        const parent = parentOf(vp);
        if (parent) viewpointChildren.set(parent, [...(viewpointChildren.get(parent) ?? []), vp]);
        else rootViewpoints.push(vp);
    }
    return { rootViewpoints, viewpointChildren };
}

export interface ViewPackageNode {
    id: string;
    name: string;
    children: ViewPackageNode[];
    diagrams: DiagramDTO[];
}
type PackagedDiagram = DiagramDTO & { package?: string };

/** Build Viewpoints navigation from SysML package ownership, never file paths. */
/** The domain whose explorer offers the allocated / not allocated / all toggle. */
const ALLOCATION_DOMAIN = 'architecture';

/** Domains opened from the navigation that offer a filter by system: what is built, and what it is checked against. */
const SYSTEM_FILTER_DOMAINS: ReadonlySet<string> = new Set(['architecture', 'assurance']);

/** The attribute that says what a requirement is about (software, hardware, ...). */
const REQUIREMENT_TYPE_ATTRIBUTE = 'requirementType';
/** Where an imported element was in its source: a path of folder names joined by `|`, outermost first. */
const SOURCE_FOLDER_ATTRIBUTE = 'sourceFolder';

/** A long identifier breaks after its underscores, so a row wraps between words, not inside one. */
function breakAfterUnderscores(name: string): React.ReactNode[] {
    return name.split('_').flatMap((word, i, all) => i < all.length - 1 ? [word + '_', <wbr key={i} />] : [word]);
}

export function buildViewPackageTree(diagrams: PackagedDiagram[], packages: readonly string[] = []): ViewPackageNode[] {
    const root: ViewPackageNode[] = [];
    // A package is a folder whether or not a view is in it yet, so a caller that
    // wants somewhere to put the first one names the packages to show.
    for (const name of packages) {
        let level = root;
        let path = '';
        for (const segment of name.split('::').filter(Boolean)) {
            path = path ? `${path}::${segment}` : segment;
            let node = level.find(candidate => candidate.id === path);
            if (!node) {
                node = { id: path, name: segment, children: [], diagrams: [] };
                level.push(node);
            }
            level = node.children;
        }
    }
    for (const diagram of diagrams) {
        let level = root;
        let path = '';
        let owner: ViewPackageNode | undefined;
        for (const segment of (diagram.package ?? '').split('::').filter(Boolean)) {
            path = path ? `${path}::${segment}` : segment;
            let node = level.find(candidate => candidate.id === path);
            if (!node) {
                node = { id: path, name: segment, children: [], diagrams: [] };
                level.push(node);
            }
            owner = node;
            level = node.children;
        }
        if (level === root) {
            // A view without a package remains reachable but is never assigned
            // a path based on the source file.
            let node = root.find(candidate => candidate.id === '__unpackaged');
            if (!node) {
                node = { id: '__unpackaged', name: 'No owning package', children: [], diagrams: [] };
                root.push(node);
            }
            node.diagrams.push(diagram);
        } else owner!.diagrams.push(diagram);
    }
    const sort = (nodes: ViewPackageNode[]) => {
        nodes.sort((a, b) => a.name.localeCompare(b.name));
        nodes.forEach(node => { node.diagrams.sort((a, b) => a.name.localeCompare(b.name)); sort(node.children); });
    };
    sort(root);
    return root;
}

function ViewExplorerContent({ searchTerm }: { searchTerm: string }) {
    const model = useModelStore(s => s.model);
    const activeView = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const selectViewpoint = useModelStore(s => s.selectViewpoint);
    const dashboards = useModelStore(s => s.dashboards);
    const deleteDiagram = useModelStore(s => s.deleteDiagram);
    const deleteViewpoint = useModelStore(s => s.deleteViewpoint);
    const createPackage = useModelStore(s => s.createPackage);
    const moveElementToPackage = useModelStore(s => s.moveElementToPackage);
    const navigate = useNavigate();

    /**
     * Move one view's declaration into a package.
     *
     * The views tree already groups by owning package — it just had no way to
     * change one, so a package created here grouped nothing. This addresses the
     * view's own element rather than its authored id, which is why the DTO now
     * carries `elementId`.
     */
    const moveViewToPackage = async (diagram: DiagramDTO) => {
        if (!diagram.elementId) return;
        const target = await askText(
            `Move “${diagram.name}” into which package? (qualified name, e.g. Views::Safety)`,
            diagram.package ?? '');
        if (target === null) return;
        void reportPackageResult(moveElementToPackage(diagram.elementId, target.trim()));
    };

    /**
     * The package a new grouping package should be created under: the one this
     * viewpoint's views already live in. Creating it at the project root — what
     * this button used to do — produced a package no view could be filed into
     * without retyping a qualified name.
     */
    const packageForViewpoint = (viewpointId: string): string | undefined => {
        const packages = getDiagramsForViewpoint(model, viewpointId)
            .map(diagram => diagram.package)
            .filter((name): name is string => Boolean(name));
        if (packages.length === 0) return undefined;
        const counts = new Map<string, number>();
        for (const name of packages) counts.set(name, (counts.get(name) ?? 0) + 1);
        // The commonest owner, and on a tie the shorter path: the more general
        // package is the safer place to hang a new grouping one.
        return [...counts.entries()].sort((a, b) =>
            b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0]))[0][0];
    };

    // Viewpoint folders start collapsed, including Uncategorized: a project can
    // contain many views and the Explorer should first present the hierarchy.
    const [expandedVps, setExpandedVps] = useState<Set<string>>(new Set());
    const [newDiagramVp, setNewDiagramVp] = useState<string | null>(null);
    const [packageMenu, setPackageMenu] = useState<CtxMenuState | null>(null);

    const toggleExpand = (id: string) => {
        setExpandedVps(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    // Views are organised by the viewpoint they conform to. `__unassigned` and
    // `__model` are synthetic buckets the deriver produces for views with no
    // viewpoint binding and for renderer samples — neither is a real viewpoint,
    // so both are folded into a single Uncategorized section rendered last.
    // The role narrows which viewpoints are listed; partitioning stays over
    // every viewpoint, so a hidden viewpoint's views do not turn up as
    // Uncategorized.
    const role = useModelStore(s => s.role);
    const roleViews = useModelStore(s => s.methodology?.roleViews);
    const { viewpoints, uncategorized: uncategorizedDiagrams } = useMemo(() => {
        const partition = partitionViewsByViewpoint(model);
        return { ...partition, viewpoints: viewpointsVisibleToRole(partition.viewpoints, role, roleViews) };
    }, [model, role, roleViews]);
    // A feature is a viewpoint of its own, and a view that belongs to a feature is listed under
    // it and not under a global viewpoint: global viewpoints are feature-agnostic.
    const { features: featureVps, featureSpecific } = useMemo(() => featureViewpoints(model), [model]);
    const globalDiagramsFor = (viewpointId: string) =>
        getDiagramsForViewpoint(model, viewpointId).filter(d => !featureSpecific.has(d.id));
    // Display labels only — vp.label stays the authored title everywhere else.
    const viewpointLabels = useMemo(() => {
        const stripped = stripSharedLabelPrefix(viewpoints.map(vp => vp.label));
        return new Map(viewpoints.map((vp, index) => [vp.id, stripped[index]]));
    }, [viewpoints]);

    const { rootViewpoints, viewpointChildren } = useMemo(
        () => buildViewpointTree(viewpoints),
        [viewpoints],
    );

    const filterDiagrams = (diagrams: DiagramDTO[]): DiagramDTO[] => {
        if (!searchTerm) return diagrams;
        const lower = searchTerm.toLowerCase();
        return diagrams.filter(d =>
            d.name.toLowerCase().includes(lower) ||
            d.diagramType.toLowerCase().includes(lower)
        );
    };

    const selectedDiagramId = activeView.type === 'diagram' ? activeView.diagramId : null;

    // Auto-expand the viewpoint tree to reveal the currently active diagram
    useEffect(() => {
        if (!selectedDiagramId || !model) return;

        const diagram = model.diagrams?.find(d => d.id === selectedDiagramId);
        if (!diagram) return;

        // A feature-specific view lives under its feature viewpoint(s).
        const owningFeatures = featureVps.filter(fv => fv.diagrams.some(d => d.id === selectedDiagramId));
        if (owningFeatures.length > 0) {
            const pkgParts = ((diagram as PackagedDiagram).package ?? '').split('::').filter(Boolean);
            setExpandedVps(prev => {
                const next = new Set(prev);
                for (const fv of owningFeatures) {
                    const key = `${FEATURE_VP_PREFIX}${fv.featureId}`;
                    next.add(key);
                    let path = '';
                    for (const part of pkgParts) { path = path ? `${path}::${part}` : part; next.add(`vp-pkg:${key}:${path}`); }
                }
                return next;
            });
            return;
        }

        const vpId = diagram.viewpointId;
        const owningVp = vpId ? viewpoints.find(vp => vp.id === vpId) : undefined;

        if (!owningVp) {
            if (uncategorizedDiagrams.some(d => d.id === selectedDiagramId)) {
                setExpandedVps(prev => {
                    if (prev.has(UNCATEGORIZED_ID)) return prev;
                    const next = new Set(prev);
                    next.add(UNCATEGORIZED_ID);
                    return next;
                });
            }
            return;
        }

        const toExpand: string[] = [];
        const byId = new Map(viewpoints.map(vp => [vp.id, vp]));
        let cursor: string | undefined = owningVp.id;
        const seen = new Set<string>();
        while (cursor && byId.has(cursor) && !seen.has(cursor)) {
            seen.add(cursor);
            toExpand.push(cursor);
            cursor = byId.get(cursor)!.parentId ?? undefined;
        }

        const pkg = (diagram as PackagedDiagram).package;
        if (pkg) {
            const parts = pkg.split('::').filter(Boolean);
            let path = '';
            for (const part of parts) {
                path = path ? `${path}::${part}` : part;
                toExpand.push(`vp-pkg:${owningVp.id}:${path}`);
            }
        }

        setExpandedVps(prev => {
            const next = new Set(prev);
            let changed = false;
            for (const id of toExpand) {
                if (!next.has(id)) { next.add(id); changed = true; }
            }
            return changed ? next : prev;
        });
    }, [selectedDiagramId, model, viewpoints, uncategorizedDiagrams, featureVps]);

    // Keep the explorer consistent with the Viewpoints landing page: every
    // unbound view still needs a visible route to open it.
    const uncategorizedViews = filterDiagrams(uncategorizedDiagrams.filter(d => !featureSpecific.has(d.id)));

    /** Fallback clubbing for uncategorized views, which have no authored group. */
    const uncategorizedByLayer = useMemo(() => {
        const groups = new Map<string, DiagramDTO[]>();
        for (const diagram of uncategorizedViews) {
            const layers = (diagram.elementIds ?? [])
                .map(id => model?.elements[id]?.layer)
                .filter((layer): layer is string => Boolean(layer));
            const layer = [...layers].sort((a, b) => {
                const aIndex = LAYER_ORDER.indexOf(a as typeof LAYER_ORDER[number]);
                const bIndex = LAYER_ORDER.indexOf(b as typeof LAYER_ORDER[number]);
                return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
            })[0] ?? 'other';
            groups.set(layer, [...(groups.get(layer) ?? []), diagram]);
        }
        return [...groups.entries()].sort(([a], [b]) => {
            const aIndex = LAYER_ORDER.indexOf(a as typeof LAYER_ORDER[number]);
            const bIndex = LAYER_ORDER.indexOf(b as typeof LAYER_ORDER[number]);
            return (aIndex < 0 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex < 0 ? Number.MAX_SAFE_INTEGER : bIndex);
        });
    }, [uncategorizedViews, model?.elements]);

    /** A matrix view is selected when its screen is open on it, not when it is the open diagram. */
    const isMatrixSelected = (diag: DiagramDTO): boolean => {
        const screen = matrixScreenOf(diag);
        return Boolean(screen && diag.elementId && activeView.type === screen
            && (activeView as { definitionId?: string }).definitionId === diag.elementId);
    };

    const renderDiagramList = (diagrams: DiagramDTO[], vpId: string) => (
        diagrams.map(diag => (
            <DiagramRow
                key={diag.id}
                diag={diag}
                onSelect={() => {
                    // A matrix view opens on its own screen, on exactly this definition.
                    const screen = matrixScreenOf(diag);
                    if (screen && diag.elementId) {
                        const view = { type: screen, definitionId: diag.elementId } as const;
                        setActiveView(view);
                        navigate(viewToPath(view) ?? `/${screen}`);
                        return;
                    }
                    setActiveView({ type: 'diagram', diagramId: diag.id });
                    selectViewpoint(vpId === '__model' || vpId.startsWith(FEATURE_VP_PREFIX) ? null : vpId);
                    navigate(diagramUrl(diag.diagramType, diag.shortId ?? diag.id));
                }}
                isSelected={matrixScreenOf(diag) ? isMatrixSelected(diag) : selectedDiagramId === diag.id}
                onDelete={!diag.auto || (matrixScreenOf(diag) && diag.elementId) ? async () => { if (await confirmViewDelete(diag.name)) deleteDiagram(diag.id); } : undefined}
                onMoveToPackage={diag.elementId ? () => moveViewToPackage(diag) : undefined}
            />
        ))
    );

    const packageFolders = useModelStore(state => state.packageFolders);
    const renderGroupedDiagramList = (diagrams: DiagramDTO[], vpId: string) => {
        const packageTree = buildViewPackageTree(diagrams);
        // A package is a folder, not a caption. It was rendered as a bare label
        // with its views always expanded, so a viewpoint holding several
        // packages became one long unbreakable list — the tree could show the
        // grouping but not use it. Same chevron, folder icon and count badge as
        // the model tree, so one thing looks like one thing across the explorer.
        const countIn = (node: ViewPackageNode): number =>
            node.diagrams.length + node.children.reduce((total, child) => total + countIn(child), 0);
        const renderPackage = (node: ViewPackageNode, depth = 0): React.ReactNode => {
            const key = `vp-pkg:${vpId}:${node.id}`;
            const isExpanded = expandedVps.has(key);
            return (
                <div key={node.id} style={{ marginLeft: depth ? '12px' : 0 }}>
                    <button
                        type="button"
                        onClick={() => toggleExpand(key)}
                        onContextMenu={node.id === '__unpackaged' ? undefined : (e => {
                            e.preventDefault();
                            setPackageMenu({ x: e.clientX, y: e.clientY, type: 'view-package', packageName: node.id });
                        })}
                        aria-expanded={isExpanded}
                        className="w-full flex items-center gap-1.5 px-2 py-1 font-semibold"
                        style={{
                            background: 'none', border: 0, cursor: 'pointer',
                            color: COLOR.muted, fontSize: FONT.explorer.group, textAlign: 'left',
                        }}
                    >
                        <ChevronIcon expanded={isExpanded} size={12} color={COLOR.muted} />
                        <FolderIcon open={isExpanded} color={COLOR.muted} pkg={node.id !== '__unpackaged'} />
                        {/* A package name is long and what tells two apart is its tail, which a truncating row cuts: wrap it, and the qualified name is the tooltip. */}
                        <span className="flex-1 min-w-0" style={{ overflowWrap: 'anywhere' }} title={node.id === '__unpackaged' ? undefined : node.id}>{breakAfterUnderscores(node.name)}</span>
                        <ExplorerCountBadge count={countIn(node)} color={COLOR.muted} />
                    </button>
                    {isExpanded && (
                        <>
                            {node.id !== '__unpackaged' && renderPackageDashboardRow(node.id, vpId)}
                            <div style={{ marginLeft: '8px' }}>{renderDiagramList(node.diagrams, vpId)}</div>
                            {node.children.map(child => renderPackage(child, depth + 1))}
                        </>
                    )}
                </div>
            );
        };
        // With package folders off the package level is skipped: the views are listed under the viewpoint.
        if (packageFolders && diagrams.some(diagram => (diagram as PackagedDiagram).package)) return packageTree.map(node => renderPackage(node));
        const groupOf = (diagram: DiagramDTO) => (diagram as DiagramDTO & { group?: string }).group;
        if (!diagrams.some(diagram => groupOf(diagram))) return renderDiagramList(diagrams, vpId);
        const groups = new Map<string, DiagramDTO[]>();
        for (const diagram of diagrams) {
            const group = groupOf(diagram) || 'Other';
            groups.set(group, [...(groups.get(group) ?? []), diagram]);
        }
        return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([group, items]) => (
            <div key={group} style={{ margin: '5px 4px 2px' }}>
                <div className="px-2 py-1 font-semibold" style={{ color: COLOR.muted, fontSize: FONT.xs }}>
                    {group}
                </div>
                <div style={{ marginLeft: '8px' }}>{renderDiagramList(items, vpId)}</div>
            </div>
        ));
    };

    /**
     * The viewpoint's dashboard, first in its branch: the page that says who the
     * viewpoint is for and what its views mean. It always exists — generated
     * until someone writes it — so the row is never a dead link.
     */
    const renderViewpointDashboardRow = (vp: ViewpointDTO) => renderDashboardRow(viewpointDashboardId(vp.id), vp.id, 'viewpoint-dashboard-row');

    /** A package's dashboard, first in the package, when the project has written `dashboards/<package name>.md`. */
    const renderPackageDashboardRow = (packageName: string, vpId: string) => {
        const id = packageDashboardId(packageName);
        if (!dashboards.some(d => d.id === id)) return null;
        return <div style={{ marginLeft: '8px' }}>{renderDashboardRow(id, vpId, 'package-dashboard-row')}</div>;
    };

    const renderDashboardRow = (id: string, viewpointId: string, testId: string) => {
        const file = dashboards.find(d => d.id === id);
        const isActive = activeView.type === 'custom-dashboard' && activeView.dashboardId === id;
        return (
            <button
                type="button"
                data-testid={testId}
                // Navigate, as the view rows do: /viewpoints is owned by its own
                // route, so a store change alone leaves that page on screen.
                onClick={() => {
                    selectViewpoint(viewpointId === '__model' || viewpointId.startsWith(FEATURE_VP_PREFIX) ? null : viewpointId);
                    setActiveView({ type: 'custom-dashboard', dashboardId: id });
                    navigate(`/dashboards/${encodeURIComponent(id)}`);
                }}
                title={file ? `${file.path}` : 'Generated — customize it to add stakeholder concerns and commentary'}
                className="flex items-center gap-2 px-2 py-1 w-full text-left"
                style={{
                    borderRadius: '6px', margin: '2px 4px', fontSize: FONT.explorer.item, border: 0, cursor: 'pointer',
                    background: isActive ? COLOR.accent + '1A' : 'transparent', color: COLOR.primary,
                }}
                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = '#F0F0ED'; }}
                onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
            >
                <span aria-hidden="true" style={{
                    fontSize: FONT.badge, fontWeight: 700, padding: '1px 6px', borderRadius: 4,
                    background: '#EEF2FF', color: '#4338CA',
                }}>DASH</span>
                <span className="flex-1 truncate">Dashboard</span>
                <span style={{ fontSize: FONT.badge, color: COLOR.faint }}>
                    {file ? (file.scope === 'shared' ? 'shared' : 'only me') : 'generated'}
                </span>
            </button>
        );
    };

    /** A viewpoint, the viewpoints nested in it, and the views bound to any of them: what deleting it removes. */
    const removeViewpoint = async (vp: ViewpointDTO) => {
        if (!vp.elementId) return;
        const family: ViewpointDTO[] = [];
        const walk = (node: ViewpointDTO) => { family.push(node); (viewpointChildren.get(node.id) ?? []).forEach(walk); };
        walk(vp);
        const bound = family.flatMap(node => getDiagramsForViewpoint(model, node.id));
        const authoredViews = [...new Set(bound.filter(diag => diag.elementId && !diag.auto).map(diag => diag.elementId!))];
        // A view with no declaration of its own is drawn from the viewpoint and goes with it.
        const generatedViews = new Set(bound.filter(diag => !diag.elementId || diag.auto).map(diag => diag.id)).size;
        if (!await confirmViewpointDelete(viewpointLabels.get(vp.id) ?? vp.label, family.length - 1, authoredViews.length, generatedViews)) return;
        const result = await deleteViewpoint(vp.elementId, authoredViews);
        if (!result.success) void alertDialog(result.error ?? 'The viewpoint could not be deleted.');
    };

    /**
     * One viewpoint branch, and beneath it the viewpoints it frames.
     *
     * A nesting viewpoint may bind no view of its own — the system-of-systems
     * viewpoint frames the constituents and leaves the drawing to them — so an
     * empty branch with children is still expandable, and the count badge
     * carries the family's total rather than a bare zero.
     */
    const renderViewpoint = (vp: ViewpointDTO, depth: number): React.ReactNode => {
                const children = viewpointChildren.get(vp.id) ?? [];
                const isExpanded = expandedVps.has(vp.id);
                const vpColor = vp.visibleLayers?.[0] ? elementColors.layerColor(vp.visibleLayers[0]) : COLOR.muted;
                const allDiagrams = globalDiagramsFor(vp.id);
                const displayedDiags = filterDiagrams(allDiagrams);
                const familyCount = (function total(node: ViewpointDTO): number {
                    return globalDiagramsFor(node.id).length
                        + (viewpointChildren.get(node.id) ?? []).reduce((sum, child) => sum + total(child), 0);
                })(vp);
                // A viewpoint whose every view a feature claimed has nothing global left to list.
                const hadViews = (function had(node: ViewpointDTO): number {
                    return getDiagramsForViewpoint(model, node.id).length
                        + (viewpointChildren.get(node.id) ?? []).reduce((sum, child) => sum + had(child), 0);
                })(vp);
                if (hadViews > 0 && familyCount === 0) return null;

                return (
                    <div key={vp.id} className="mb-0.5" style={{ marginLeft: depth ? '14px' : 0 }}>
                        <div
                            className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none group"
                            style={{ borderRadius: '4px', margin: '0 4px' }}
                            onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            onClick={() => { selectViewpoint(vp.id); toggleExpand(vp.id); }}
                        >
                            <ChevronIcon expanded={isExpanded} size={14} color={vpColor} />
                            <FolderIcon open={isExpanded} color={vpColor} />
                            <span className="font-semibold flex-1 truncate" style={{ color: COLOR.primary, fontSize: FONT.explorer.group }}>{viewpointLabels.get(vp.id) ?? vp.label}</span>
                            <FavoriteToggle favorite={{ type: 'viewpoint', ref: vp.id }} size={12} />
                            {vp.elementId && vp.writable !== false && (
                                <button
                                    type="button"
                                    className="opacity-0 group-hover:opacity-100 focus:opacity-100"
                                    title="Delete viewpoint and its views"
                                    aria-label={`Delete the ${viewpointLabels.get(vp.id) ?? vp.label} viewpoint`}
                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#DC2626', fontSize: '12px', padding: '0 2px', lineHeight: 1 }}
                                    onClick={e => { e.stopPropagation(); void removeViewpoint(vp); }}
                                >×</button>
                            )}
                            <ExplorerCountBadge
                                count={familyCount}
                                color={vpColor}
                                title={children.length
                                    ? `${allDiagrams.length} views here, ${familyCount} including the viewpoints it frames`
                                    : `${allDiagrams.length} views`}
                            />
                        </div>
                        {isExpanded && (
                            <div style={{ marginLeft: '16px' }}>
                                {renderViewpointDashboardRow(vp)}
                                {children.map(child => renderViewpoint(child, depth + 1))}
                                {renderGroupedDiagramList(displayedDiags, vp.id)}
                                <button
                                    className="flex items-center gap-1 px-2 py-1 w-full text-left"
                                    style={{ borderRadius: '4px', margin: '2px 4px', color: COLOR.accent, fontSize: FONT.xs, background: 'transparent' }}
                                    onMouseEnter={e => e.currentTarget.style.background = COLOR.accent + '12'}
                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    onClick={() => setNewDiagramVp(vp.id)}
                                >
                                    <span style={{ fontSize: '14px', lineHeight: 1 }}>+</span> New View
                                </button>
                                <button
                                    className="flex items-center gap-1 px-2 py-1 w-full text-left"
                                    style={{ borderRadius: '4px', margin: '2px 4px', color: COLOR.accent, fontSize: FONT.xs, background: 'transparent' }}
                                    onMouseEnter={e => e.currentTarget.style.background = COLOR.accent + '12'}
                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                    onClick={async () => {
                                        const parent = packageForViewpoint(vp.id);
                                        const name = await askText(parent
                                            ? `New package under ${parent}`
                                            : 'New SysML package name');
                                        if (name?.trim()) void reportPackageResult(createPackage(name.trim(), parent));
                                    }}
                                >
                                    <span style={{ fontSize: '14px', lineHeight: 1 }}>+</span> New Package
                                </button>
                            </div>
                        )}
                    </div>
                );
    };

    /** One feature, as a viewpoint: its views, grouped by the package that declares them. */
    const renderFeatureViewpoint = (fv: { featureId: string; label: string; diagrams: DiagramDTO[] }) => {
        const key = `${FEATURE_VP_PREFIX}${fv.featureId}`;
        const isExpanded = expandedVps.has(key);
        const shown = filterDiagrams(fv.diagrams);
        if (searchTerm && shown.length === 0 && !fv.label.toLowerCase().includes(searchTerm.toLowerCase())) return null;
        return (
            <div key={key} className="mb-0.5" data-testid="feature-viewpoint">
                <div
                    className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none"
                    style={{ borderRadius: '4px', margin: '0 4px' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    // The row opens the feature's page; the chevron opens its views.
                    onClick={() => {
                        selectViewpoint(null);
                        setActiveView({ type: 'feature', featureId: fv.featureId });
                        navigate(`/features/${encodeURIComponent(fv.featureId)}`);
                        if (!isExpanded) toggleExpand(key);
                    }}
                >
                    <span onClick={e => { e.stopPropagation(); toggleExpand(key); }} style={{ display: 'inline-flex' }}>
                        <ChevronIcon expanded={isExpanded} size={14} color={COLOR.accent} />
                    </span>
                    <FolderIcon open={isExpanded} color={COLOR.accent} />
                    <span className="font-semibold flex-1 truncate" style={{ color: COLOR.primary, fontSize: FONT.explorer.group }}>{fv.label}</span>
                    <ExplorerCountBadge count={shown.length} color={COLOR.accent} title={`${shown.length} views of the ${fv.label} feature`} />
                </div>
                {isExpanded && <div style={{ marginLeft: '16px' }}>{renderGroupedDiagramList(shown, key)}</div>}
            </div>
        );
    };

    const sectionHeading = (text: string, hint: string) => (
        <div
            className="px-3 pt-2 pb-1 font-semibold"
            style={{ color: COLOR.faint, fontSize: FONT.badge, letterSpacing: '0.04em' }}
            title={hint}
        >
            {text}
        </div>
    );

    return (
        <div className="flex-1 overflow-y-auto py-1" style={{ fontSize: FONT.explorer.item }}>
            {packageMenu && <ElementContextMenu menu={packageMenu} onClose={() => setPackageMenu(null)} />}
            {/* Feature viewpoints: one per product feature, made from the feature, so a feature
                always has a place for its views. */}
            {featureVps.length > 0 && (
                <>
                    {sectionHeading('Feature viewpoints', 'One for each product feature; its views are the ones that show the feature or what realizes it')}
                    {featureVps.map(renderFeatureViewpoint)}
                </>
            )}

            {/* Global viewpoints sit directly above the views they list: they are
                feature-agnostic, and what a feature claims is not listed here. */}
            {featureVps.length > 0 && sectionHeading('Global viewpoints', 'Feature-agnostic: the views no feature claims')}
            {/* Named viewpoints — the primary organisation */}
            {rootViewpoints.map(vp => renderViewpoint(vp, 0))}

            {/* Everything no viewpoint claims appears last, so every card on
                the landing page is reachable from this tree as well. */}
            {uncategorizedViews.length > 0 && <div className="mb-0.5">
                <div
                    className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer select-none"
                    style={{ borderRadius: '4px', margin: '0 4px' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#F0F0ED'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    onClick={() => { selectViewpoint(null); toggleExpand(UNCATEGORIZED_ID); }}
                >
                    <ChevronIcon expanded={expandedVps.has(UNCATEGORIZED_ID)} size={14} color={COLOR.muted} />
                    <FolderIcon open={expandedVps.has(UNCATEGORIZED_ID)} color={COLOR.muted} />
                    <span className="font-semibold flex-1" style={{ color: COLOR.primary, fontSize: FONT.explorer.group }}>Uncategorized</span>
                    <span
                        title="These views conform to no authored viewpoint. Bind an authored view with viewpointDefinition to file it."
                        style={{ color: COLOR.faint, fontSize: FONT.badge }}
                    >
                        no viewpoint
                    </span>
                    <ExplorerCountBadge count={uncategorizedViews.length} color={COLOR.muted} title={`${uncategorizedViews.length} views`} />
                </div>
                {expandedVps.has(UNCATEGORIZED_ID) && (
                    <div style={{ marginLeft: '16px' }}>
                        {uncategorizedViews.some(d => (d as DiagramDTO & { group?: string }).group || (d as PackagedDiagram).package)
                            ? renderGroupedDiagramList(uncategorizedViews, UNCATEGORIZED_ID)
                            : uncategorizedByLayer.map(([layer, diagrams]) => (
                                <div key={layer} style={{ margin: '5px 4px 2px' }}>
                                    <div className="px-2 py-1 font-semibold" style={{
                                        color: elementColors.layerColor(layer), fontSize: FONT.xs,
                                        borderLeft: `3px solid ${elementColors.layerColor(layer)}`,
                                    }}>
                                        {LAYER_LABELS[layer] ?? `${layer.charAt(0).toUpperCase()}${layer.slice(1)}`}
                                    </div>
                                    <div style={{ marginLeft: '8px' }}>{renderDiagramList(diagrams, UNCATEGORIZED_ID)}</div>
                                </div>
                            ))}
                        <button
                            className="flex items-center gap-1 px-2 py-1 w-full text-left"
                            style={{ borderRadius: '4px', margin: '2px 4px', color: COLOR.accent, fontSize: FONT.xs, background: 'transparent' }}
                            onMouseEnter={e => e.currentTarget.style.background = COLOR.accent + '12'}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            onClick={() => setNewDiagramVp('__model')}
                        >
                            <span style={{ fontSize: '14px', lineHeight: 1 }}>+</span> New View
                        </button>
                    </div>
                )}
            </div>}

            {/* New Diagram modal */}
            {newDiagramVp !== null && (
                <NewDiagramModal viewpointId={newDiagramVp} onClose={() => setNewDiagramVp(null)} />
            )}
        </div>
    );
}

function DiagramRow({ diag, isSelected, onSelect, onDelete, onMoveToPackage }: {
    diag: DiagramDTO;
    isSelected: boolean;
    onSelect: () => void;
    onDelete?: () => void;
    /** Absent for a view with no addressable declaration (renderer samples). */
    onMoveToPackage?: () => void;
}) {
    const [hovered, setHovered] = useState(false);
    const rowRef = useRef<HTMLDivElement>(null);
    const meta = DIAGRAM_TYPE_META[diag.diagramType];
    const elCount = diag.elementIds?.length ?? 0;
    const favorite = useMemo<FavoriteDTO>(() => ({ type: 'view', ref: diag.id }), [diag.id]);
    const isFavorite = useIsFavorite(favorite);

    useEffect(() => {
        if (isSelected && rowRef.current) {
            rowRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [isSelected]);

    return (
        <div
            ref={rowRef}
            className="flex items-center gap-2 px-2 py-1 cursor-pointer group"
            style={{
                borderRadius: '4px', margin: '0 4px',
                background: isSelected ? COLOR.accent + '18' : hovered ? '#F0F0ED' : 'transparent',
                fontSize: FONT.explorer.item,
            }}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onClick={onSelect}
            title={diag.description}
        >
            <DiagramTypeBadge diagram={diag} />
            {diag.auto && !diag.sourceFile && (
                <span className="px-1 py-0.5 rounded"
                    style={{ background: '#F0F0ED', color: COLOR.faint, fontSize: FONT.badge, fontWeight: 600 }}>
                    AUTO
                </span>
            )}
            <span className="flex-1" style={{ minWidth: 0 }}>
                <span className="truncate block" style={{ color: isSelected ? COLOR.accentDark : COLOR.primary }}>
                    <span style={{ color: COLOR.muted }}>[{diag.shortId ?? diag.id}] </span>{diag.name}
                </span>
            </span>
            {elCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full"
                    style={{
                        background: '#F0F0ED', color: COLOR.muted,
                        fontSize: FONT.explorer.count, fontWeight: 600,
                        minWidth: '18px', textAlign: 'center',
                    }}>
                    {elCount}
                </span>
            )}
            {(hovered || isFavorite) && <FavoriteToggle favorite={favorite} size={12} />}
            {onMoveToPackage && hovered && (
                <button
                    onClick={e => { e.stopPropagation(); onMoveToPackage(); }}
                    title="Move this view into a package"
                    aria-label={`Move ${diag.name} into a package`}
                    style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        color: COLOR.muted, fontSize: '12px', padding: '0 2px', lineHeight: 1,
                    }}
                >
                    ⌸
                </button>
            )}
            {onDelete && hovered && (
                <button
                    onClick={e => { e.stopPropagation(); onDelete(); }}
                    title="Delete diagram"
                    style={{
                        background: 'none', border: 'none', cursor: 'pointer',
                        color: '#DC2626', fontSize: '12px', padding: '0 2px', lineHeight: 1,
                    }}
                >
                    ×
                </button>
            )}
        </div>
    );
}

// ─── DHF Explorer ────────────────────────────────────────────────────────────

// Category registry lives in ../dhf/dhf-groups.ts (shared with NewDocumentWizard).

// ─── DHF Explorer Content ─────────────────────────────────────────────────────

function DhfExplorerContent() {
    const setActiveView = useModelStore(s => s.setActiveView);
    const activeView = useModelStore(s => s.activeView);
    const dhfDocuments = useModelStore(s => s.dhfDocuments);
    const addDhfDocument = useModelStore(s => s.addDhfDocument);
    const removeDhfDocument = useModelStore(s => s.removeDhfDocument);
    const dhfSettings = useModelStore(s => s.dhfSettings);

    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
        new Set(DHF_GROUPS.map(g => g.id))
    );
    const [wizard, setWizard] = useState<{ initialGroupId?: string } | null>(null);
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; groupId: string } | null>(null);

    const activeDocId = activeView.type === 'dhf-document' ? activeView.docId : null;

    // Custom "Other" categories: any doc group that isn't a built-in group label
    const customGroupLabels = useMemo(() => {
        const builtIn = new Set(DHF_GROUPS.map(g => g.label));
        return [...new Set(dhfDocuments.map(d => d.group))].filter(l => l && !builtIn.has(l)).sort();
    }, [dhfDocuments]);

    // A DHF is the design history file OF a device. The document names its
    // system when it is created; one that names none is project-wide and lands
    // under Global, which is also the whole listing for a single-system project.
    const model = useModelStore(s => s.model);
    const documentsBySystem = useMemo(() => {
        const elements = model?.elements ?? {};
        return groupBySystem(dhfDocuments, doc => {
            const system = doc.systemId ? elements[doc.systemId] : undefined;
            return system
                ? { systemId: system.id, label: system.name || system.id }
                // A system id that no longer resolves is not silently dropped:
                // the id itself is the label, so a deleted system is visible.
                : doc.systemId
                    ? { systemId: doc.systemId, label: doc.systemId }
                    : { label: GLOBAL_SYSTEM };
        });
    }, [dhfDocuments, model]);

    /** The categories one system's documents fall into: built-in first, then custom. */
    const categoriesFor = (docs: DhfDoc[]) => [
        ...DHF_GROUPS
            .filter(group => docs.some(doc => doc.group === group.label))
            .map(group => ({
                key: group.id, groupId: group.id, label: group.label, color: group.color,
                docs: docs.filter(doc => doc.group === group.label),
            })),
        ...customGroupLabels
            .filter(label => docs.some(doc => doc.group === label))
            .map(label => ({
                key: `custom:${label}`, groupId: undefined as string | undefined,
                label, color: groupColorForLabel(label),
                docs: docs.filter(doc => doc.group === label),
            })),
    ];

    function toggleGroup(id: string) {
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    }

    function openContextMenu(e: React.MouseEvent, groupId: string) {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY, groupId });
    }

    function createDocuments(specs: NewDocSpec[]) {
        const prefix = dhfSettings.documentNumberingPrefix || 'DOC';
        const created: DhfDoc[] = [];
        for (const spec of specs) {
            // Compute next sequential ID for this prefix
            const idPrefix = `${prefix}-${spec.prefix}-`;
            const existing = [...dhfDocuments, ...created].filter(d => d.id.startsWith(idPrefix));
            const docId = `${idPrefix}${String(existing.length + 1).padStart(3, '0')}`;

            // Wizard-resolved content (blank/repo) or prefilled meMO template
            const stripFm = (md: string) => md.replace(/^---[\s\S]*?---\n?/, '');
            const body = spec.content !== null
                ? stripFm(spec.content)
                : (() => {
                    const tpl = getBuiltInTemplate(spec.templateId);
                    return tpl ? stripFm(tpl) : `# ${spec.title}\n\n_[TODO: Add content]_\n`;
                })();
            const content = `---\nid: ${docId}\ntitle: ${spec.title}\ntemplate: ${spec.templateId}\n---\n\n${body}`;

            const doc: DhfDoc = {
                id: docId,
                title: spec.title,
                group: spec.groupLabel,
                templateId: spec.templateId,
                content,
                createdAt: Date.now(),
                authors: '',
                approvers: '',
            };
            addDhfDocument(doc);
            created.push(doc);
            // Open the first created doc
            if (created.length === 1) {
                setActiveView({ type: 'dhf-document', docId: doc.id });
            }
        }
        setWizard(null);
    }

    // Close context menu on outside click
    useEffect(() => {
        if (!contextMenu) return;
        function handler() { setContextMenu(null); }
        window.addEventListener('click', handler);
        return () => window.removeEventListener('click', handler);
    }, [contextMenu]);

    return (
        <>
            <div className="flex-1 overflow-y-auto py-1">
                {/* New Document — guided wizard (category → template → confirm) */}
                <div style={{ padding: '4px 10px 8px' }}>
                    <button
                        onClick={() => setWizard({})}
                        style={{
                            width: '100%', padding: '7px 10px', borderRadius: '6px',
                            border: 'none', background: COLOR.accentDark,
                            fontSize: FONT.explorer.item, fontWeight: 600, color: '#fff', cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                        }}
                        onMouseEnter={e => { e.currentTarget.style.background = '#254B60'; }}
                        onMouseLeave={e => { e.currentTarget.style.background = COLOR.accentDark; }}
                    >
                        <span style={{ fontSize: '14px', lineHeight: 1 }}>+</span> New Document
                    </button>
                </div>

                {/* A design history file is per-device, so documents are filed
                    under the system they cover and the project-wide ones under
                    Global. One system (or none named) means one group, and the
                    panel reads exactly as it did before. */}
                {documentsBySystem.map(system => (
                    <div key={system.systemId ?? system.label}>
                        {documentsBySystem.length > 1 && (
                            <div style={{
                                padding: '9px 10px 2px', fontSize: '10px', fontWeight: 700,
                                letterSpacing: '.07em', color: COLOR.muted,
                            }}>
                                {system.label}
                            </div>
                        )}
                        {categoriesFor(system.items).map(category => {
                            const key = `${system.systemId ?? 'global'}:${category.key}`;
                            const expanded = expandedGroups.has(category.key);
                            return (
                                <div key={key}>
                                    <button
                                        onClick={() => toggleGroup(category.key)}
                                        onContextMenu={category.groupId ? e => openContextMenu(e, category.groupId!) : undefined}
                                        className="w-full flex items-center gap-2 px-3 py-2 text-left"
                                        style={{ fontSize: FONT.xs, fontWeight: 600, color: COLOR.secondary, borderRadius: '4px' }}
                                        onMouseEnter={e => e.currentTarget.style.background = COLOR.surfaceAlt}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                        title={category.groupId ? 'Right-click to add documents' : undefined}
                                    >
                                        <span style={{
                                            display: 'inline-block', width: '7px', height: '7px',
                                            borderRadius: '50%', background: category.color, flexShrink: 0,
                                        }} />
                                        <span className="flex-1 tracking-wide" style={{ fontSize: '10px' }}>{category.label}</span>
                                        <span style={{ fontSize: '10px', color: category.color, fontWeight: 700 }}>{category.docs.length}</span>
                                        <ChevronIcon expanded={expanded} size={11} />
                                    </button>
                                    {expanded && category.docs.map(doc => {
                                        const isActive = activeDocId === doc.id;
                                        return (
                                            <div
                                                key={doc.id}
                                                style={{
                                                    display: 'flex', alignItems: 'center',
                                                    paddingLeft: '28px', paddingRight: '4px',
                                                    background: isActive ? `${category.color}18` : 'transparent',
                                                    borderLeft: isActive ? `2px solid ${category.color}` : '2px solid transparent',
                                                    cursor: 'pointer',
                                                }}
                                                onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = COLOR.surfaceAlt; }}
                                                onMouseLeave={e => { e.currentTarget.style.background = isActive ? `${category.color}18` : 'transparent'; }}
                                            >
                                                <button
                                                    onClick={() => setActiveView({ type: 'dhf-document', docId: doc.id })}
                                                    style={{
                                                        flex: 1, display: 'flex', alignItems: 'center', gap: '6px',
                                                        background: 'none', border: 'none', padding: '5px 0',
                                                        fontSize: FONT.explorer.element, color: isActive ? category.color : COLOR.primary,
                                                        fontWeight: isActive ? 600 : 400, cursor: 'pointer', textAlign: 'left',
                                                    }}
                                                >
                                                    <ItemIcon color={category.color} />
                                                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {doc.id}
                                                    </span>
                                                </button>
                                                <button
                                                    onClick={async e => { e.stopPropagation(); if (await confirmDocumentDelete(doc.title ?? doc.id)) removeDhfDocument(doc.id); }}
                                                    title="Remove document"
                                                    style={{
                                                        background: 'none', border: 'none', cursor: 'pointer',
                                                        color: '#9CA3AF', padding: '2px 4px', borderRadius: '3px', fontSize: '12px',
                                                        opacity: 0, transition: 'opacity 0.1s',
                                                    }}
                                                    onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.color = '#ef4444'; }}
                                                    onMouseLeave={e => { e.currentTarget.style.opacity = '0'; e.currentTarget.style.color = '#9CA3AF'; }}
                                                >
                                                    ×
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                ))}

                {/* Hint */}
                {dhfDocuments.length === 0 && (
                    <div style={{ padding: '16px 14px', fontSize: '11px', color: '#9CA3AF', lineHeight: '1.6' }}>
                        No documents yet. Use <strong>+ New Document</strong> to create one from a meMO template, a reusable project template, a new template, or a blank page.
                    </div>
                )}

                {/* The AI tools used to sit here as an embedded card. They now
                    live on the gated `✦ AI` nav mode — see views/AiWorkspace.tsx. */}
            </div>

            {/* Context menu */}
            {contextMenu && (
                <div
                    style={{
                        position: 'fixed', zIndex: 9998,
                        left: contextMenu.x, top: contextMenu.y,
                        background: '#fff', borderRadius: '8px', border: '1px solid #E5E7EB',
                        boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                        padding: '4px 0', minWidth: '160px',
                    }}
                    onClick={e => e.stopPropagation()}
                >
                    <button
                        onClick={() => { setWizard({ initialGroupId: contextMenu.groupId }); setContextMenu(null); }}
                        style={{
                            display: 'block', width: '100%', padding: '8px 14px',
                            background: 'none', border: 'none', textAlign: 'left',
                            fontSize: '13px', color: '#1B3A4B', cursor: 'pointer',
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = '#F3F4F6'}
                        onMouseLeave={e => e.currentTarget.style.background = 'none'}
                    >
                        Add document…
                    </button>
                </div>
            )}

            {/* New Document wizard */}
            {wizard && (
                <NewDocumentWizard
                    initialGroupId={wizard.initialGroupId}
                    existingDocs={dhfDocuments}
                    numberingPrefix={dhfSettings.documentNumberingPrefix || 'DOC'}
                    onCreate={createDocuments}
                    onClose={() => setWizard(null)}
                />
            )}
        </>
    );
}

// ─── AI Tool Button ───────────────────────────────────────────────────────────

// ─── Main ExplorerPanel ──────────────────────────────────────────────────────

const EXPLORER_WIDTH_STORAGE_KEY = 'memo-explorer-width';
const EXPLORER_DEFAULT_WIDTH = 300;
const EXPLORER_MIN_WIDTH = 240;
const EXPLORER_MAX_WIDTH = 720;
/** Canvas space the Explorer must never eat into. */
const EXPLORER_CANVAS_RESERVE = 320;

/** Widest the Explorer may *render* right now, given the viewport. */
function explorerMaxWidth(): number {
    // innerWidth is 0 for a minimized/detached window; fall back to the absolute
    // maximum so a transient zero never collapses the panel to its minimum.
    if (typeof window === 'undefined' || !window.innerWidth) return EXPLORER_MAX_WIDTH;
    return Math.max(EXPLORER_MIN_WIDTH, Math.min(EXPLORER_MAX_WIDTH, window.innerWidth - EXPLORER_CANVAS_RESERVE));
}

/** Clamp a *preferred* width — viewport-independent, so a narrow window never destroys the preference. */
function clampExplorerWidth(width: number): number {
    if (!Number.isFinite(width)) return EXPLORER_DEFAULT_WIDTH;
    return Math.min(EXPLORER_MAX_WIDTH, Math.max(EXPLORER_MIN_WIDTH, width));
}

function savedExplorerWidth(): number {
    if (typeof window === 'undefined') return EXPLORER_DEFAULT_WIDTH;
    try {
        const saved = Number.parseInt(localStorage.getItem(EXPLORER_WIDTH_STORAGE_KEY) ?? '', 10);
        return Number.isFinite(saved) ? clampExplorerWidth(saved) : EXPLORER_DEFAULT_WIDTH;
    } catch {
        return EXPLORER_DEFAULT_WIDTH;
    }
}

/** A system boundary with its parts inside (allocated), outside (not allocated), or both (all). */
function AllocationIcon({ state }: { state: AllocationFilter }) {
    return (
        <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.3}>
            <rect x={1.5} y={1.5} width={9} height={9} rx={1.5} strokeDasharray={state === 'unallocated' ? '2 1.5' : undefined} />
            {state !== 'unallocated' && <rect x={4} y={4} width={4} height={4} fill="currentColor" stroke="none" />}
            {state !== 'allocated' && <rect x={11} y={11} width={4} height={4} fill="currentColor" stroke="none" />}
        </svg>
    );
}

/** In Architecture: list every element, only those allocated to a system, or only those allocated to none. */
function AllocationToggle() {
    const explorerDomain = useModelStore(state => state.explorerDomain);
    const state = useModelStore(state => state.explorerAllocation);
    const setState = useModelStore(state => state.setExplorerAllocation);
    const hasSystems = useModelStore(state => Boolean(state.model?.workspaceMembership && !state.model.workspaceMembership.missingSystem));
    if (explorerDomain !== ALLOCATION_DOMAIN || !hasSystems) return null;
    const next = nextAllocationFilter(state);
    const on = state !== 'all';
    return (
        <button
            onClick={() => setState(next)} aria-label="Filter by allocation to a system" data-state={state}
            title={`${ALLOCATION_LABELS[state]}. Click for: ${ALLOCATION_LABELS[next].replace(/^Showing /, '')}.`}
            className="rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
                width: 28, cursor: 'pointer', color: on ? COLOR.accent : COLOR.secondary,
                background: on ? `${COLOR.accent}22` : COLOR.surfaceAlt,
                border: `1px solid ${on ? COLOR.accent : COLOR.border}`,
            }}
        ><AllocationIcon state={state} /></button>
    );
}

/** The Explorer's switch between package folders and a list by type; the same one as in Settings. */
function PackageFoldersToggle() {
    const on = useModelStore(state => state.packageFolders);
    const setPackageFolders = useModelStore(state => state.setPackageFolders);
    return (
        <button
            onClick={() => setPackageFolders(!on)} aria-pressed={on}
            title={on ? 'Packages are folders. Click to skip the package level.' : 'Package level skipped. Click to show packages as folders.'}
            aria-label="Show packages as folders" className="rounded-lg flex items-center justify-center flex-shrink-0"
            style={{
                width: 28, cursor: 'pointer', color: COLOR.secondary,
                background: on ? `${COLOR.accent}22` : COLOR.surfaceAlt,
                border: `1px solid ${on ? COLOR.accent : COLOR.border}`,
            }}
        ><FolderIcon open={false} pkg color={COLOR.secondary} /></button>
    );
}

export function ExplorerPanel() {
    // Re-render when a feature is switched on or off in Settings: isFeatureEnabled reads the saved list.
    useModelStore(state => state.features);
    const sidebarCollapsed = useModelStore(s => s.sidebarCollapsed);
    const toggleSidebar = useModelStore(s => s.toggleSidebar);
    const explorerTab = useModelStore(s => s.explorerTab);
    const setExplorerTab = useModelStore(s => s.setExplorerTab);
    const searchTerm = useModelStore(s => s.searchTerm);
    const setSearchTerm = useModelStore(s => s.setSearchTerm);
    const model = useModelStore(s => s.model);
    const activeMode = useModelStore(s => s.activeMode);
    const activeView = useModelStore(s => s.activeView);
    const viewpointDiagram = activeView.type === 'diagram'
        && model?.diagrams?.find(diagram => diagram.id === activeView.diagramId)?.viewpointId
        && model.diagrams.find(diagram => diagram.id === activeView.diagramId)?.viewpointId !== '__model';
    // The explorer follows the page that is open, not only the mode the store last held: a document
    // opened by its address, or from another section, has no mode set, and showed the model tree.
    const documentsOpen = activeMode === 'dhf' || activeView.type === 'dhf-dashboard' || activeView.type === 'dhf-document'
        || activeView.type === 'dhf-dashboard-legacy';
    const explorerLabel = viewpointDiagram || activeMode === 'diagram' ? 'Viewpoints' : documentsOpen ? 'Documents' : 'Model Explorer';
    // `preferredWidth` is what the user asked for and what we persist; `sidebarWidth`
    // is what fits on screen today. Keeping them apart means shrinking the window
    // (or a transient zero-width one) narrows the panel without losing the preference.
    const [preferredWidth, setPreferredWidth] = useState(savedExplorerWidth);
    const [maxWidth, setMaxWidth] = useState(explorerMaxWidth);
    const sidebarWidth = Math.min(preferredWidth, maxWidth);
    const resizeCleanupRef = useRef<(() => void) | null>(null);

    // User-driven changes clamp to what actually fits, so the handle never runs
    // ahead of the visible edge. Only window resizes leave the preference alone.
    const setClampedSidebarWidth = useCallback((width: number) => {
        setPreferredWidth(Math.max(EXPLORER_MIN_WIDTH, Math.min(explorerMaxWidth(), width)));
    }, []);

    const stopResize = useCallback(() => {
        resizeCleanupRef.current?.();
        resizeCleanupRef.current = null;
    }, []);

    const startResize = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        stopResize();

        const startX = event.clientX;
        const startWidth = sidebarWidth;
        const previousCursor = document.body.style.cursor;
        const previousUserSelect = document.body.style.userSelect;
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';

        const handleMove = (moveEvent: PointerEvent) => {
            setClampedSidebarWidth(startWidth + moveEvent.clientX - startX);
        };
        const cleanup = () => {
            window.removeEventListener('pointermove', handleMove);
            window.removeEventListener('pointerup', cleanup);
            window.removeEventListener('pointercancel', cleanup);
            document.body.style.cursor = previousCursor;
            document.body.style.userSelect = previousUserSelect;
            resizeCleanupRef.current = null;
        };
        resizeCleanupRef.current = cleanup;
        window.addEventListener('pointermove', handleMove);
        window.addEventListener('pointerup', cleanup);
        window.addEventListener('pointercancel', cleanup);
    }, [setClampedSidebarWidth, sidebarWidth, stopResize]);

    useEffect(() => {
        try {
            localStorage.setItem(EXPLORER_WIDTH_STORAGE_KEY, String(Math.round(preferredWidth)));
        } catch {
            // Storage may be disabled; resizing still works for this session.
        }
    }, [preferredWidth]);

    useEffect(() => {
        const handleWindowResize = () => setMaxWidth(explorerMaxWidth());
        window.addEventListener('resize', handleWindowResize);
        return () => {
            window.removeEventListener('resize', handleWindowResize);
            stopResize();
        };
    }, [stopResize]);

    // Keep explorerTab store in sync for components that read it (CommandPalette, WorkspaceManager, etc.)
    useEffect(() => {
        if (activeView.type === 'ontology' || activeView.type === 'ontology-detail') {
            setExplorerTab('ontologies');
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeView.type]);

    if (sidebarCollapsed) {
        return (
            <button
                type="button"
                className="flex flex-col items-center py-2 gap-1 flex-shrink-0"
                onClick={toggleSidebar}
                title={`Expand ${explorerLabel}`}
                aria-label={`Expand ${explorerLabel}`}
                style={{ width: 36, background: '#FAFAF8', border: 'none', borderRight: `1px solid ${COLOR.border}`, cursor: 'pointer' }}
            >
                <span style={{ color: COLOR.muted, fontSize: 18, lineHeight: 1 }}>›</span>
                <span style={{ color: COLOR.muted, fontSize: 10, writingMode: 'vertical-rl' }}>
                    {explorerLabel}
                </span>
            </button>
        );
    }

    return (
        <div
            className="flex flex-col overflow-hidden flex-shrink-0"
            style={{
                position: 'relative', width: `${sidebarWidth}px`,
                background: COLOR.surface, borderRight: `1px solid ${COLOR.border}`,
            }}
        >

            <div className="flex items-center justify-between px-3 py-2" style={{ background: COLOR.surfaceAlt, borderBottom: `1px solid ${COLOR.border}`, flexShrink: 0 }}>
                <span style={{ fontSize: FONT.xs, fontWeight: 600, color: '#374151' }}>{explorerLabel}</span>
                <button
                    type="button"
                    onClick={toggleSidebar}
                    title={`Collapse ${explorerLabel}`}
                    aria-label={`Collapse ${explorerLabel}`}
                    style={{
                        width: 28, height: 28, border: `1px solid ${COLOR.border}`, borderRadius: 5, background: '#FFFFFF', color: COLOR.muted,
                        cursor: 'pointer', fontSize: 18, lineHeight: 1,
                    }}
                >
                    ‹
                </button>
            </div>

            {/* Diagrams that conform to a viewpoint keep their viewpoint tree
                visible; standalone model diagrams retain the model tree. */}
            {activeView.type === 'diagram' && !viewpointDiagram ? (
                <>
                    <div className="px-3 py-2" style={{ borderBottom: `1px solid ${COLOR.border}` }}>
                        <div className="flex gap-1">
                            <input type="text" placeholder="Search elements..."
                                value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') window.dispatchEvent(new Event('memo:expand-explorer-search')); }}
                                className="flex-1 min-w-0 px-3 py-2 rounded-lg focus:outline-none"
                                style={{ background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`, color: COLOR.primary, fontSize: FONT.explorer.search }} />
                            <button onClick={() => window.dispatchEvent(new Event('memo:collapse-explorer-tree'))} title="Collapse all Explorer groups" aria-label="Collapse all Explorer groups" className="rounded-lg flex items-center justify-center flex-shrink-0" style={{ width: 28, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`, color: COLOR.secondary, cursor: 'pointer' }}><CollapseAllIcon /></button>
                        <AllocationToggle />
                        <PackageFoldersToggle />
                        </div>
                    </div>
                    <ModelExplorerContent searchTerm={searchTerm} />
                </>
            ) : activeMode === 'dashboard' ? (
                <DashboardSidebar />
            ) : documentsOpen ? (
                <DhfExplorerContent />
            ) : (activeMode === 'diagram' || viewpointDiagram) ? (
                <>
                    <div className="px-3 py-2" style={{ borderBottom: `1px solid ${COLOR.border}` }}>
                        <div className="flex gap-1">
                            <input type="text" placeholder="Search viewpoints and views..." value={searchTerm}
                                onChange={e => setSearchTerm(e.target.value)}
                                className="flex-1 min-w-0 px-3 py-2 rounded-lg focus:outline-none"
                                style={{ background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`, color: COLOR.primary, fontSize: FONT.explorer.search }} />
                            <PackageFoldersToggle />
                        </div>
                    </div>
                    <ViewExplorerContent searchTerm={searchTerm} />
                </>
            ) : activeMode === 'ontology' ? (
                <OntologyBrowserTab />
            ) : activeMode === 'scenario' ? (
                <Suspense fallback={<div className="p-3" style={{ color: COLOR.faint, fontSize: FONT.explorer.item }}>Loading use cases…</div>}>
                    <ScenarioExplorer explorerOnly />
                </Suspense>
            ) : (
                /* catalog / dashboard / default */
                <>
                    <div className="px-3 py-2" style={{ borderBottom: `1px solid ${COLOR.border}` }}>
                        <div className="flex gap-1">
                        <input type="text" placeholder="Search elements..."
                            value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') window.dispatchEvent(new Event('memo:expand-explorer-search')); }}
                            className="flex-1 min-w-0 px-3 py-2 rounded-lg focus:outline-none"
                            style={{ background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`, color: COLOR.primary, fontSize: FONT.explorer.search }} />
                        <button onClick={() => window.dispatchEvent(new Event('memo:collapse-explorer-tree'))} title="Collapse all Explorer groups" aria-label="Collapse all Explorer groups" className="rounded-lg flex items-center justify-center flex-shrink-0" style={{ width: 28, background: COLOR.surfaceAlt, border: `1px solid ${COLOR.border}`, color: COLOR.secondary, cursor: 'pointer' }}><CollapseAllIcon /></button>
                        <AllocationToggle />
                        <PackageFoldersToggle />
                        </div>
                    </div>
                    <ModelExplorerContent searchTerm={searchTerm} />
                </>
            )}

            <div
                className="memo-explorer-resizer"
                role="separator"
                aria-label="Resize Model Explorer"
                aria-orientation="vertical"
                aria-valuemin={EXPLORER_MIN_WIDTH}
                aria-valuemax={maxWidth}
                aria-valuenow={Math.round(sidebarWidth)}
                tabIndex={0}
                title="Drag to resize · Double-click to reset"
                onPointerDown={startResize}
                onDoubleClick={() => setClampedSidebarWidth(EXPLORER_DEFAULT_WIDTH)}
                onKeyDown={event => {
                    if (event.key === 'ArrowLeft') {
                        event.preventDefault();
                        setClampedSidebarWidth(sidebarWidth - 20);
                    } else if (event.key === 'ArrowRight') {
                        event.preventDefault();
                        setClampedSidebarWidth(sidebarWidth + 20);
                    } else if (event.key === 'Home') {
                        event.preventDefault();
                        setClampedSidebarWidth(EXPLORER_MIN_WIDTH);
                    } else if (event.key === 'End') {
                        event.preventDefault();
                        setClampedSidebarWidth(maxWidth);
                    }
                }}
            />
        </div>
    );
}
