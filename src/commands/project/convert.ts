// ─── memo-architect convert ────────────────────────────────────────────────────────────
//
// Restructure a project into the native catalog layout (design section 6.2).
//
// Dry-run is the DEFAULT, not a flag. Converting is the opt-in. This command
// rewrites a user's authored model in bulk, so the shape of the CLI is part of
// its safety: running it wrong prints a plan, and only `--write` touches a
// file. The planner in `project-conversion.ts` has no write path at all, so
// there is no branch on which dry-run can leak.
//
// Design reference: section 18.4, half A deliverable 1.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import chalk from 'chalk';
import { applyConversion, conversionPlanReport, planProjectConversion, renderPlan } from '../../engine/index.js';

export interface ConvertOptions {
    /** Apply the plan. Without it the command only reports. */
    write?: boolean;
    /** Include per-file content hunks in the report. */
    diff?: boolean;
    /** Machine-readable plan, for CI and for the corpus conversion script. */
    json?: boolean;
    /** Also rename in-place packages whose names do not mirror their location. */
    normalizeNames?: boolean;
}

export async function convertCommand(dir: string, options: ConvertOptions = {}): Promise<void> {
    const root = resolve(dir);
    if (!existsSync(root)) {
        console.error(chalk.red(`No such directory: ${root}`));
        process.exitCode = 1;
        return;
    }

    const plan = planProjectConversion(root, { normalizeNames: options.normalizeNames });

    if (options.json) {
        console.log(JSON.stringify(conversionPlanReport(plan), null, 2));
        if (plan.collisions.length > 0) process.exitCode = 1;
        return;
    }

    console.log(renderPlan(plan, { diff: options.diff }));

    if (plan.collisions.length > 0) {
        console.error(chalk.red(
            `Refused: ${plan.collisions.length} collision(s). Nothing was written. ` +
            'Resolve the clashes above and run again.',
        ));
        process.exitCode = 1;
        return;
    }

    if (plan.alreadyConverted) return;

    if (!options.write) {
        console.log(chalk.dim('Dry run — nothing was written. Re-run with --write to apply.'));
        return;
    }

    const result = applyConversion(plan);
    console.log(chalk.green(
        `Converted: ${result.moved.length} moved, ${result.written.length} rewritten in place, ` +
        `${result.created.length} created, ${result.removed.length} removed.`,
    ));
    console.log(chalk.dim('Run `memo compile` and `memo validate` to confirm the result is valid SysML for the selected compiler and passes MEMO\'s rules.'));
}
