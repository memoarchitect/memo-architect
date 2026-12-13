import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { App } from './App';
import { AppDialogHost } from './components/AppDialogs';
import './index.css';
import './diagram/headless-render';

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
const Router = window.location.protocol === 'file:' || window.__MEMO_DATA__ ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <Router>
            <App />
            <AppDialogHost />
        </Router>
    </StrictMode>
);
