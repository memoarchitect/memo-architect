import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { App } from './App';
import { usesHashRouting } from './lib/router-address';
import { AppDialogHost } from './components/AppDialogs';
import './index.css';
import './diagram/headless-render';

const Router = usesHashRouting() ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <Router>
            <App />
            <AppDialogHost />
        </Router>
    </StrictMode>
);
