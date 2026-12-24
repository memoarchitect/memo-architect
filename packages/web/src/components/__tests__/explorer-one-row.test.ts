import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every list that looks like an explorer (a fold chevron, a folder, a selectable row) is drawn by the
// explorer's own pieces: ExplorerTreeRow for a row, ExplorerFolderRow for a folder, ExplorerActionRow for
// "+ New …", ExplorerCaption for a group caption, inside ExplorerShell. A page customises them through
// their props (icon, badge, tools, trailing, tag, labelStyle); it never draws its own row
// (docs/design/ui-guidelines.md, "One explorer row"). This scan fails when a file outside those pieces
// draws one; a file that has a real reason to is listed below with the reason.

const SRC = join(__dirname, '..', '..');

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
}

const files = sources(SRC).map(path => ({ file: relative(SRC, path), text: readFileSync(path, 'utf8') }));
/** The files that match and are not allowed, then any allowed file that no longer matches (a stale entry). */
const offenders = (pattern: RegExp, allowed: Record<string, string>) => {
    const matching = files.filter(({ text }) => pattern.test(text)).map(({ file }) => file);
    return [
        ...matching.filter(file => !(file in allowed)),
        ...Object.keys(allowed).filter(file => !matching.includes(file)).map(file => `stale: ${file}`),
    ];
};

describe('one explorer row', () => {
    it('only ExplorerTreeRow is a tree item', () => {
        expect(offenders(/role=["']treeitem["']/, {
            'components/ExplorerTreeRow.tsx': 'the row itself',
            'components/ui/DecompositionTree.tsx': 'the org-chart decomposition tree, not a sidebar explorer list',
        })).toEqual([]);
    });

    it('the fold chevron is drawn by the explorer pieces and the few controls that are not lists', () => {
        expect(offenders(/<ChevronIcon\b/, {
            'components/ExplorerTreeRow.tsx': 'the row itself',
            'components/ui/DecompositionTree.tsx': 'the org-chart decomposition tree, whose cards fold at each level',
            'components/ui/DisclosureButton.tsx': 'section headings and table cells that reveal content',
            'components/ui/Shelf.tsx': 'a shelf of panels that folds, not a list of items',
            'components/ui/FilterSection.tsx': 'a filter heading, not a list of items',
            'components/Breadcrumb.tsx': 'the separator between crumbs',
            'components/FlowPayloadLabel.tsx': 'a connector label that unfolds in place on the canvas',
            'views/ReleaseSoup.tsx': 'a count in a table cell that unfolds to its names',
        })).toEqual([]);
    });

    it('the folder icon is drawn by ExplorerFolderRow', () => {
        expect(offenders(/<FolderIcon\b/, {
            'components/ExplorerFolderRow.tsx': 'the folder row itself',
            'components/ExplorerPanel.tsx': 'the "packages as folders" toolbar button shows the icon it switches',
            'components/ui-core/TreeExplorer.tsx': 'the shared "packages as folders" toolbar button',
            'views/RequirementsPage.tsx': 'the same toolbar button',
        })).toEqual([]);
    });

    it('a glyph that folds (▸/▾, ▶/▼) is not a hand-made explorer row', () => {
        expect(offenders(/\?\s*['"](?:▾|▼)['"]\s*:\s*['"](?:▸|▶)['"]|\?\s*['"](?:▸|▶)['"]\s*:\s*['"](?:▾|▼)['"]/, {
            'components/SelectionStyleSection.tsx': 'a properties section that folds',
            'components/UnifiedPropertiesPanel.tsx': 'a properties section that folds',
            'components/element-profile/ProfileValue.tsx': 'a long value in the element profile that folds',
            'components/RulesEditor.tsx': 'a settings table grouped by layer',
            'components/TypeFilterSelect.tsx': 'a tree of kinds inside a dropdown filter',
            'views/OperationalWorkbench.tsx': 'the included-cases toggle on a pathway card',
            'views/DiagramPalette.tsx': 'the diagram palette\'s shape sections',
        })).toEqual([]);
    });
});
