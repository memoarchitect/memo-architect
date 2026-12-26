import { describe, expect, it } from 'vitest';
import { withDevHeapLimit } from '../dev.js';

describe('withDevHeapLimit', () => {
    it('sets --max-old-space-size=4096 when NODE_OPTIONS is absent', () => {
        const env = withDevHeapLimit({});
        expect(env.NODE_OPTIONS).toBe('--max-old-space-size=4096');
    });

    it('appends --max-old-space-size=4096 to existing NODE_OPTIONS without a heap limit', () => {
        const env = withDevHeapLimit({ NODE_OPTIONS: '--enable-source-maps' });
        expect(env.NODE_OPTIONS).toBe('--enable-source-maps --max-old-space-size=4096');
    });

    it('preserves an explicit --max-old-space-size set by the user', () => {
        const original = { NODE_OPTIONS: '--max-old-space-size=8192' };
        expect(withDevHeapLimit(original)).toBe(original);
    });
});
