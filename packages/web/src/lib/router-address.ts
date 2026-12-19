// Path routing needs a server that can answer every path with the same
// document. A viewer opened off disk has no server: `file://` resolves a path
// against the filesystem, so the first navigation to `/catalog/...` leaves the
// app for a directory listing. The hash keeps every route inside the one
// document, which is what makes the standalone build usable at all.
//
// A built viewer (`memo-architect build`, which embeds the model as
// `window.__MEMO_DATA__`) uses the hash too when it is served: a static host
// such as GitHub Pages answers a path it has no file for with its own 404, and
// the viewer may sit in any folder of the site. The hash makes a link to any
// page of it work wherever it is put. The live server keeps clean paths.
export function usesHashRouting(): boolean {
    return window.location.protocol === 'file:' || Boolean(window.__MEMO_DATA__);
}

export interface RouterAddress {
    pathname: string;
    search: string;
    hash: string;
}

/**
 * The route as the browser has it now, which can be ahead of React Router's
 * `location` for a render after a push. With hash routing the route is the
 * part after `#`: the window's own path is only the folder the viewer is
 * served from, and handing it to the router nests it inside the hash.
 */
export function routerAddress(
    address: Pick<Location, 'pathname' | 'search' | 'hash'> = window.location,
    hashRouting: boolean = usesHashRouting(),
): RouterAddress {
    if (!hashRouting) return { pathname: address.pathname, search: address.search, hash: address.hash };
    const route = address.hash.startsWith('#/') ? address.hash.slice(1) : '/';
    const url = new URL(route, 'http://route.invalid');
    return { pathname: url.pathname, search: url.search, hash: url.hash };
}
