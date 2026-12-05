import { describe, it, expect } from 'vitest';
import type { DashboardDTO, MemoModelDTO } from '@memoarchitect/tools/browser';
import {
    BUILTIN_HOME_MARKDOWN, HOME_DASHBOARD_ID, HOME_SECTIONS, homeMarkdown, builtinDashboards, dashboardChoices, dashboardIdFromTitle, viewpointDashboardId, resolveDashboard, uniqueDashboardId,
} from '../dashboards';

const dto = (over: Partial<DashboardDTO>): DashboardDTO => ({
    id: 'x', scope: 'shared', title: 'X', content: '# X', path: 'dashboards/x.md', updatedAt: 0, ...over,
});

describe('resolveDashboard', () => {
    it('falls back to the built-in page for home only', () => {
        expect(resolveDashboard([], HOME_DASHBOARD_ID)).toMatchObject({ scope: 'builtin', content: BUILTIN_HOME_MARKDOWN });
        expect(resolveDashboard([], 'other')).toBeNull();
    });

    it('lets the user copy shadow shared, and records what it hides', () => {
        const shared = dto({ id: 'home', scope: 'shared', content: 'team' });
        const user = dto({ id: 'home', scope: 'user', content: 'mine', path: 'dashboards/user/home.md' });
        const resolved = resolveDashboard([shared, user], 'home');
        expect(resolved).toMatchObject({ scope: 'user', content: 'mine' });
        expect(resolved?.shadows).toBe(shared);
        expect(resolveDashboard([shared], 'home')).toMatchObject({ scope: 'shared', content: 'team' });
    });

    it('never falls through a pinned scope', () => {
        const user = dto({ id: 'arch', scope: 'user' });
        expect(resolveDashboard([user], 'arch', 'shared')).toBeNull();
        expect(resolveDashboard([], HOME_DASHBOARD_ID, 'shared')).toBeNull();
        expect(resolveDashboard([user], 'arch', 'user')?.scope).toBe('user');
    });
});

describe('dashboard ids', () => {
    it('slugs a title to a file-safe id', () => {
        expect(dashboardIdFromTitle('Pump Architecture — Overview')).toBe('pump-architecture-overview');
        expect(dashboardIdFromTitle('Café ✓')).toBe('cafe');
        expect(dashboardIdFromTitle('!!!')).toBe('dashboard');
    });

    it('suffixes only within the target scope', () => {
        const list = [dto({ id: 'arch', scope: 'shared' }), dto({ id: 'arch-2', scope: 'shared' })];
        expect(uniqueDashboardId(list, 'arch', 'shared')).toBe('arch-3');
        expect(uniqueDashboardId(list, 'arch', 'user')).toBe('arch');
    });
});

describe('dashboardChoices', () => {
    it('offers a page per viewpoint once, written or not, then every other file in its scope, never Home', () => {
        const model = { viewpoints: [{ id: 'vp1', label: 'Safety' }, { id: '__hidden', label: 'Hidden' }] } as unknown as MemoModelDTO;
        const written = dto({ id: viewpointDashboardId('vp1') });
        const mine = dto({ id: 'notes', scope: 'user', title: 'Notes' });
        const team = dto({ id: 'notes', scope: 'shared', title: 'Notes' });
        const { viewpoints, others } = dashboardChoices([dto({ id: HOME_DASHBOARD_ID }), written, mine, team], model);
        expect(viewpoints.map(page => page.title)).toEqual(['Safety']);
        expect(others).toEqual([mine, team]);
    });
});

describe('the home page', () => {
    it('lists the custom dashboards itself, with no dropdown or extra link to them', () => {
        expect(BUILTIN_HOME_MARKDOWN).toContain('{{widget:dashboards}}');
        expect(BUILTIN_HOME_MARKDOWN).not.toContain('(/dashboards)');
    });
});

describe('the built-in Home as a person arranged it', () => {
    const headings = (markdown: string) => [...markdown.matchAll(/^## (.+)$/gm)].map(match => match[1]);

    it('ships every section in order, each a heading over its widget', () => {
        expect(headings(BUILTIN_HOME_MARKDOWN)).toEqual(HOME_SECTIONS.map(section => section.title));
        expect(BUILTIN_HOME_MARKDOWN).toContain('{{widget:feature-dashboards}}');
        expect(BUILTIN_HOME_MARKDOWN).toContain('{{widget:jump-back-in}}');
    });

    it('leaves out the hidden sections and puts the placed ones first', () => {
        const markdown = homeMarkdown({ hidden: ['home/project-notes'], order: ['home/viewpoints', 'home/model-health', 'home/gone'] });
        expect(headings(markdown)).toEqual(['Viewpoints', 'Model health', 'Jump back in', 'Feature dashboards', 'Custom dashboards']);
        expect(headings(BUILTIN_HOME_MARKDOWN)[0]).toBe('Project notes');
        expect(BUILTIN_HOME_MARKDOWN.indexOf('{{widget:stats}}')).toBeLessThan(BUILTIN_HOME_MARKDOWN.indexOf('## Project notes'));
    });

    it('is the page the Home resolves to', () => {
        const builtins = builtinDashboards(null, { hidden: ['home/model-health'] });
        expect(resolveDashboard([], HOME_DASHBOARD_ID, undefined, builtins)?.content).not.toContain('## Model health');
    });
});
