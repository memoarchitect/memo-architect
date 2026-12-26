// ─── memo-architect lock ────────────────────────────────────────────────────────────────
//
// Regenerates memo.lock.yaml from the packages the project's imports resolve to.
// ─────────────────────────────────────────────────────────────────────────────

import { dirname } from 'node:path';
import chalk from 'chalk';
import { findConfigFile } from '../../engine/index.js';
import { createLockFile, lockableDependencies } from '../../engine/index.js';
import { loadProjectOntology } from '../../engine/index.js';
import { loadProjectSettings } from '../../engine/index.js';

export async function lockCommand(): Promise<void> {
    const cwd = process.cwd();

    const configPath = findConfigFile(cwd);
    if (!configPath) {
        console.error(chalk.red('❌ No memo config found. Run `memo-architect init` first.'));
        process.exit(1);
    }

    try {
        const projectRoot = dirname(configPath);
        const config = loadProjectSettings(projectRoot);
        const { resolution } = await loadProjectOntology({ projectRoot, config });
        if (!resolution) throw new Error('the project did not resolve');
        const compilerId = process.env.MEMO_TOOLCHAIN_COMPILER ?? config.toolchain?.compiler ?? 'sysml-toolkit';
        const { lockPath, lock } = createLockFile(dirname(configPath), resolution.selectedRoots.map(root => ({
            ...root, origin: 'ontology', importDepth: 1,
        })), lockableDependencies(resolution.dependencies), { id: compilerId, version: '' });
        console.log(chalk.green(`✅ Lock file written: ${lockPath}`));
        console.log(chalk.gray(`   Ontology: ${lock.ontology} v${lock.version}`));
        if (lock.compiler) {
            console.log(chalk.gray(`   Compiler: ${lock.compiler.id}${lock.compiler.version ? ` v${lock.compiler.version}` : ''}`));
        }
        console.log(chalk.gray(`   Packages: ${lock.packages.length}`));
        for (const pkg of lock.packages) {
            console.log(chalk.gray(`     - ${pkg.name} v${pkg.version} (${pkg.type})`));
        }
        for (const dep of lock.dependencies ?? []) {
            console.log(chalk.gray(`   Dependency: ${dep.name} v${dep.version} (accepts ${dep.range})`));
        }
    } catch (e) {
        console.error(chalk.red(`❌ Failed to create lock file: ${e instanceof Error ? e.message : e}`));
        process.exit(1);
    }
}
