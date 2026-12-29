// ─── memo install ────────────────────────────────────────────────────────────
//
// Adds a package to the project's dependencies, in the project's own package
// manager (engine/install-package.ts):
//   memo install <npm-package>       npm, the usual case
//   memo install <publisher/name>    Sysand, in a project that uses it (or pkg:sysand/…)
//   memo install <git-url>           npm, from the repository
//   memo install <local-path>        npm, linked to the folder
//
// A model the project builds on is also listed in memo.package.yaml under
// `dependencies`: its elements join the project's. MEMO's own packages hold
// definitions, so they are not.
// ─────────────────────────────────────────────────────────────────────────────

import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import chalk from 'chalk';
import {
    contentPackageName,
    findConfigFile,
    findMemoManifests,
    installContentPackage,
    installPackage,
    type InstalledPackage,
} from '../../engine/index.js';
import { detectInstallMode, readLockFile, type InstallMode } from '../../engine/index.js';


/** Add a dependency to memo.package.yaml */
function addDependency(configPath: string, packageName: string, version: string): void {
    const raw = readFileSync(configPath, 'utf-8');
    const parsed = parseYaml(raw);

    if (!parsed.dependencies) {
        parsed.dependencies = {};
    }
    parsed.dependencies[packageName] = version;

    // Re-serialize preserving comments by doing a targeted append if possible
    // For simplicity, use yaml stringify
    writeFileSync(configPath, stringifyYaml(parsed, { lineWidth: 0 }));
}

export interface InstallOptions {
    mode?: InstallMode;
}

export async function installCommand(
    source: string | undefined,
    options: InstallOptions
): Promise<void> {
    const projectDir = process.cwd();

    // Find project config
    const configPath = findConfigFile(projectDir);
    if (!configPath) {
        console.error(chalk.red('❌ No memo.package.yaml or memo.config.yaml found in this directory.'));
        console.error(chalk.gray('  Run `memo init <name>` to create a new project first.'));
        process.exit(1);
    }

    if (!source) {
        const lock = readLockFile(projectDir);
        if (!lock) {
            console.error(chalk.red('❌ No memo.lock.yaml found. Run `memo lock` after resolving the configured ontology.'));
            process.exit(1);
        }
        const physicalPackage = contentPackageName();
        if (findMemoManifests(projectDir).some(manifest => manifest.manifest.packages[lock.ontology])) {
            console.log(chalk.green(`✅ ${physicalPackage} v${lock.version} is already resolvable.`));
            return;
        }
        console.log(chalk.bold(`\n📦 Installing locked MEMO content v${lock.version}...\n`));
        try {
            const installed = installContentPackage(projectDir, lock.version);
            if (!installed.some(manifest => manifest.manifest.packages[lock.ontology])) {
                throw new Error(`installed content does not provide logical package "${lock.ontology}"`);
            }
        } catch (error) {
            console.error(chalk.red(`❌ npm install failed: ${error instanceof Error ? error.message : error}`));
            process.exit(1);
        }
        console.log(chalk.green(`\n✅ Installed ${physicalPackage} v${lock.version}`));
        console.log(chalk.gray(`  Location: ${join(projectDir, 'node_modules', '@memoarchitect', 'ontology')}\n`));
        return;
    }

    const mode = options.mode ?? detectInstallMode(source);

    console.log(chalk.bold(`\n📦 Installing package (${mode})...\n`));

    let installed: InstalledPackage;
    try {
        installed = installPackage(dirname(configPath), source, mode);
    } catch (error) {
        console.error(chalk.red(`❌ ${error instanceof Error ? error.message : error}`));
        process.exit(1);
    }
    const { name: packageName, version: packageVersion, location } = installed;

    // Add dependency to memo.package.yaml (only for new-format files)
    const configFilename = configPath.split('/').pop() ?? '';
    if (configFilename.startsWith('memo.package.') && !packageName.startsWith('@memoarchitect/')) {
        addDependency(configPath, packageName, packageVersion ?? '*');
        console.log(chalk.gray(`  Added ${packageName}@${packageVersion ?? '*'} to memo.package.yaml dependencies`));
        if (readLockFile(projectDir)?.dependencies) {
            console.log(chalk.yellow('  memo.lock.yaml does not list it yet: run `memo lock` to record the version a build uses'));
        }
    }

    console.log(chalk.green(`\n✅ Installed ${packageName}${packageVersion ? ` v${packageVersion}` : ''}`));
    console.log(chalk.gray(`  Location: ${location}\n`));
}
