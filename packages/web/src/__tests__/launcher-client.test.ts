import { afterEach, describe, expect, it, vi } from 'vitest';
import { launcherIsAvailable, launcherUrl, openLauncher } from '../lib/launcher-client';

const control = { url: 'http://127.0.0.1:9', token: 'ctl' };
const respond = (body: unknown, status = 200) => vi.fn().mockResolvedValue({ ok: status === 200, status, json: async () => body });

afterEach(() => { vi.unstubAllGlobals(); });

describe('launcher client', () => {
    it('offers no launcher without the supervisor endpoint', () => {
        vi.stubGlobal('window', {});
        expect(launcherIsAvailable()).toBe(false);
    });

    it('asks the supervisor for the launcher address', async () => {
        const fetchMock = respond({ url: 'http://127.0.0.1:4555' });
        vi.stubGlobal('window', { __MEMO_JUPYTER__: control });
        vi.stubGlobal('fetch', fetchMock);
        expect(launcherIsAvailable()).toBe(true);
        expect(await launcherUrl()).toBe('http://127.0.0.1:4555');
        expect(fetchMock).toHaveBeenCalledWith('http://127.0.0.1:9/launcher/open', { method: 'POST', headers: { 'x-memo-token': 'ctl' } });
    });

    it('surfaces the supervisor error', async () => {
        vi.stubGlobal('window', { __MEMO_JUPYTER__: control });
        vi.stubGlobal('fetch', respond({ error: 'port in use' }, 500));
        await expect(launcherUrl()).rejects.toThrow('port in use');
    });

    it('opens the tab before the request and points it at the launcher', async () => {
        const tab = { location: { href: '' }, close: vi.fn() };
        const open = vi.fn().mockReturnValue(tab);
        vi.stubGlobal('window', { __MEMO_JUPYTER__: control, open });
        vi.stubGlobal('fetch', respond({ url: 'http://127.0.0.1:4555' }));
        await openLauncher();
        expect(open).toHaveBeenCalledWith('', '_blank');
        expect(tab.location.href).toBe('http://127.0.0.1:4555');
    });
});
