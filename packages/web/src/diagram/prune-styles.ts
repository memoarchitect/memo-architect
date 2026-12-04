// ─── An exported drawing carries only the styles it uses ─────────────────────
//
// html-to-image copies an element's whole computed style onto its clone: in Chromium every one of some 570
// properties, on every element, so a drawing of two boxes was a 2 MB file. Most of those state what the element
// would be anyway, by default or by inheriting it. The browser itself says which: the drawing is laid out once more
// in a blank frame, and a property stays only where removing the element's style would change what it computes to.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The captured drawing with each element's style cut to what it changes. The drawing is laid out in `host`, a
 * document with no style sheets, and walked from the top: an element keeps a property only when its computed value
 * would differ without its own style, given what its already cut parent passes down. Computed values are longhands
 * and settle `currentColor`, inheritance and shorthands, so what is dropped draws the same. A custom property goes
 * too: a computed value never refers to one.
 */
export function pruneStyles(svg: string, host: Document): string {
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
    if (parsed.getElementsByTagName('parsererror').length) return svg;
    const view = host.defaultView;
    if (!view) return svg;
    const root = host.importNode(parsed.documentElement, true);
    host.body.appendChild(root);
    try {
        const visit = (element: Element) => {
            const style = (element as HTMLElement | SVGElement).style;
            if (style && element.getAttribute('style')) {
                const full = view.getComputedStyle(element);
                const wanted: [string, string][] = [];
                for (let i = 0; i < full.length; i++) wanted.push([full[i], full.getPropertyValue(full[i])]);
                element.removeAttribute('style');
                // One property can decide another's computed value (a border's width is 0 while its style is none),
                // so what is set is compared again until nothing differs.
                for (let pass = 0; pass < 4; pass++) {
                    const now = view.getComputedStyle(element);
                    const differing = wanted.filter(([name, value]) => !name.startsWith('--') && now.getPropertyValue(name) !== value);
                    if (differing.length === 0) break;
                    for (const [name, value] of differing) style.setProperty(name, value);
                }
            }
            for (const child of Array.from(element.children)) visit(child);
        };
        visit(root);
        return new XMLSerializer().serializeToString(root);
    } finally {
        root.remove();
    }
}

/** `pruneStyles` in a blank frame of the drawing's size, which is removed afterwards. */
export function pruneStylesInBlankFrame(svg: string, width: number, height: number): string {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = `position:absolute;left:-100000px;top:0;width:${Math.ceil(width)}px;height:${Math.ceil(height)}px;border:0`;
    document.body.appendChild(frame);
    try {
        return frame.contentDocument ? pruneStyles(svg, frame.contentDocument) : svg;
    } finally {
        frame.remove();
    }
}
