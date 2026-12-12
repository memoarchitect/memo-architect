import { describe, it, expect } from 'vitest';
import { chooseOpenMode, modeFromAnswer, OpenModeError, parseOpenMode } from '../commands/open.js';

// ─── `memo-architect open` ──────────────────────────────────────────────────
//
// It asks only when there is someone to ask. A launch configuration or a
// script has no terminal: without --mode it must fail at once, not hang on a
// prompt nobody sees.

const never = { interactive: false, ask: async () => { throw new Error('asked without a terminal'); } };

describe('open mode', () => {
    it('takes --mode without asking, in any case', async () => {
        expect(await chooseOpenMode('viewer', never)).toBe('viewer');
        expect(await chooseOpenMode('Read-Only', never)).toBe('read-only');
        expect(await chooseOpenMode('dev', never)).toBe('dev');
    });

    it('refuses a mode it does not know', () => {
        expect(() => parseOpenMode('edit')).toThrow(OpenModeError);
    });

    it('fails without a terminal and without --mode, naming the flag', async () => {
        await expect(chooseOpenMode(undefined, never)).rejects.toThrow(/--mode dev\|read-only\|viewer/);
    });

    it('reads a number, a name, or Enter for the first choice', () => {
        expect(modeFromAnswer('')).toBe('dev');
        expect(modeFromAnswer('2')).toBe('read-only');
        expect(modeFromAnswer(' viewer ')).toBe('viewer');
        expect(modeFromAnswer('4')).toBeUndefined();
        expect(modeFromAnswer('maybe')).toBeUndefined();
    });

    it('asks again after an answer it cannot read', async () => {
        const answers = ['9', '3'];
        const asked: string[] = [];
        const mode = await chooseOpenMode(undefined, {
            interactive: true,
            ask: async question => { asked.push(question); return answers.shift()!; },
        });
        expect(mode).toBe('viewer');
        expect(asked).toHaveLength(2);
        expect(asked[0]).toMatch(/1\. Architect, to edit/);
    });
});
