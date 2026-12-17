// @vitest-environment jsdom
import { act } from 'react-dom/test-utils';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { MarkdownDescription } from '../MarkdownDescription';
import { overviewContent } from '../../lib/overview-content';

it('keeps the summary separate and inserts diagram links into native documentation', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const diagrams = [{ id: 'V-1', name: 'Signal path', href: '/viewpoints/ibd/V-1' }];
    let saved = '';
    const value = '## Limits\n\nOne **sample** per cycle.\n\n';
    const render = (text: string, writable = true) => act(() => root.render(
        <MarkdownDescription value={text} diagrams={diagrams} writable={writable} onSave={next => { saved = next; }} />));
    const click = (label: string) => act(() => [...host.querySelectorAll('button')].find(el => el.textContent === label)!.click());
    try {
        const article = overviewContent({ attributes: { shortDescription: 'Purpose' }, doc: value } as never, '');
        expect(article.summary).toBe('Purpose');
        render(value);
        expect(host.querySelector('h2')?.textContent).toBe('Limits');
        expect(host.querySelector('strong')?.textContent).toBe('sample');
        click('Edit overview');
        const field = host.querySelector('textarea')!;
        field.setSelectionRange(value.length, value.length);
        click('Link diagram');
        click('Signal path · V-1');
        click('Save');
        expect(saved).toBe(value + '[Signal path](/viewpoints/ibd/V-1)');
        render(saved + '\n\nContent <em>literal</em>', false);
        expect(host.querySelector('a')?.getAttribute('href')).toBe(diagrams[0].href);
        expect(host.querySelector('em')).toBeNull();
        expect(host.querySelector('button')).toBeNull();
    } finally {
        act(() => root.unmount());
        host.remove();
    }
});
