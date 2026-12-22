// A page of Architect in the Home's style: a white page, the content centred, a large title with one plain sentence
// about the page under it, an optional light picture on the right, a row of tools, then the page. Every page that is
// not the Home, a canvas or a book uses it, so titles, widths and backgrounds agree. See docs/design/ui-guidelines.md.
//
// A view only: what the tools do is the caller's.

import type { ReactNode } from 'react';
import type { Tone } from './Cards';
import '../../views/explore-landing.css';
import './page-frame.css';

export function PageFrame({ title, about, art, tone = 0, tools, wide, children }: {
    title: ReactNode;
    /** One or two sentences: what the page is for, in the reader's words. */
    about?: ReactNode;
    /** A light picture beside the title; left out on narrow screens. */
    art?: ReactNode;
    tone?: Tone;
    /** Search, filters and the page's own actions, in one row under the title. */
    tools?: ReactNode;
    /** Use the whole width, for a table or a matrix. */
    wide?: boolean;
    children: ReactNode;
}) {
    return (
        <div className="el-page pf-page">
            <div className={`pf-content${wide ? ' pf-content--wide' : ''}`}>
                <header className={`pf-hero${art ? '' : ' pf-hero--plain'}`}>
                    <div><h1>{title}</h1>{about && <p>{about}</p>}</div>
                    {art && <span className={`pf-hero-art ui-tone-${tone}`} aria-hidden="true">{art}</span>}
                </header>
                {tools && <div className="pf-tools">{tools}</div>}
                {children}
            </div>
        </div>
    );
}

/** A section of a framed page: a title, a short note beside it, and its content. */
export function PageSection({ title, note, action, children }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode }) {
    return (
        <section className="pf-section">
            <div className="pf-section-head"><h2>{title}</h2>{note && <span className="pf-note">{note}</span>}{action && <span className="pf-section-action">{action}</span>}</div>
            {children}
        </section>
    );
}

/** What an empty page or section says: why it is empty, and the one thing to do about it. */
export function PageEmpty({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
    return (
        <div className="pf-empty">
            <strong>{title}</strong>
            {text && <p>{text}</p>}
            {action}
        </div>
    );
}
