// Tools › Launcher: the launcher dashboard (`memo-architect dashboard`), from
// which Dev, Read-only, the Viewer, JupyterLab and a Git ref are started.
//
// The supervisor's control endpoint (`window.__MEMO_JUPYTER__`) opens it: the
// launcher that started this Architect, else one it starts on a free port. A
// static viewer or export has no endpoint, so it offers no launcher.

import { alertDialog } from '../components/AppDialogs';

/** Whether this page can open the launcher. */
export function launcherIsAvailable(): boolean {
    return typeof window !== 'undefined' && window.__MEMO_JUPYTER__ !== undefined;
}

/** Ask the supervisor for the launcher's address. */
export async function launcherUrl(): Promise<string> {
    const control = window.__MEMO_JUPYTER__;
    if (!control) throw new Error('This Architect has no launcher.');
    const response = await fetch(`${control.url}/launcher/open`, {
        method: 'POST', headers: { 'x-memo-token': control.token },
    });
    const body = await response.json().catch(() => ({})) as { url?: string; error?: string };
    if (!response.ok || !body.url) throw new Error(body.error ?? `The launcher could not be opened (HTTP ${response.status}).`);
    return body.url;
}

/**
 * Open the launcher in a new tab. The tab is opened before the request, while
 * the click still counts as the person's, so a popup blocker lets it through.
 */
export async function openLauncher(): Promise<void> {
    const tab = window.open('', '_blank');
    try {
        const url = await launcherUrl();
        if (tab) tab.location.href = url;
        else window.open(url, '_blank', 'noopener');
    } catch (error) {
        tab?.close();
        await alertDialog(error instanceof Error ? error.message : String(error), 'Launcher');
    }
}
