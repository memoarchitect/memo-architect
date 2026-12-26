// @vitest-environment jsdom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { ScopeUrlSync } from '../App';
import { useModelStore } from '../store/model-store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const before = useModelStore.getState();
let root: Root;
afterEach(() => { act(() => root.unmount()); useModelStore.setState(before, true); window.history.replaceState(null, '', '/'); });

describe('the slice an opened link names', () => {
    it('is kept when the address is rewritten before the preferences arrive', () => {
        let rewrite = () => {};
        const Rewrite = () => { const navigate = useNavigate(); useEffect(() => { rewrite = () => navigate('/method/layerFunctional', { replace: true }); }, [navigate]); return null; };
        window.history.replaceState(null, '', '/method/layerFunctional?workspace=SYS-1');
        const model = { elements: { 'p::Pump': { id: 'p::Pump', shortId: 'SYS-1', name: 'Pump', kind: 'System', attributes: {} } }, relationships: [], diagrams: [] } as never;
        useModelStore.setState({ model, preferencesLoaded: false, workspace: null });
        root = createRoot(document.createElement('div'));
        act(() => root.render(<BrowserRouter><ScopeUrlSync /><Rewrite /></BrowserRouter>));
        act(() => rewrite());
        expect(window.location.search).toBe('');
        act(() => useModelStore.setState({ preferencesLoaded: true }));
        expect(useModelStore.getState().workspace).toBe('p::Pump');
        expect(window.location.search).toBe('?workspace=SYS-1');
    });
});
