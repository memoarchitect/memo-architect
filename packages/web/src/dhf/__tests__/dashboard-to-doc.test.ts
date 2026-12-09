import { describe, it, expect } from 'vitest';
import { dashboardToDhfDoc, nextDashboardDocumentId, stripDashboardFrontmatter } from '../dashboard-to-doc';

describe('dashboardToDhfDoc', () => {
    it('strips leading YAML frontmatter and preserves an existing H1 heading', () => {
        const md = '---\ntitle: Architecture Summary\n---\n# Architecture Summary\n\n## Overview\n\nHello.\n';
        expect(stripDashboardFrontmatter(md)).toBe('# Architecture Summary\n\n## Overview\n\nHello.\n');
        const doc = dashboardToDhfDoc({ id: 'DOC-DASH-001', title: 'Architecture Summary', content: md, createdAt: 100 });
        expect(doc.id).toBe('DOC-DASH-001');
        expect(doc.group).toBe('Dashboards');
        expect(doc.content.startsWith('# Architecture Summary')).toBe(true);
        expect(doc.content).not.toContain('---');
    });

    it('prepends an H1 title when the dashboard markdown has none', () => {
        const doc = dashboardToDhfDoc({ id: 'DOC-DASH-002', title: 'Home', content: '## Status\n\nAll green.', createdAt: 100 });
        expect(doc.content).toBe('# Home\n\n## Status\n\nAll green.');
    });

    it('allocates sequential document ids without colliding with existing docs', () => {
        expect(nextDashboardDocumentId([], 'DOC')).toBe('DOC-DASH-001');
        expect(nextDashboardDocumentId([{ id: 'DOC-DASH-001' }, { id: 'DOC-DASH-002' }], 'DOC')).toBe('DOC-DASH-003');
        expect(nextDashboardDocumentId([{ id: 'DHF-DASH-001' }], 'DHF-')).toBe('DHF-DASH-002');
    });
});
