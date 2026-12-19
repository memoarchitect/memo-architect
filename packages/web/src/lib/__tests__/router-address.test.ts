import { describe, expect, it } from 'vitest';
import { routerAddress } from '../router-address';

const hosted = '/memo-surgical-robotics-example/models/surgical-robotic-system/architect/';

describe('routerAddress', () => {
    it('reads the route after the hash, never the folder the viewer is served from', () => {
        expect(routerAddress({ pathname: hosted, search: '', hash: '#/explore?node=a%3A%3AB' }, true))
            .toEqual({ pathname: '/explore', search: '?node=a%3A%3AB', hash: '' });
    });

    it('is the home route before the hash router has written anything', () => {
        expect(routerAddress({ pathname: hosted, search: '', hash: '' }, true))
            .toEqual({ pathname: '/', search: '', hash: '' });
    });

    it('keeps the window address with path routing', () => {
        expect(routerAddress({ pathname: '/catalog', search: '?workspace=SYS-1', hash: '#top' }, false))
            .toEqual({ pathname: '/catalog', search: '?workspace=SYS-1', hash: '#top' });
    });
});
