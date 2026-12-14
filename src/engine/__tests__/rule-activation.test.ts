// The dev server's rules are the ones `memo validate` and `memo validate --rules`
// report. It reported the unscoped set to the workbench until it was made to ask
// `resolveProjectRules`, as the commands do; a rule count that changes with the
// question asked is not an audit.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('the dev server', () => {
    it('asks for the project rules the way memo validate does', () => {
        // It asks through `assessBuild`, which a past commit's build uses too.
        const assessment = readFileSync(new URL('../operations/model-assessment.ts', import.meta.url), 'utf-8');
        expect(assessment).toContain('resolveProjectRules(');
        expect(assessment).not.toContain('activeRuleCandidates(');
        const dev = readFileSync(new URL('../commands/dev.ts', import.meta.url), 'utf-8');
        expect(dev).toContain('assessBuild(');
        expect(dev).not.toContain('validateModel(');
    });
});
