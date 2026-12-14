import { RECOMMENDED_COMPILER } from '@memoarchitect/tools';
import { suiteCannotRun } from '@memoarchitect/tools/testing';

// The CLI suite runs only where everything it tests is present: a missing compiler or
// ontology example fails the run here, rather than skipping the tests that need it.
export default function setup(): void {
    const problem = suiteCannotRun(process.env.MEMO_TEST_COMPILER ?? RECOMMENDED_COMPILER);
    if (problem) throw new Error(`The MEMO Architect CLI suite cannot run here:\n${problem}`);
}
