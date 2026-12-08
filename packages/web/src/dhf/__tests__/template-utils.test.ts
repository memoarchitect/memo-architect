import { describe, expect, it } from 'vitest';
import { insertMarkdownBlock } from '../template-utils';

describe('insertMarkdownBlock', () => {
    it('puts the block at the cursor, set off by blank lines', () => {
        const value = '# A\n\n# B\n';
        const at = value.indexOf('# B');
        const { value: next, caret } = insertMarkdownBlock(value, 'X', { selectionStart: at, selectionEnd: at });
        expect(next).toBe('# A\n\n\n\nX\n\n# B\n');
        expect(next.slice(0, caret)).toBe('# A\n\n\n\nX\n\n');
    });

    it('replaces a selection', () => {
        const { value } = insertMarkdownBlock('one TWO three', 'X', { selectionStart: 4, selectionEnd: 7 });
        expect(value).toBe('one \n\nX\n\n three');
    });

    it('appends after the last line when there is no text area', () => {
        expect(insertMarkdownBlock('# A\n\n', 'X', null).value).toBe('# A\n\nX\n\n');
        expect(insertMarkdownBlock('', 'X', null).value).toBe('X\n');
    });
});
