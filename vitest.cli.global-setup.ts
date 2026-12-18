import type { TestProject } from 'vitest/node';
import { suiteCannotRun } from '@memoarchitect/tools/testing';

// The CLI suite runs only where everything it tests is present: a missing compiler or
// ontology example fails the run here, rather than skipping the tests that need it.
export default function setup(project: TestProject): void {
    const problem = suiteCannotRun(project.config.env.MEMO_TOOLCHAIN_COMPILER);
    if (problem) throw new Error(`The MEMO Architect CLI suite cannot run here:\n${problem}`);
}
