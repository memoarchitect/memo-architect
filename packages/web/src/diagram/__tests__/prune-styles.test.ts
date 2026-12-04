// @vitest-environment jsdom
//
// An exported drawing carries only the styles it uses: a declaration goes when the element computes the same without
// it, given what its parent passes down; a custom property always goes.

import { describe, expect, it } from 'vitest';
import { pruneStyles } from '../prune-styles';

const XHTML = 'http://www.w3.org/1999/xhtml';
// What html-to-image writes: every property, on every element, whatever its value.
const captured = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><foreignObject x="0" y="0" width="100%" height="100%">`
    + `<div xmlns="${XHTML}" style="display: block; position: absolute; visibility: hidden; --color-text: #1a1a1a; font-family: &quot;Inter; Sans&quot;;">`
    + `<span style="display: inline; position: static; visibility: hidden;">Pump</span>`
    + `<span style="display: block; visibility: visible;">x</span>`
    + `</div></foreignObject></svg>`;

const stylesOf = (svg: string) => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('[style]')]
    .map(element => `${element.localName}: ${element.getAttribute('style')}`);

describe('the styles an exported drawing carries', () => {
    it('keeps only what the element would not compute without it', () => {
        const pruned = pruneStyles(captured, document);
        expect(stylesOf(pruned)).toEqual([
            // A div is a block anyway; the custom property is never read. The quoted family keeps its semicolon.
            'div: position: absolute; visibility: hidden; font-family: "Inter; Sans";',
            // Inline and static are a span's own; hidden is what the div passes down.
            // Visible is not what the div passes down, and block is not a span's: both stay.
            'span: display: block; visibility: visible;',
        ]);
        expect(pruned).toContain('>Pump</span>');
        expect(pruned.length).toBeLessThan(captured.length);
    });

    it('leaves the host document as it found it', () => {
        const before = document.body.innerHTML;
        pruneStyles(captured, document);
        expect(document.body.innerHTML).toBe(before);
    });

    it('returns a file it cannot read unchanged', () => {
        expect(pruneStyles('<svg', document)).toBe('<svg');
    });
});
