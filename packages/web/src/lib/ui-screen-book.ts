// ─── UI Screens, read as a book ──────────────────────────────────────────────
//
// The UI Screens reader is arranged the way the viewpoint book is: a system heads its software, a screen is a
// chapter, and the regions the screen composes are its sections. Arrangement only: the page renders what this
// returns and decides nothing.
//
// Nothing here is stored. A region's picture is the screen's capture cropped at the region's frame rectangle, which
// is recomputed from the authored bounds every time, so a bounds edit or a new capture is reflected at once.
//
// Which capture a region is cropped from is the capture of its nearest captured ancestor (the rule of
// `captureForSelectionContext`, answered here from maps built once per call, since a model has many regions): a region inside a focused capture is cropped from that capture, not from the
// screen's. A region that has a capture of its own is shown whole, as that capture, and its children are cropped
// from it.
import { relationshipsOfType, type MemoElement, type MemoModelDTO } from '@engine/browser';
import { computeScreenLayout, readBounds, type Rect } from '../views/templates/geometry-view';

/** The picture a page shows: one capture, and the part of it in view. */
export interface ScreenFigure {
    captureId: string;
    imageUri: string;
    /** Absent when the capture does not record them; the reader then takes the image's own size. */
    pixelWidth?: number;
    pixelHeight?: number;
    /** The part of the capture shown, 0..1 of the capture. The whole capture is `{0, 0, 1, 1}`. */
    frame: Rect;
}

export interface ScreenSection {
    element: MemoElement;
    /** "2.3", "2.3.1": the chapter number, then the position among its siblings at each depth. */
    number: string;
    /** 1 for a region the screen composes directly. */
    depth: number;
    parentId: string;
    /** The region's rectangle in the capture it is cropped from; absent when it has no bounds or no capture. */
    rect?: Rect;
    /** The capture `rect` is measured in. */
    captureId?: string;
    /** What this region's page shows. */
    figure?: ScreenFigure;
    /** Why the region may not appear in the picture, in the reader's words; absent when it always does. */
    visibilityNote?: string;
    /** Ids of the sections directly below this one. */
    childIds: string[];
}

export interface ScreenChapter {
    screen: MemoElement;
    /** The geometry view that draws this screen; the editor opens it. */
    layoutId: string;
    number: number;
    figure?: ScreenFigure;
    /** Every region below the screen, depth first, in declaration order. */
    sections: ScreenSection[];
    /** Ids of the sections the screen composes directly. */
    childIds: string[];
}

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

const number = (raw: string | undefined): number | undefined => {
    const value = raw === undefined || raw === '' ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : undefined;
};

const enumValue = (raw: string | undefined) => (raw ?? '').split('::').pop() ?? '';

function figureFor(capture: MemoElement | undefined, frame: Rect): ScreenFigure | undefined {
    const raw = capture?.attributes?.['imageUri'];
    if (!capture || !raw) return undefined;
    const imageUri = raw.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `/${raw}`;
    return {
        captureId: capture.id,
        imageUri,
        pixelWidth: number(capture.attributes['pixelWidth']),
        pixelHeight: number(capture.attributes['pixelHeight']),
        frame,
    };
}

/**
 * Why a region may be missing from a still picture. An `overlay` or `transient` element is drawn over the screen
 * only for a while, and a `conditional` one only while its condition holds, so the capture may show the screen
 * without it. Said once on the page rather than left for the reader to puzzle over an empty crop.
 */
export function visibilityNote(element: MemoElement): string | undefined {
    const attributes = element.attributes ?? {};
    const condition = attributes['visibilityCondition']?.trim();
    switch (enumValue(attributes['disclosureKind'])) {
        case 'conditional':
            return condition ? `Shown only while ${condition}; the capture may not show it.` : 'Shown only under a condition; the capture may not show it.';
        case 'overlay':
            return 'Drawn over the screen when opened; the capture may not show it.';
        case 'transient':
            return 'Appears for a short time; the capture may not show it.';
        case 'scrolled':
            return 'Beyond the visible area until scrolled; the capture may not show it.';
        default:
            return undefined;
    }
}

/** The identifier a reader cites and a link carries: the id the compiler shows, else the authored id, else the element id. */
export function citedId(element: MemoElement): string {
    return element.displayId || element.attributes?.['providedId'] || element.shortId || element.id;
}

/**
 * One chapter per screen, numbered from `firstNumber` in the order given. The caller orders the screens as its
 * contents list shows them, so the numbers match what the reader sees.
 */
export function screenChapters(
    model: MemoModelDTO,
    rows: { layout: { id: string }; screen: MemoElement }[],
    firstNumber = 1,
): ScreenChapter[] {
    const byId = new Map(Object.values(model.elements).map(element => [element.id, element]));
    const children = new Map<string, string[]>();
    const parentOf = new Map<string, string>();
    for (const relationship of relationshipsOfType(model, 'composes')) {
        parentOf.set(relationship.targetId, relationship.sourceId);
        const child = byId.get(relationship.targetId);
        if (child?.kind !== 'UIElement') continue;
        children.set(relationship.sourceId, [...(children.get(relationship.sourceId) ?? []), child.id]);
    }
    const captureOf = new Map<string, MemoElement>();
    for (const relationship of relationshipsOfType(model, 'capturesScreen')) {
        const capture = model.elements[relationship.sourceId] ?? byId.get(relationship.sourceId);
        if (capture && !captureOf.has(relationship.targetId)) captureOf.set(relationship.targetId, capture);
    }
    /** The capture whose frame holds `id`: its nearest captured ancestor below the screen, else the screen's. */
    const frameCaptureOf = (screenId: string, id: string) => {
        const seen = new Set<string>();
        for (let ancestor = parentOf.get(id); ancestor && ancestor !== screenId && !seen.has(ancestor); ancestor = parentOf.get(ancestor)) {
            seen.add(ancestor);
            const capture = captureOf.get(ancestor);
            if (capture) return capture;
        }
        return captureOf.get(screenId);
    };
    const layouts = new Map<string, Map<string, Rect>>();
    const rectsIn = (captureId: string) => {
        let rects = layouts.get(captureId);
        if (!rects) {
            rects = new Map(computeScreenLayout(model, { captureId }).nodes.map(node => [node.element.id, node.rect]));
            layouts.set(captureId, rects);
        }
        return rects;
    };

    return rows.map(({ layout, screen }, index): ScreenChapter => {
        const chapterNumber = firstNumber + index;
        const sections: ScreenSection[] = [];
        const seen = new Set<string>([screen.id]);
        const walk = (parentId: string, prefix: string, depth: number): string[] => {
            const ids = (children.get(parentId) ?? []).filter(id => !seen.has(id));
            ids.forEach((id, position) => {
                seen.add(id);
                const element = byId.get(id)!;
                const frameCapture = frameCaptureOf(screen.id, id);
                const rect = frameCapture && readBounds(element) ? rectsIn(frameCapture.id).get(id) : undefined;
                const own = captureOf.get(id);
                const section: ScreenSection = {
                    element,
                    number: `${prefix}.${position + 1}`,
                    depth,
                    parentId,
                    rect,
                    captureId: rect ? frameCapture!.id : undefined,
                    figure: own ? figureFor(own, WHOLE) : rect ? figureFor(frameCapture, rect) : undefined,
                    visibilityNote: visibilityNote(element),
                    childIds: [],
                };
                sections.push(section);
                section.childIds = walk(id, section.number, depth + 1);
            });
            return ids;
        };
        const childIds = walk(screen.id, String(chapterNumber), 1);
        return {
            screen,
            layoutId: layout.id,
            number: chapterNumber,
            figure: figureFor(captureOf.get(screen.id), WHOLE),
            sections,
            childIds,
        };
    });
}

/** A numbered box drawn on a figure: a region below the page's own, placed in the figure's frame. */
export interface FigureCallout {
    id: string;
    label: string;
    rect: Rect;
    color?: string;
}

/**
 * The callouts a page draws: the regions directly below it that lie in the capture its figure shows, placed relative
 * to the figure's frame. A child measured in another capture (it sits inside a focused capture) has no place on this
 * picture and is left out rather than drawn in the wrong spot.
 */
export function figureCallouts(figure: ScreenFigure | undefined, childIds: string[], sections: ScreenSection[]): FigureCallout[] {
    if (!figure) return [];
    const byId = new Map(sections.map(section => [section.element.id, section]));
    const { frame } = figure;
    return childIds.flatMap(id => {
        const section = byId.get(id);
        if (!section?.rect || section.captureId !== figure.captureId) return [];
        return [{
            id,
            label: section.number.split('.').pop()!,
            color: section.element.attributes?.['boundaryColor'] || undefined,
            rect: {
                x: (section.rect.x - frame.x) / frame.width,
                y: (section.rect.y - frame.y) / frame.height,
                width: section.rect.width / frame.width,
                height: section.rect.height / frame.height,
            },
        }];
    });
}

/** Every page of the book in reading order: each screen, then its regions. */
export function screenPages(chapters: ScreenChapter[]): { chapter: ScreenChapter; section?: ScreenSection }[] {
    return chapters.flatMap(chapter => [{ chapter }, ...chapter.sections.map(section => ({ chapter, section }))]);
}
