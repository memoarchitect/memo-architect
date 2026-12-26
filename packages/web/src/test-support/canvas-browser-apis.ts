// What a React Flow canvas asks of the browser and jsdom does not have. Call before rendering one in a test. Nothing
// is measured, so React Flow draws the nodes it is given and no edges: test edges on the data, not on the page.
import { vi } from 'vitest';

export function stubCanvasBrowserApis(): void {
    vi.stubGlobal('ResizeObserver', class { observe() { /* nothing is laid out */ } unobserve() { /* same */ } disconnect() { /* same */ } });
    vi.stubGlobal('DOMMatrixReadOnly', class { m22 = 1; });
}
