import { useEffect } from 'react';
import { create } from 'zustand';

/** The system a page with its own system chooser shows: an id, null for the whole model, undefined on every other page. */
export const useShownSystem = create<{ id: string | null | undefined }>(() => ({ id: undefined }));

/** Rendered by a page with its own system chooser, so the top bar names the system chosen there. */
export function ShownSystem({ id }: { id: string | null }) {
    useEffect(() => { useShownSystem.setState({ id }); }, [id]);
    useEffect(() => () => useShownSystem.setState({ id: undefined }), []);
    return null;
}
