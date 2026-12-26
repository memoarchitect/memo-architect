import { awaitSavedElement } from '../store/await-element';
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { alertDialog, askConfirm, askText } from '../components/AppDialogs';
import type { MemoElement } from '@engine/browser';
import { useModelStore } from '../store/model-store';
import { requestScreenCaptureUpload } from '../store/ws-client';
import { ScreenLayoutView } from './ScreenLayoutView';
import { captureForScreen, captureForSelectionContext, computeScreenLayout, listCaptures, type Rect } from './templates/geometry-view';
import { Icon, IconButton, IconToggle, ToolbarCluster, ToolbarSep } from './DiagramToolbarControls';
import { COLOR, FONT } from '../styles/tokens';
import { kindColor } from '../lib/element-colors';
import { detectBoundariesFromImage } from './templates/boundary-detection';
import type { ScreenRegionProposal } from './ScreenLayoutView';
import { ExplorerTreeRow } from '../components/ExplorerTreeRow';
import { ExplorerFolderRow } from '../components/ExplorerFolderRow';
import { listsBySystem, systemSections, UNCATEGORIZED } from '../lib/system-sections';
import { SystemSectionRow } from '../components/SystemSectionRow';
import { filterScreenGroups, groupScreensBySoftware, screenSystemOptions, UNCATEGORIZED_SCREENS_NOTE } from '../lib/ui-screen-groups';
import { SearchField } from '../components/ui/Controls';
import { FilterRow, FilterSection } from '../components/ui/FilterSection';
import { TypeFilterSelect } from '../components/TypeFilterSelect';
import { PageEmpty, PageFrame } from '../components/ui/PageFrame';
import { ExplorerElementIdentity } from '../components/ExplorerElementIdentity';
import { groupParentPath, siblingGroups, waitForPackage } from '../lib/element-package';
import { relationshipsOfType } from '@engine/browser';
import { ExplorerShell, NewButton } from '../components/ExplorerShell';
import { usePlaceName } from '../navigation/place-name';
import { useSearchParams } from 'react-router-dom';
import { isStaticViewer } from '../config/feature-flags';
import { citedId, screenChapters } from '../lib/ui-screen-book';
import { UiScreensBook, type ScreenBookGroup } from './UiScreensBook';
import { ScreenRegionsPanel } from './ScreenRegionsPanel';

/**
 * Split a screen's children into the grouping packages that label them and the
 * children no package groups.
 *
 * A `package` inside a usage body groups without decomposing, so its members
 * arrive here as children of the SCREEN — the package only stamps its name on
 * them. Groups keep the order they are first seen in, which is declaration
 * order, because a screen reads top to bottom.
 */
export function groupUiChildren(children: MemoElement[]): {
    groups: { name: string; members: MemoElement[] }[];
    ungrouped: MemoElement[];
} {
    const groups: { name: string; members: MemoElement[] }[] = [];
    const ungrouped: MemoElement[] = [];
    for (const child of children) {
        const group = child.attributes?.['elementPackage'];
        if (!group) { ungrouped.push(child); continue; }
        const existing = groups.find(candidate => candidate.name === group);
        if (existing) existing.members.push(child);
        else groups.push({ name: group, members: [child] });
    }
    return { groups, ungrouped };
}

const boundsAttributes = (bounds: Rect) => ({
    'bounds.x': String(Number(bounds.x.toFixed(5))),
    'bounds.y': String(Number(bounds.y.toFixed(5))),
    'bounds.width': String(Number(bounds.width.toFixed(5))),
    'bounds.height': String(Number(bounds.height.toFixed(5))),
});

const relativeRect = (child: Rect, parent: Rect): Rect => ({
    x: (child.x - parent.x) / parent.width,
    y: (child.y - parent.y) / parent.height,
    width: child.width / parent.width,
    height: child.height / parent.height,
});

const assetUri = (raw: string | undefined) => !raw ? ''
    : raw.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `/${raw}`;

function fileData(file: File): Promise<{ base64: string; width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error ?? new Error('Could not read the image.'));
        reader.onload = () => {
            const url = String(reader.result);
            const image = new Image();
            image.onerror = () => reject(new Error('The selected file is not a readable image.'));
            image.onload = () => resolve({
                base64: url.slice(url.indexOf(',') + 1),
                width: image.naturalWidth,
                height: image.naturalHeight,
            });
            image.src = url;
        };
        reader.readAsDataURL(file);
    });
}

export function nextUiElementId(elements: MemoElement[]): string {
    const highest = elements.reduce((max, element) => {
        const numbers = [element.id, element.shortId, element.attributes.id, element.attributes.providedId]
            .map(value => /^UIE-(\d+)$/i.exec(value ?? ''))
            .filter((match): match is RegExpExecArray => !!match)
            .map(match => Number(match[1]));
        return Math.max(max, ...numbers);
    }, 0);
    return `UIE-${String(highest + 1).padStart(3, '0')}`;
}

export function nextUiAssetId(captures: MemoElement[]): string {
    const highest = captures.reduce((max, capture) => {
        const numbers = [capture.id, capture.shortId, capture.attributes.id, capture.attributes.providedId]
            .map(value => /^UIA-(\d+)$/i.exec(value ?? ''))
            .filter((match): match is RegExpExecArray => !!match)
            .map(match => Number(match[1]));
        return Math.max(max, ...numbers);
    }, 0);
    return `UIA-${String(highest + 1).padStart(3, '0')}`;
}

export function usageIdentifier(stableId: string, prefix: string, elements: MemoElement[]): string {
    const suffix = stableId.match(/(\d+)$/)?.[1] ?? '1';
    const base = `${prefix}${Number(suffix)}`;
    // An id is qualified (`pkg::owner::name`) but a usage identifier is the bare name, so compare names.
    const ids = new Set(elements.map(element => element.id.split('::').pop()));
    if (!ids.has(base)) return base;
    let counter = 2;
    while (ids.has(`${base}_${counter}`)) counter++;
    return `${base}_${counter}`;
}

export function screenForLayout(layout: { id: string; name: string }, screens: MemoElement[]): MemoElement | undefined {
    const byId = screens.find(screen => screen.id === layout.id);
    if (byId) return byId;
    // A layout view is identified by the AUTHORED id it shares with the screen
    // it draws (`@MemoIdentity providedId = "UIE-001"` on both), and a
    // DiagramDTO's id is that authored id. The element's `id` is its usage
    // name, so comparing the two above can only match a project that names the
    // usage after the id — which is why the shipped example listed no screens
    // at all until this line existed.
    const byAuthoredId = screens.find(screen =>
        (screen.attributes?.['providedId'] ?? screen.attributes?.['id'] ?? screen.shortId) === layout.id);
    if (byAuthoredId) return byAuthoredId;
    const normalizedLayout = layout.name.toLowerCase().replace(/region layout|screen layout|[^a-z0-9]/g, '');
    return screens.find(screen => {
        const normalizedScreen = screen.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        return normalizedScreen.length > 0
            && (normalizedLayout.includes(normalizedScreen) || normalizedScreen.includes(normalizedLayout));
    });
}

/**
 * How long to wait for a write to come back in the rebuilt model.
 *
 * Several flows here are two writes that only make sense together: create the
 * element, wait for it to appear, then connect it to its parent — the server
 * resolves relationship endpoints against the current revision, so the wait is
 * real. A write recompiles the whole project before the model is published,
 * which on a large model is 10-14s, so the previous 10s expired mid-flight and
 * the SECOND write was silently skipped: a drawn region written to source but
 * never attached to its screen, landing at package level and never appearing on
 * the canvas. Same for an auto-detected region once accepted, and for an
 * annotation.
 *
 * These waits do not fail safe — ending one early leaves a half-made edit — so
 * the value is chosen to be longer than any plausible recompile.
 */
const MODEL_ARRIVAL_TIMEOUT_MS = 90_000;

/** Wait for a declared view to come back in the rebuilt model. */
async function waitForDiagram(id: string): Promise<boolean> {
    const deadline = Date.now() + MODEL_ARRIVAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        if (useModelStore.getState().model?.diagrams?.some(diagram => diagram.id === id)) return true;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
}

async function waitForRelationship(type: string, sourceId: string, targetId: string): Promise<boolean> {
    const deadline = Date.now() + MODEL_ARRIVAL_TIMEOUT_MS;
    while (Date.now() < deadline) {
        const relationship = useModelStore.getState().model?.relationships.find(candidate =>
            candidate.type.toLowerCase() === type.toLowerCase()
            && candidate.sourceId === sourceId
            && candidate.targetId === targetId);
        if (relationship) return true;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    return false;
}

const hasRelationship = (type: string, sourceId: string, targetId: string) =>
    !!useModelStore.getState().model?.relationships.some(candidate =>
        candidate.type.toLowerCase() === type.toLowerCase()
        && candidate.sourceId === sourceId
        && candidate.targetId === targetId);

/** Dedicated screen-layout authoring and traceability surface. */
export function UiScreensWorkspace() {
    const place = usePlaceName('UI Screens');
    // Read the full model so UI screens belonging to constituent systems are always visible
    // even when the header workspace is set to a System of Systems; UiScreensBook provides
    // its own system/software picker and defaults to the active workspace when it has screens.
    const model = useModelStore(s => s.model);
    const activeWorkspace = useModelStore(s => s.workspace);
    const createModelElement = useModelStore(s => s.createModelElement);
    const persistElementAttributes = useModelStore(s => s.persistElementAttributes);
    const createRelationship = useModelStore(s => s.createRelationship);
    const createDiagram = useModelStore(s => s.createDiagram);
    const inspectElement = useModelStore(s => s.inspectElement);
    const selectedElementId = useModelStore(s => s.selectedElementId);
    const deleteModelElement = useModelStore(s => s.deleteModelElement);
    const createPackage = useModelStore(s => s.createPackage);
    const moveElementToPackage = useModelStore(s => s.moveElementToPackage);
    const [selectedId, setSelectedId] = useState<string>();
    const [captureId, setCaptureId] = useState<string>();
    const [drawMode, setDrawMode] = useState(false);
    const [build, setBuild] = useState('');
    const [status, setStatusText] = useState('');
    const [statusFailed, setStatusFailed] = useState(false);
    const setStatus = (text: string, failed = false) => { setStatusText(text); setStatusFailed(failed); };
    const [savingRegions, setSavingRegions] = useState<{ id: string; bounds: Rect; name: string }[]>([]);
    const [createScreenOpen, setCreateScreenOpen] = useState(false);
    const [screenName, setScreenName] = useState('NewUIScreen');
    const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
    const [proposals, setProposals] = useState<ScreenRegionProposal[]>([]);
    const proposalsRef = useRef<ScreenRegionProposal[]>([]);
    proposalsRef.current = proposals;
    const setProposalsLive = (updater: ScreenRegionProposal[] | ((current: ScreenRegionProposal[]) => ScreenRegionProposal[])) => {
        setProposals(current => {
            const next = typeof updater === 'function' ? updater(current) : updater;
            proposalsRef.current = next;
            return next;
        });
    };
    /**
     * Tracks which tree nodes are EXPANDED, so an empty set opens the tree
     * fully collapsed. A UI screen model is wide and shallow — every screen
     * carries its whole element tree — and opening it fully expanded buried
     * the screen list itself under hundreds of rows, so the reader could not
     * see what screens exist without scrolling past the first one's contents.
     */
    const [expandedTree, setExpandedTree] = useState<Set<string>>(new Set());
    /** Software groups the person folded; every group starts open. */
    const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
    const proposalElementIds = useRef(new Map<string, string>());
    // One save per proposal, however many clicks or children ask for it.
    const proposalSaves = useRef(new Map<string, Promise<string | undefined>>());
    const uploadInputRef = useRef<HTMLInputElement>(null);
    /**
     * Read is the page's default, as the viewpoint book is; Edit is the screen editor. Both, and the screen and region
     * being read, live in the address so a page can be linked and Back works.
     */
    const [params, setParams] = useSearchParams();
    const editing = !isStaticViewer() && params.get('mode') === 'edit';

    const layouts = useMemo(
        () => (model?.diagrams ?? []).filter(diagram => diagram.viewKind === 'geometry'),
        [model],
    );
    const captures = useMemo(() => model ? listCaptures(model) : [], [model]);
    const screens = useMemo(
        () => model ? Object.values(model.elements).filter(element =>
            element.kind === 'UIElement' && element.attributes['formKind']?.endsWith('screen')) : [],
        [model],
    );
    const selected = useMemo(() => layouts.find(layout => layout.id === selectedId), [layouts, selectedId]);
    const selectedScreen = useMemo(
        () => selected ? screenForLayout(selected, screens) : undefined,
        [selected, screens],
    );
    /** Each layout paired with the root screen it shows, in layout order: the rows the left tree lists. */
    const screenRows = useMemo(() => !model ? [] : layouts.flatMap(layout => {
        const screen = screenForLayout(layout, screens)
            ?? screens.find(candidate => captureForScreen(model, candidate.id)?.attributes.captureContext === layout.name);
        return screen ? [{ layout, screen }] : [];
    }), [layouts, model, screens]);
    const allScreenGroups = useMemo(
        () => model ? groupScreensBySoftware(model, screenRows, row => row.screen) : { groups: [], uncategorized: [] },
        [model, screenRows],
    );
    const [screenQuery, setScreenQuery] = useState('');
    const [screenSystems, setScreenSystems] = useState<string[]>([]);
    const systemOptions = useMemo(() => screenSystemOptions(allScreenGroups), [allScreenGroups]);
    const screenGroups = useMemo(
        () => filterScreenGroups(allScreenGroups, row => row.screen, { systems: screenSystems, query: screenQuery }),
        [allScreenGroups, screenSystems, screenQuery],
    );
    /** The software under the system it is part of, when the model has several. */
    const membership = model?.workspaceMembership;
    const bySystem = listsBySystem(membership);
    const softwareBySystem = useMemo(
        () => systemSections(screenGroups.groups, group => (bySystem ? membership?.home?.[group.owner.id] : undefined), membership),
        [screenGroups, bySystem, membership],
    );
    /** The reader's contents: every screen, unfiltered, under its software, numbered in the order listed. */
    const bookGroups = useMemo((): ScreenBookGroup[] => {
        if (!model) return [];
        const sections = systemSections(allScreenGroups.groups, group => (bySystem ? membership?.home?.[group.owner.id] : undefined), membership);
        const softwareName = (owner: MemoElement) => owner.attributes?.['label']?.trim() || owner.name;
        const ordered = sections.flatMap(section => section.items.map(group => ({
            key: `software:${group.owner.id}`,
            systemId: bySystem ? membership?.home?.[group.owner.id] : undefined,
            heading: bySystem ? `${section.label} · ${softwareName(group.owner)}` : softwareName(group.owner),
            rows: group.items,
        })));
        if (allScreenGroups.uncategorized.length) {
            ordered.push({ key: 'software:__uncategorized__', systemId: undefined, heading: UNCATEGORIZED, rows: allScreenGroups.uncategorized });
        }
        let next = 1;
        return ordered.map(group => {
            const chapters = screenChapters(model, group.rows, next);
            next += chapters.length;
            return { key: group.key, systemId: group.systemId, heading: group.heading, chapters };
        });
    }, [model, allScreenGroups, bySystem, membership]);
    const preferredGroupKey = useMemo(() => {
        if (!activeWorkspace) return undefined;
        return bookGroups.find(g => g.systemId === activeWorkspace && g.chapters.length > 0)?.key;
    }, [bookGroups, activeWorkspace]);
    const bookChapters = useMemo(() => bookGroups.flatMap(group => group.chapters), [bookGroups]);
    /** An element named in the address by the id a reader sees, or by its element id. */
    const named = (value: string | null, among: MemoElement[]) =>
        value ? among.find(element => element.id === value) ?? among.find(element => citedId(element) === value) : undefined;
    const toggleGroup = (key: string) => setCollapsedGroups(current => {
        const next = new Set(current);
        if (!next.delete(key)) next.add(key);
        return next;
    });
    const filtering = screenQuery.trim() !== '' || screenSystems.length > 0;
    /** As the Explorer's system filter: with nothing chosen all show, so the first click picks that system alone. */
    const toggleScreenSystem = (value: string) => setScreenSystems(current => {
        if (current.length === 0) return [value];
        const next = current.includes(value) ? current.filter(v => v !== value) : [...current, value];
        return next.length === systemOptions.length ? [] : next;
    });
    const captureOwner = useMemo(() => {
        const owners = new Map<string, string>();
        for (const relationship of model ? relationshipsOfType(model, 'capturesScreen') : []) {
            owners.set(relationship.sourceId, relationship.targetId);
        }
        return owners;
    }, [model]);
    const linkedCaptures = useMemo(
        () => selectedScreen
            ? captures.filter(capture => captureOwner.get(capture.id) === selectedScreen.id)
            : [],
        [captureOwner, captures, selectedScreen],
    );

    useEffect(() => {
        if (!layouts.some(layout => layout.id === selectedId)) setSelectedId(layouts[0]?.id);
    }, [layouts, selectedId]);
    useEffect(() => {
        if (!linkedCaptures.some(capture => capture.id === captureId)) {
            setCaptureId(linkedCaptures[0]?.id ?? '__none__');
        }
    }, [captureId, linkedCaptures]);
    useEffect(() => {
        setProposalsLive([]);
        proposalElementIds.current.clear();
    }, [captureId]);
    /**
     * Opening the editor from a link, or from the reader, opens the screen and region the address names. Selecting
     * happens here, after the address has changed, and not in the click that changes it: a selection rewrites the
     * address too, and made in the same moment it rewrote it from the old one and dropped `mode=edit`.
     */
    const screenParam = params.get('screen');
    const regionParam = params.get('region');
    const chaptersReady = bookChapters.length > 0;
    useEffect(() => {
        if (!editing || !model) return;
        const screenElement = named(screenParam, bookChapters.map(chapter => chapter.screen));
        const chapter = bookChapters.find(candidate => candidate.screen === screenElement);
        if (!chapter) return;
        setSelectedId(chapter.layoutId);
        const region = named(regionParam, chapter.sections.map(section => section.element));
        const capture = region ? captureForSelectionContext(model, chapter.screen.id, region.id) : captureForScreen(model, chapter.screen.id);
        if (capture) setCaptureId(capture.id);
        inspectElement((region ?? chapter.screen).id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing, screenParam, regionParam, chaptersReady]);
    /** The reader shows no Properties: leaving the editor lets go of its selection, once the address has changed. */
    const wasEditing = useRef(editing);
    useEffect(() => {
        if (wasEditing.current && !editing) inspectElement(null);
        wasEditing.current = editing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing]);

    if (!model) return null;
    const scene = computeScreenLayout(model, { captureId });
    const uiElements = Object.values(model.elements).filter(element => element.kind === 'UIElement');
    const screen = selectedScreen ?? scene.screen;
    const byStableId = new Map(uiElements.map(element => [element.id, element]));
    const composedChildren = new Map<string, MemoElement[]>();
    for (const relationship of relationshipsOfType(model, 'composes')) {
        const child = byStableId.get(relationship.targetId);
        if (!child) continue;
        composedChildren.set(relationship.sourceId, [...(composedChildren.get(relationship.sourceId) ?? []), child]);
    }

    const selectLayout = (layoutId: string, screenElement?: MemoElement, element?: MemoElement) => {
        setSelectedId(layoutId);
        // The address follows the screen being edited, so Done returns the reader to it.
        if (editing && screenElement) setParams(current => {
            const next = new URLSearchParams(current);
            next.set('screen', citedId(screenElement));
            if (element && element.id !== screenElement.id) next.set('region', citedId(element));
            else next.delete('region');
            return next;
        }, { replace: true });
        const contextCapture = screenElement && element
            ? captureForSelectionContext(model, screenElement.id, element.id)
            : screenElement ? captureForScreen(model, screenElement.id) : undefined;
        if (contextCapture) setCaptureId(contextCapture.id);
        if (element) inspectElement(element.id);
    };

    const toggleTree = (id: string) => setExpandedTree(current => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
    });

    /**
     * Report a package edit the way every other surface does: silence on
     * success, the writer's own words on failure.
     */
    const report = async (pending: Promise<{ success: boolean; error?: string }>) => {
        const result = await pending;
        if (!result.success) void alertDialog(result.error ?? 'The package could not be written.');
    };

    /**
     * Group this element with a package declared beside it.
     *
     * The package goes inside the element's OWNER, not inside the element:
     * "these six buttons are the header" is a claim about the screen's members,
     * so the container has to be a member of the screen too.
     */
    const groupInNewPackage = async (element: MemoElement) => {
        const parent = groupParentPath(model, element);
        const name = await askText(parent
            ? `Name the group inside ${parent.split('::').pop()}`
            : 'Name the group');
        if (!name?.trim()) return;
        const created = await createPackage(name.trim(), parent);
        if (!created.success) { void alertDialog(created.error ?? 'The package could not be created.'); return; }
        const qualifiedName = `${parent}::${name.trim()}`;
        await waitForPackage(qualifiedName);
        await report(moveElementToPackage(element.id, qualifiedName));
    };

    /** Move this element into a grouping package that already exists beside it. */
    const moveIntoGroup = async (element: MemoElement) => {
        const parent = groupParentPath(model, element);
        const existing = siblingGroups(model, element);
        const name = await askText(existing.length
            ? `Move into which group? (${existing.join(', ')})`
            : 'Move into which group?', element.attributes?.['elementPackage'] ?? existing[0] ?? '');
        if (!name?.trim()) return;
        await report(moveElementToPackage(element.id, `${parent}::${name.trim()}`));
    };

    /** The grouping actions a UI element's context menu offers. */
    const groupActions = (element: MemoElement) => [
        { label: 'Group in new package…', onSelect: () => { void groupInNewPackage(element); } },
        ...(siblingGroups(model, element).length > 0
            ? [{ label: 'Move into group…', onSelect: () => { void moveIntoGroup(element); } }]
            : []),
    ];

    /**
     * The children of one UI element, with grouping packages made visible.
     *
     * A screen is authored as one part tree, and a `package` inside it groups
     * without decomposing — `part scrHome : UIElement { package grpHeader {
     * part btnBack : UIElement; } }`. The members stay contained by the screen,
     * which is why they arrive here as its composed children; the package only
     * labels the grouping, so it is a display node and nothing else. Without
     * this the header's buttons sat beside the footer's in one flat list and
     * the grouping the author wrote was invisible.
     */
    const renderChildren = (children: MemoElement[], layoutId: string, screenElement: MemoElement, depth: number): React.ReactNode => {
        const { groups, ungrouped } = groupUiChildren(children);
        const rendered = ungrouped.map(child => renderRegionBranch(child, layoutId, screenElement, depth));
        return <>
            {groups.map(group => {
                const groupKey = `group:${screenElement.id}:${group.name}`;
                return (
                    <div key={groupKey} role="none">
                        <ExplorerTreeRow
                            id={groupKey}
                            label={group.name}
                            depth={depth}
                            hasChildren
                            expanded={expandedTree.has(groupKey)}
                            selected={false}
                            badge="PKG"
                            badgeColor="#6B7280"
                            count={group.members.length}
                            title={`Grouping package — ${group.members.length} UI elements. The package groups; the screen still owns them.`}
                            onClick={() => toggleTree(groupKey)}
                        />
                        {expandedTree.has(groupKey) && (
                            <div role="group">
                                {group.members.map(member => renderRegionBranch(member, layoutId, screenElement, depth + 1))}
                            </div>
                        )}
                    </div>
                );
            })}
            {rendered}
        </>;
    };

    /** One root screen row and, when open, its regions. */
    const renderScreenRow = ({ layout, screen: screenElement }: { layout: { id: string }; screen: MemoElement }, depth: number): React.ReactNode => {
        const screenKey = `screen:${screenElement.id}`;
        const regions = composedChildren.get(screenElement.id) ?? [];
        return (
            <div key={screenKey} role="none" style={{ marginBottom: 4 }}>
                <ExplorerTreeRow
                    id={screenKey}
                    label={<ExplorerElementIdentity element={screenElement} />}
                    depth={depth}
                    hasChildren={regions.length > 0}
                    expanded={expandedTree.has(screenKey)}
                    selected={screenElement.id === selectedElementId}
                    badge="UIE"
                    badgeColor={kindColor('UIElement')}
                    title="Root UIElement screen"
                    onClick={() => { if (regions.length) toggleTree(screenKey); selectLayout(layout.id, screenElement, screenElement); }}
                    onDelete={() => deleteModelElement(screenElement.id)}
                />
                {expandedTree.has(screenKey) && (
                    <div role="group">
                        {renderChildren(regions, layout.id, screenElement, depth + 1)}
                    </div>
                )}
            </div>
        );
    };

    /**
     * A software system's screens under its heading, as the part picker heads a system; "Uncategorized" for screens
     * no software composes. Groups start open, so every screen is in sight.
     */
    const renderScreenGroup = (
        key: string, label: React.ReactNode, rows: { layout: { id: string }; screen: MemoElement }[], title: string, uncategorized = false,
    ): React.ReactNode => {
        const open = !collapsedGroups.has(key);
        return (
            <div key={key} role="none" style={{ marginBottom: 6 }}>
                <ExplorerFolderRow
                    id={key} label={label} expanded={open} heading={!uncategorized}
                    tint={uncategorized ? COLOR.muted : undefined} color={uncategorized ? COLOR.faint : COLOR.muted}
                    title={title} count={rows.length} countColor={COLOR.muted}
                    onToggle={() => toggleGroup(key)}
                />
                {open && uncategorized && (
                    <p style={{ margin: '2px 12px 6px 28px', fontSize: FONT.xs, color: COLOR.muted, lineHeight: 1.45 }}>{title}</p>
                )}
                {open && <div role="group">{rows.map(row => renderScreenRow(row, 1))}</div>}
            </div>
        );
    };

    const renderRegionBranch = (element: MemoElement, layoutId: string, screenElement: MemoElement, depth: number): React.ReactNode => (
        <div key={element.id} role="none">
            <ExplorerTreeRow
                id={`element:${element.id}`}
                label={<ExplorerElementIdentity element={element} />}
                depth={depth}
                hasChildren={(composedChildren.get(element.id) ?? []).length > 0}
                expanded={expandedTree.has(`element:${element.id}`)}
                selected={element.id === selectedElementId}
                badge="UIE"
                badgeColor={kindColor('UIElement')}
                count={(composedChildren.get(element.id) ?? []).length || undefined}
                title={`${element.name} · ${element.attributes.formKind ?? 'UIElement'}`}
                onClick={() => {
                    if ((composedChildren.get(element.id) ?? []).length) toggleTree(`element:${element.id}`);
                    selectLayout(layoutId, screenElement, element);
                }}
                onDelete={() => deleteModelElement(element.id)}
                actions={groupActions(element)}
            />
            {expandedTree.has(`element:${element.id}`)
                && renderChildren(composedChildren.get(element.id) ?? [], layoutId, screenElement, depth + 1)}
        </div>
    );

    const createLink = async (type: string, sourceId: string, targetId: string) => {
        let lastError = '';
        for (let attempt = 0; attempt < 3; attempt++) {
            if (hasRelationship(type, sourceId, targetId)) return;
            const result = await createRelationship({
                type, sourceId, targetId, direction: 'outgoing', selectedElementId: sourceId,
            });
            if (result.success && await waitForRelationship(type, sourceId, targetId)) return;
            lastError = result.success
                ? 'The relationship was written but did not appear in the rebuilt model.'
                : result.error ?? 'The relationship could not be created.';
            await new Promise(resolve => setTimeout(resolve, 250 * (attempt + 1)));
        }
        throw new Error(lastError || `Could not connect ${targetId} beneath ${sourceId}.`);
    };

    const createRootScreen = async () => {
        const name = screenName.trim();
        if (!name) return;
        setStatus('Creating UI screen…');
        try {
            const stableId = nextUiElementId(uiElements);
            const optimisticId = createModelElement({
                id: usageIdentifier(stableId, 'uiElement', uiElements),
                name,
                kind: 'UIElement',
                construct: 'part',
                layer: 'implementation',
                // A new root screen has no parent to inherit a file from, so it
                // joins the screen currently open: UI screens are authored
                // together and belong in the same file. Naming a generated file
                // outright put it outside the project's configured source roots,
                // where `memo validate` and the selected compiler never look. The
                // generated file remains only for the very first screen, with
                // nothing open.
                file: screen?.file || 'model/generated.sysml',
                doc: '',
                attributes: {
                    providedId: stableId,
                    description: `Root user-interface screen ${name}.`,
                    formKind: 'UIElementFormKind::screen',
                    disclosureKind: 'UIDisclosureKind::inline',
                    detectionMethod: 'BoundsDetectionKind::manual',
                    'bounds.x': '0', 'bounds.y': '0', 'bounds.width': '1', 'bounds.height': '1',
                },
            });
            const elementId = await awaitSavedElement(optimisticId, useModelStore.getState().model?.elements[optimisticId]);
            const viewpointId = model.viewpoints?.find(viewpoint =>
                viewpoint.label.toLowerCase().includes('ui layout'))?.id ?? '__model';
            createDiagram({
                // The geometry is the UIElement's authored view, not another
                // semantic parent between the screen and its child UIElements.
                id: stableId,
                name: `${name} — Region Layout`,
                diagramType: 'geometry',
                viewKind: 'geometry',
                viewpointId,
                elementIds: [elementId],
                activate: false,
            });
            // `createDiagram` is fire-and-forget, and the server declares the
            // view in SysML or refuses — there is no sidecar to fall back to. So
            // the success message below cannot simply follow: the screen element
            // IS written either way, and reporting success for a screen with no
            // view would be a lie. No local view is invented to paper over it;
            // not recording views outside the model is the point.
            if (!await waitForDiagram(stableId)) {
                setStatus('The screen was saved, but its view was not declared in SysML — see the server log. '
                    + 'Views are not recorded outside the model, so no view was created.');
                return;
            }
            setSelectedId(stableId);
            setCaptureId('__none__');
            inspectElement(elementId);
            setCreateScreenOpen(false);
            setScreenName('NewUIScreen');
            setStatus('UI screen created. Choose a capture asset or upload one.');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };

    const chooseCaptureAsset = async (capture: MemoElement) => {
        if (!screen) return setStatus('Create or select a UI screen first.');
        const ownerId = captureOwner.get(capture.id);
        if (ownerId && ownerId !== screen.id) {
            const owner = Object.values(model.elements).find(element => element.id === ownerId);
            return setStatus(`“${capture.name}” already depicts ${owner?.name ?? ownerId}; duplicate the asset before reassigning it.`);
        }
        try {
            if (!ownerId) await createLink('CapturesScreen', capture.id, screen.id);
            setCaptureId(capture.id);
            setAssetLibraryOpen(false);
            setStatus(`Using capture asset “${capture.name}”.`);
        } catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };

    const createRegion = async (bounds: Rect, options: {
        parentElementId?: string;
        automatic?: boolean;
        confidence?: number;
        name?: string;
    } = {}): Promise<string | undefined> => {
        if (!screen) {
            setStatus('Add or capture a screen before drawing regions.');
            return undefined;
        }
        setDrawMode(false);
        // The model is rebuilt before the region shows; on a large model that is most of a minute, so say so.
        setStatus('Saving region: the model is rebuilt first, which can take a minute on a large model…');
        try {
            // Read the model as it is NOW, not as this render saw it: accepting several regions in a row
            // would otherwise hand each one the same id, and the later ones would be reported saved on the
            // strength of the first.
            const liveElements = Object.values(useModelStore.getState().model?.elements ?? {}).filter(element => element.kind === 'UIElement');
            const stableId = nextUiElementId(liveElements);
            const id = usageIdentifier(stableId, 'uiElement', liveElements);
            // A region belongs INSIDE its parent: containment is the part tree, so it is declared in the
            // parent's body, in the parent's file. There is no separate link to author afterwards.
            const parentId = options.parentElementId ?? screen.id;
            const parent = useModelStore.getState().model?.elements[parentId];
            createModelElement({
                id,
                name: options.name?.trim() || `Region ${stableId}`,
                kind: 'UIElement',
                construct: 'part',
                layer: screen.layer,
                file: parent?.file || screen.file || 'model/generated.sysml',
                package: parentId,
                doc: '',
                attributes: {
                    providedId: stableId,
                    ...boundsAttributes(bounds),
                    formKind: 'UIElementFormKind::panel',
                    disclosureKind: 'UIDisclosureKind::inline',
                    detectionMethod: options.automatic ? 'BoundsDetectionKind::automaticConfirmed' : 'BoundsDetectionKind::manual',
                    ...(options.confidence !== undefined ? { detectionConfidence: String(Number(options.confidence.toFixed(3))) } : {}),
                    ...(options.automatic ? { confirmedBy: 'currentReviewer', confirmedAt: new Date().toISOString() } : {}),
                    boundaryColor: '#14B8A6',
                    boundaryOpacity: '0.12',
                },
            });
            const savedId = await awaitSavedElement(id, useModelStore.getState().model?.elements[id]);
            setStatus('Region saved.');
            return savedId;
        } catch (error) {
            setStatus(`The region was not saved. ${error instanceof Error ? error.message : String(error)}`, true);
            return undefined;
        }
    };

    const uploadCapture = async (file: File) => {
        if (!selected || !screen) return setStatus('Choose a geometry view with a screen before uploading.');
        setStatus('Saving capture…');
        try {
            const data = await fileData(file);
            const extension = file.name.toLowerCase().split('.').pop();
            const mediaType = (file.type || (extension === 'png'
                ? 'image/png'
                : extension === 'webp'
                    ? 'image/webp'
                    : extension === 'jpg' || extension === 'jpeg'
                        ? 'image/jpeg'
                        : '')) as 'image/png' | 'image/jpeg' | 'image/webp';
            if (!mediaType) throw new Error('Choose a PNG, JPEG, or WebP capture.');
            const saved = await requestScreenCaptureUpload({
                viewName: selected.name,
                fileName: file.name,
                base64: data.base64,
                mediaType,
            });
            if (!saved.success || !saved.imageUri || !saved.imageHash) throw new Error(saved.error || 'Capture upload failed.');
            const stableId = nextUiAssetId(captures);
            const id = createModelElement({
                id: usageIdentifier(stableId, 'uiAsset', captures),
                name: `${screen.name} capture`,
                kind: 'ScreenCapture',
                construct: 'part',
                layer: screen.layer,
                file: screen.file || 'model/generated.sysml',
                doc: '',
                attributes: {
                    providedId: stableId,
                    imageUri: saved.imageUri,
                    imageHash: saved.imageHash,
                    pixelWidth: String(data.width),
                    pixelHeight: String(data.height),
                    capturedBuild: build.trim(),
                    captureContext: selected.name,
                },
            });
            const savedId = await awaitSavedElement(id, useModelStore.getState().model?.elements[id]);
            await createLink('CapturesScreen', savedId, screen.id);
            // Normalized bounds migrate to a new capture. Automatically detected
            // regions must be reviewed again; manual regions keep their disposition.
            for (const element of uiElements) {
                if (/::automatic(Confirmed)?$/.test(element.attributes.detectionMethod ?? '')) {
                    // Back to `automatic`, not just cleared: a box reads as awaiting review when it is
                    // `automatic` with no confirmer, and `automaticConfirmed` would keep claiming a human agreed.
                    persistElementAttributes(element.id, {
                        detectionMethod: 'BoundsDetectionKind::automatic', confirmedBy: '', confirmedAt: '',
                    });
                }
            }
            setCaptureId(savedId);
            setStatus('Capture saved; automatic regions require confirmation.');
        } catch (error) {
            setStatus(error instanceof Error ? error.message : String(error));
        }
    };

    const detectRegions = async () => {
        if (!scene.imageUri) return setStatus('Attach a screen-capture asset before detecting regions.', true);
        setStatus('Detecting nested boundaries…');
        try {
            const detected = await detectBoundariesFromImage(scene.imageUri);
            const next = detected.map((candidate, index): ScreenRegionProposal => ({
                id: `proposal-${index + 1}`,
                bounds: candidate.bounds,
                confidence: candidate.confidence,
                parentId: candidate.parentIndex !== undefined ? `proposal-${candidate.parentIndex + 1}` : undefined,
                status: 'pending',
            }));
            proposalElementIds.current.clear();
            setProposalsLive(next);
            setStatus(next.length
                ? `${next.length} boundary proposal${next.length === 1 ? '' : 's'} found. Accept or reject each box.`
                : 'No strong rectangular boundaries were detected; draw regions manually.');
        } catch (error) {
            setStatus(`Detection failed. ${error instanceof Error ? error.message : String(error)}`, true);
        }
    };

    const markProposal = (proposalId: string, status: ScreenRegionProposal['status']) =>
        setProposalsLive(current => current.map(candidate => (candidate.id === proposalId ? { ...candidate, status } : candidate)));

    const acceptProposal = (proposalId: string, name?: string): Promise<string | undefined> => {
        const running = proposalSaves.current.get(proposalId);
        if (running) return running;
        const save = saveProposal(proposalId, name).finally(() => proposalSaves.current.delete(proposalId));
        proposalSaves.current.set(proposalId, save);
        return save;
    };

    const saveProposal = async (proposalId: string, name?: string): Promise<string | undefined> => {
        const existing = proposalElementIds.current.get(proposalId);
        if (existing) return existing;
        const proposal = proposalsRef.current.find(candidate => candidate.id === proposalId);
        if (!proposal || proposal.status === 'rejected' || proposal.status === 'accepted') return existing;
        markProposal(proposalId, 'saving');
        let parentElementId: string | undefined;
        let authoredBounds = proposal.bounds;
        if (proposal.parentId) {
            const parent = proposalsRef.current.find(candidate => candidate.id === proposal.parentId);
            if (parent && parent.status !== 'rejected') {
                parentElementId = await acceptProposal(parent.id);
                if (parentElementId) authoredBounds = relativeRect(proposal.bounds, parent.bounds);
            }
        }
        // Re-check live status in case the user rejected this proposal while its parent was saving.
        const latest = proposalsRef.current.find(candidate => candidate.id === proposalId);
        if (!latest || latest.status === 'rejected') return undefined;

        const elementId = await createRegion(authoredBounds, {
            parentElementId,
            name: name?.trim() || undefined,
            automatic: true,
            confidence: proposal.confidence,
        });
        if (elementId) {
            proposalElementIds.current.set(proposalId, elementId);
            markProposal(proposalId, 'accepted');
        } else {
            const after = proposalsRef.current.find(candidate => candidate.id === proposalId);
            if (after && after.status !== 'rejected') markProposal(proposalId, 'pending');
        }
        return elementId;
    };

    // Parents are accepted before their children, which acceptProposal also guarantees.
    const acceptAllProposals = async () => {
        const pendingIds = proposalsRef.current.filter(candidate => candidate.status === 'pending').map(c => c.id);
        let accepted = 0;
        let failed = 0;
        for (const id of pendingIds) {
            const current = proposalsRef.current.find(c => c.id === id);
            if (!current || current.status !== 'pending') continue;
            setStatus(`Accepting region ${accepted + 1} of ${pendingIds.length}…`);
            const saved = await acceptProposal(id);
            if (saved) accepted += 1;
            else failed += 1;
        }
        if (accepted > 0 || failed > 0) {
            setStatus(
                failed > 0
                    ? `Accepted ${accepted} region${accepted === 1 ? '' : 's'}; ${failed} failed.`
                    : `Accepted ${accepted} region${accepted === 1 ? '' : 's'}.`,
                failed > 0,
            );
        }
    };

    /** Every pending proposal at once; one already accepted is a region in the model and stays. */
    const rejectAllProposals = () => {
        const pending = proposalsRef.current.filter(candidate => candidate.status === 'pending' || candidate.status === 'saving').length;
        setProposalsLive(current => current.map(proposal => (proposal.status === 'pending' ? { ...proposal, status: 'rejected' } : proposal)));
        setStatus(`Rejected ${pending} proposal${pending === 1 ? '' : 's'}.`);
    };

    const rejectProposal = (proposalId: string) => {
        const rejected = new Set<string>([proposalId]);
        let changed = true;
        while (changed) {
            changed = false;
            for (const proposal of proposalsRef.current) {
                if (proposal.parentId && rejected.has(proposal.parentId) && !rejected.has(proposal.id)) {
                    rejected.add(proposal.id); changed = true;
                }
            }
        }
        setProposalsLive(current => current.map(proposal =>
            rejected.has(proposal.id) ? { ...proposal, status: 'rejected' } : proposal));
        setStatus(`Rejected ${rejected.size} proposal${rejected.size === 1 ? '' : 's'}.`);
    };

    /** Move between Read and Edit, keeping the screen and region in the address. */
    const goTo = (next: { edit?: boolean; screen?: MemoElement; region?: MemoElement }) => {
        const query = new URLSearchParams(params);
        for (const name of ['mode', 'screen', 'region']) query.delete(name);
        if (next.edit) query.set('mode', 'edit');
        if (next.screen) query.set('screen', citedId(next.screen));
        if (next.region) query.set('region', citedId(next.region));
        setParams(query);
    };
    const readScreen = named(params.get('screen'), bookChapters.map(chapter => chapter.screen));
    const readChapter = bookChapters.find(chapter => chapter.screen === readScreen) ?? bookChapters[0];
    const readRegion = readChapter ? named(params.get('region'), readChapter.sections.map(section => section.element)) : undefined;
    if (!editing && bookChapters.length === 0) {
        return (
            <PageFrame title="UI screens" tone={2}
                about="The screens of the device's user interface: each screen's layout, the controls on it, and the requirements and functions each control serves.">
                <PageEmpty title="No screens yet"
                    text="Add a screen, then draw its layout and place its controls. Each control can be traced to the requirement or function it serves."
                    action={<button type="button" className="ui-pill" onClick={() => { setCreateScreenOpen(true); goTo({ edit: true }); }}>Add screen</button>} />
            </PageFrame>
        );
    }
    if (!editing) {
        const elementById = (id?: string) => (id ? Object.values(model.elements).find(element => element.id === id) : undefined);
        return <UiScreensBook model={model} groups={bookGroups} defaultGroupKey={preferredGroupKey} chapterId={readScreen ? readChapter?.screen.id : undefined} sectionId={readRegion?.id}
            onRead={(screenId, regionId) => goTo({ screen: elementById(screenId), region: elementById(regionId) })}
            onEdit={(chapter, section) => goTo({ edit: true, screen: chapter.screen, region: section?.element })}
            onAddScreen={() => { setCreateScreenOpen(true); goTo({ edit: true }); }} />;
    }
    /** The chapter of the screen being edited: its regions, numbered as the reader numbers them. */
    const editChapter = screen ? bookChapters.find(chapter => chapter.screen.id === screen.id) : undefined;
    const finishEditing = () => {
        const region = editChapter?.sections.find(section => section.element.id === selectedElementId)?.element;
        goTo({ screen: editChapter?.screen, region });
    };

    return (
        <div className="flex flex-1 min-h-0 relative" style={{ background: '#F7F7F5' }}>
            <ExplorerShell
                title={place}
                actions={<NewButton label="Add screen" title="Add a screen: a top-level UI element whose layout is drawn here"
                    onClick={() => setCreateScreenOpen(open => !open)} pressed={createScreenOpen} />}
            >
                <div className="px-3 py-2">
                    <div className="flex items-center gap-1">
                        <SearchField value={screenQuery} onChange={setScreenQuery} placeholder="Search screens" label="Search screens by name or id" />
                    </div>
                </div>
                {systemOptions.length > 0 && (
                    <FilterSection things="systems" chosen={screenSystems.length} onShowAll={() => setScreenSystems([])}>
                        {systemOptions.map(option => (
                            <FilterRow key={option.value} label={option.label} count={option.count}
                                checked={screenSystems.includes(option.value)} onToggle={() => toggleScreenSystem(option.value)} />
                        ))}
                    </FilterSection>
                )}
                <div style={{ padding: '4px 12px 16px' }}>
                {createScreenOpen && (
                    <div style={{ margin: '0 4px 12px', padding: 10, background: '#F7F7F5', border: '1px solid #E5E5E0', borderRadius: 8 }}>
                        <label style={{ display: 'block', color: '#6B7280', fontSize: 10, fontWeight: 600, marginBottom: 4 }}>UI ELEMENT NAME</label>
                        <input aria-label="New UI screen name" value={screenName} onChange={event => setScreenName(event.target.value)}
                            onKeyDown={event => { if (event.key === 'Enter') void createRootScreen(); }}
                            style={{ width: '100%', border: '1px solid #D8D8D2', borderRadius: 6, padding: '6px 8px', fontSize: 12 }} />
                        <div className="flex gap-2" style={{ marginTop: 8 }}>
                            <button onClick={() => void createRootScreen()} disabled={!screenName.trim()} style={{
                                flex: 1, border: 0, borderRadius: 6, padding: '5px 8px', background: '#1B3A4B', color: '#FFFFFF', fontSize: 11, cursor: 'pointer',
                            }}>Create screen</button>
                            <button onClick={() => setCreateScreenOpen(false)} style={{
                                border: '1px solid #D8D8D2', borderRadius: 6, padding: '5px 8px', background: '#FFFFFF', color: '#4B5563', fontSize: 11, cursor: 'pointer',
                            }}>Cancel</button>
                        </div>
                    </div>
                )}
                {filtering && screenGroups.groups.length === 0 && screenGroups.uncategorized.length === 0 && (
                    <p style={{ margin: '4px 8px', fontSize: FONT.xs, color: COLOR.muted }}>No screen matches this filter.</p>
                )}
                <div role="tree" aria-label="UI screen hierarchy">
                {softwareBySystem.map(section => {
                    const software = section.items.map(group => renderScreenGroup(
                        `software:${group.owner.id}`, <ExplorerElementIdentity element={group.owner} />, group.items,
                        `${group.owner.name} — the software these screens belong to`));
                    if (!bySystem) return software;
                    const open = !collapsedGroups.has(section.key);
                    return (
                        <div key={section.key} role="none" style={{ marginBottom: 6 }}>
                            <SystemSectionRow section={section} id={section.key} expanded={open} onToggle={() => toggleGroup(section.key)}
                                count={section.items.reduce((sum, group) => sum + group.items.length, 0)} />
                            {open && <div role="group" style={{ marginLeft: 14 }}>{software}</div>}
                        </div>
                    );
                })}
                {screenGroups.uncategorized.length > 0 && renderScreenGroup(
                    'software:__uncategorized__', 'Uncategorized', screenGroups.uncategorized, UNCATEGORIZED_SCREENS_NOTE, true)}
                </div>
                
                </div>
            </ExplorerShell>
            <main className="flex-1 flex flex-col min-w-0 relative">
                {selected ? (
                    <>
                        <div className="flex items-center px-3 py-2" style={{
                            minHeight: 48, background: '#F7F7F5', borderBottom: '1px solid #E5E5E0',
                        }}>
                          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg" style={{
                              width: 'fit-content', maxWidth: '100%', background: '#FFFFFF', border: '1px solid #E5E5E0',
                              boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                          }}>
                            <button type="button" onClick={finishEditing} title="Back to reading this screen" style={{
                                border: 0, borderRadius: 6, padding: '5px 11px', background: '#1B3A4B', color: '#FFFFFF', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                            }}>Done</button>
                            <ToolbarSep />
                            <span title="Choose the independent capture asset used as the canvas backdrop"><Icon.capture /></span>
                            <select aria-label="Attached screen capture" value={captureId ?? '__none__'} onChange={e => setCaptureId(e.target.value)}
                                className="text-xs font-semibold rounded-lg px-2 py-1" style={{ color: '#5B6470', background: '#FFFFFF', border: '1px solid #E2E1DB', maxWidth: 220 }}>
                                {linkedCaptures.length === 0 && <option value="__none__">No capture attached</option>}
                                {linkedCaptures.map(capture => <option key={capture.id} value={capture.id}>{capture.name}</option>)}
                            </select>
                            <IconButton icon={<Icon.info />} onClick={() => scene.capture && inspectElement(scene.capture.id)}
                                ariaLabel="Inspect capture asset" title="Open this ScreenCapture asset in Properties" />
                            <IconButton icon={<Icon.library />} label="Assets" active={assetLibraryOpen}
                                onClick={() => setAssetLibraryOpen(open => !open)} title="Choose a ScreenCapture from the asset library" />
                            <input aria-label="New capture asset build" value={build} onChange={e => setBuild(e.target.value)} placeholder="Asset build"
                                title="Software build that produced the new capture asset"
                                className="text-xs rounded-lg px-2 py-1" style={{ width: 112, color: '#5B6470', background: '#FFFFFF', border: '1px solid #E2E1DB' }} />
                            <ToolbarCluster>
                                <IconButton icon={<Icon.upload />} label="Add capture" onClick={() => uploadInputRef.current?.click()}
                                    title="Create a ScreenCapture asset from a PNG, JPEG, or WebP image" />
                            </ToolbarCluster>
                            <input ref={uploadInputRef} type="file" accept="image/png,image/jpeg,image/webp" hidden
                                onChange={e => e.target.files?.[0] && uploadCapture(e.target.files[0])} />
                            <ToolbarSep />
                            <IconToggle icon={<Icon.rectangle />} label={drawMode ? 'Cancel drawing' : 'Add region'} active={drawMode}
                                onClick={() => setDrawMode(value => !value)} title="Drag a rectangle, then edit the region in Properties" />
                            <IconToggle icon={<Icon.detect />} label="Detect" active={proposals.some(proposal => proposal.status === 'pending')}
                                badge={proposals.filter(proposal => proposal.status === 'pending').length || undefined}
                                onClick={() => void detectRegions()} title="Propose nested regions from detected image boundaries" />
                            {proposals.some(proposal => proposal.status === 'pending') && (
                                <>
                                    <IconButton icon={<span aria-hidden>✓</span>} label="Accept all" onClick={() => void acceptAllProposals()}
                                        title="Accept every pending detected region" />
                                    <IconButton icon={<span aria-hidden>×</span>} label="Reject all" onClick={rejectAllProposals}
                                        title="Reject every pending detected region" />
                                </>
                            )}
                            {status && (statusFailed
                                ? <span role="alert" style={{ marginLeft: 'auto', fontSize: FONT.xs, fontWeight: 600, color: '#B91C1C', background: '#FEE2E2', padding: '3px 8px', borderRadius: 5, maxWidth: 460 }}>{status}</span>
                                : <span role="status" className="truncate" title={status} style={{ marginLeft: 'auto', fontSize: FONT.xs, color: '#6B7280', maxWidth: 320 }}>{status}</span>)}
                          </div>
                        </div>
                        {captureId === '__none__' ? (
                            <div className="flex-1 flex items-center justify-center p-8" style={{ background: '#F7F7F5' }}>
                                <div style={{ width: 'min(560px, 100%)', padding: 28, textAlign: 'center', background: '#FFFFFF', border: '1px solid #E5E5E0', borderRadius: 14, boxShadow: '0 4px 18px rgba(15,23,42,0.06)' }}>
                                    <div style={{ display: 'inline-flex', padding: 12, borderRadius: 12, background: '#E1F5EE', color: '#0F766E' }}><Icon.capture size={28} /></div>
                                    <h2 style={{ margin: '14px 0 6px', color: '#1B3A4B', fontSize: 18, fontWeight: 700 }}>Add a visual asset to {screen?.name}</h2>
                                    <p style={{ margin: '0 auto 18px', maxWidth: 430, color: '#6B7280', fontSize: 12, lineHeight: 1.5 }}>
                                        Upload a new screen capture or link an existing ScreenCapture from the asset library. The asset remains independent and is connected through CapturesScreen.
                                    </p>
                                    <div className="flex justify-center gap-2">
                                        <button onClick={() => uploadInputRef.current?.click()} className="flex items-center gap-2" style={{
                                            padding: '8px 13px', border: 0, borderRadius: 8, background: '#1B3A4B', color: '#FFFFFF', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                                        }}><Icon.upload /> Upload screen capture</button>
                                        <button onClick={() => setAssetLibraryOpen(true)} className="flex items-center gap-2" style={{
                                            padding: '8px 13px', border: '1px solid #D8D8D2', borderRadius: 8, background: '#FFFFFF', color: '#374151', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                                        }}><Icon.library /> Choose from asset library</button>
                                    </div>
                                    <p style={{ margin: '14px 0 0', color: '#9CA3AF', fontSize: 10 }}>You can also create the CapturesScreen relationship later in Properties.</p>
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-1 min-h-0">
                            <ScreenLayoutView
                                diagram={selected}
                                model={model}
                                captureId={captureId}
                                editable
                                drawMode={drawMode}
                                newElementDefaultName={`Region ${nextUiElementId(uiElements)}`}
                                proposals={proposals}
                                onAcceptProposal={(id, name) => void acceptProposal(id, name)}
                                onRejectProposal={rejectProposal}
                                savingRegions={savingRegions}
                                onCreateBounds={(bounds, name) => {
                                    const id = `saving-${Date.now()}`;
                                    setSavingRegions(current => [...current, { id, bounds, name }]);
                                    void createRegion(bounds, { name }).finally(() => setSavingRegions(current => current.filter(region => region.id !== id)));
                                }}
                                onBoundsChange={(id, bounds) => persistElementAttributes(id, boundsAttributes(bounds))}
                            />
                            <ScreenRegionsPanel chapter={editChapter} selectedId={selectedElementId}
                                onSelect={element => { if (editChapter && selected) selectLayout(selected.id, editChapter.screen, element); }} />
                            </div>
                        )}
                        {assetLibraryOpen && (
                            <div className="absolute inset-0 flex items-start justify-center" onMouseDown={event => { if (event.target === event.currentTarget) setAssetLibraryOpen(false); }} style={{
                                zIndex: 50, paddingTop: 70, background: '#0F172A33', backdropFilter: 'blur(1px)',
                            }}>
                                <div role="dialog" aria-label="ScreenCapture asset library" style={{
                                    width: 'min(720px, calc(100% - 40px))', maxHeight: 'calc(100% - 100px)', overflowY: 'auto',
                                    background: '#FFFFFF', border: '1px solid #D1D5DB', borderRadius: 12, boxShadow: '0 18px 50px rgba(15,23,42,0.22)',
                                }}>
                                    <div className="flex items-center" style={{ position: 'sticky', top: 0, zIndex: 2, padding: '12px 14px', background: '#FFFFFF', borderBottom: '1px solid #E5E5E0' }}>
                                        <div style={{ flex: 1 }}><strong style={{ color: '#1B3A4B', fontSize: 14 }}>ScreenCapture asset library</strong><div style={{ color: '#6B7280', fontSize: 10 }}>Choose an unassigned asset or one already linked to this screen.</div></div>
                                        <button aria-label="Close asset library" onClick={() => setAssetLibraryOpen(false)} style={{ width: 28, height: 28, border: 0, borderRadius: 6, background: '#F0F0ED', color: '#4B5563', cursor: 'pointer' }}>×</button>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(205px, 1fr))', gap: 10, padding: 12 }}>
                                        {captures.length === 0 && <div style={{ gridColumn: '1 / -1', padding: 28, textAlign: 'center', color: '#9CA3AF', fontSize: 12 }}>No capture assets yet. Upload the first capture.</div>}
                                        {captures.map(capture => {
                                            const ownerId = captureOwner.get(capture.id);
                                            const owner = ownerId ? Object.values(model.elements).find(element => element.id === ownerId) : undefined;
                                            const available = !ownerId || ownerId === screen?.id;
                                            return <button key={capture.id} disabled={!available} onClick={() => void chooseCaptureAsset(capture)} style={{
                                                display: 'block', minWidth: 0, padding: 0, overflow: 'hidden', textAlign: 'left',
                                                border: `1px solid ${capture.id === captureId ? '#2DD4A8' : '#E5E5E0'}`, borderRadius: 9,
                                                background: capture.id === captureId ? '#F0FDFA' : '#FFFFFF', color: available ? '#374151' : '#9CA3AF', cursor: available ? 'pointer' : 'not-allowed', opacity: available ? 1 : 0.58,
                                            }}>
                                                <div style={{ height: 118, background: '#F3F4F6', borderBottom: '1px solid #E5E5E0' }}>
                                                    {capture.attributes.imageUri
                                                        ? <img src={assetUri(capture.attributes.imageUri)} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                                                        : <div className="flex items-center justify-center h-full"><Icon.capture size={28} /></div>}
                                                </div>
                                                <div style={{ padding: '8px 9px' }}>
                                                    <div className="truncate" style={{ fontSize: 11, fontWeight: 650 }}>{capture.name}</div>
                                                    <div className="truncate" style={{ fontSize: 10, marginTop: 3 }}>{owner ? `Depicts ${owner.name}` : 'Unassigned asset'}</div>
                                                    {capture.attributes.capturedBuild && <div className="truncate" style={{ fontSize: 9, color: '#9CA3AF', marginTop: 2 }}>{capture.attributes.capturedBuild}</div>}
                                                </div>
                                            </button>;
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                ) : (
                    <PageFrame title="UI screens" tone={2}
                        about="The screens of the device's user interface: each screen's layout, the controls on it, and the requirements and functions each control serves.">
                        <PageEmpty title="No screens yet"
                            text="Add a screen, then draw its layout and place its controls. Each control can be traced to the requirement or function it serves."
                            action={<button type="button" className="ui-pill" onClick={() => setCreateScreenOpen(true)}>Add screen</button>} />
                    </PageFrame>
                )}
            </main>
        </div>
    );
}
