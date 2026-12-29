// ─── Installing a package a project uses ─────────────────────────────────────
//
// One way in for `memo install`, the Ontology page and `memo upgrade`: the package
// becomes a dependency in the project's own package manager, npm (package.json) or
// Sysand (.project.json), which installs it. MEMO Tools reads it from there.
// Nothing is copied or linked into the project's own folders.
// ─────────────────────────────────────────────────────────────────────────────

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { detectInstallMode, type InstallMode } from '@memoarchitect/tools';

export interface InstalledPackage {
    name: string;
    version?: string;
    /** Where it is, relative to the project. */
    location: string;
}

type Manager = 'npm' | 'sysand';

const PUBLISHER = 'memoarchitect';

/** The manager the project lists its packages in: Sysand when it has only a `.project.json`. */
export function packageManagerOf(projectRoot: string): Manager {
    return existsSync(join(projectRoot, '.project.json')) && !existsSync(join(projectRoot, 'package.json')) ? 'sysand' : 'npm';
}

function readJson(file: string): Record<string, any> | undefined {
    try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return undefined; }
}

/** Run a package manager with the source as one argument, never through a shell: the source can come from the browser. */
function run(command: Manager, args: string[], cwd: string): void {
    // Windows runs npm.cmd only through its shell, so there an argument may hold nothing the shell reads.
    if (process.platform === 'win32' && command === 'npm' && args.some(arg => /[&|<>^"%!`;()\s]/.test(arg))) throw new Error(`npm can't be given "${args.at(-1)}" on Windows. Install it from a path without spaces or signs.`);
    const executable = command === 'sysand' ? process.env.MEMO_SYSAND_BIN || 'sysand' : process.platform === 'win32' ? 'npm.cmd' : 'npm';
    try {
        execFileSync(executable, args, { cwd, stdio: 'pipe', encoding: 'utf8', shell: process.platform === 'win32' && command === 'npm' });
    } catch (error) {
        const failed = error as NodeJS.ErrnoException & { stderr?: string };
        if (failed.code === 'ENOENT') throw new Error(`\`${command}\` was not found on this computer, and this project's packages are installed with it.`);
        throw new Error(`\`${command} ${args.join(' ')}\` failed: ${(failed.stderr || failed.message).trim()}`);
    }
}

/** `publisher/name` on Sysand, from that, from `pkg:sysand/publisher/name`, or from a MEMO package's npm name. */
export function sysandNameOf(source: string): string | undefined {
    const plain = source.replace(/^pkg:sysand\//, '');
    if (plain.startsWith('@memoarchitect/')) return `${PUBLISHER}/memo-${plain.slice('@memoarchitect/'.length)}`;
    return /^[\w.-]+\/[\w.-]+$/.test(plain) ? plain : undefined;
}

/** Add `source` to the project's dependencies and install it. */
export function installPackage(projectRoot: string, source: string, mode: InstallMode = detectInstallMode(source)): InstalledPackage {
    if (source.startsWith('-')) throw new Error(`"${source}" is not a package.`);
    if (source.startsWith('pkg:sysand/') || (mode === 'npm' && packageManagerOf(projectRoot) === 'sysand')) {
        const name = sysandNameOf(source);
        if (!name) throw new Error(`"${source}" is not a Sysand package. Write it as publisher/name.`);
        if (!existsSync(join(projectRoot, '.project.json'))) {
            throw new Error('This project has no .project.json, so Sysand installs nothing for it. Run `sysand init` in it first.');
        }
        run('sysand', ['add', name], projectRoot);
        const [publisher, short] = name.split('/');
        return { name: publisher === PUBLISHER ? `@memoarchitect/${short.replace(/^memo-/, '')}` : name, location: '.sysand' };
    }

    let spec = source;
    if (mode === 'local') {
        const folder = resolve(projectRoot, source);
        if (!existsSync(folder)) throw new Error(`Local path does not exist: ${folder}`);
        if (!readJson(join(folder, 'package.json'))?.name) {
            throw new Error(`${folder} has no package.json with a name and a version, so npm can't install it. Add one, or keep the package in the project's own packages/ folder, where it is found without installing.`);
        }
        spec = folder;
    } else if (mode === 'git' && !source.startsWith('git+') && !source.startsWith('git@')) {
        spec = source.startsWith('git://') ? source : `git+${source}`;
    }

    const listed = () => readJson(join(projectRoot, 'package.json'))?.dependencies as Record<string, string> | undefined ?? {};
    const before = listed();
    run('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund', spec], projectRoot);
    const after = listed();
    const asked = mode === 'local' ? readJson(join(spec, 'package.json'))!.name as string : mode === 'npm' ? source.replace(/(?<=.)@[^/]+$/, '') : undefined;
    const name = asked && after[asked] !== undefined ? asked
        : Object.keys(after).find(key => after[key] !== before[key]) ?? Object.keys(after).find(key => after[key].includes(basename(source, '.git')));
    if (!name) throw new Error(`npm installed ${source}, but package.json does not list it.`);
    const location = join('node_modules', ...name.split('/'));
    return { name, version: readJson(join(projectRoot, location, 'package.json'))?.version, location };
}

/** Take a package out of the project's dependencies. A folder the project holds itself is never deleted. */
export function removePackage(projectRoot: string, name: string): void {
    const npm = readJson(join(projectRoot, 'package.json'));
    if (npm?.dependencies?.[name] !== undefined || npm?.devDependencies?.[name] !== undefined) {
        run('npm', ['uninstall', '--no-audit', '--no-fund', name], projectRoot);
        return;
    }
    const resource = sysandNameOf(name);
    const usage: { resource?: string }[] = readJson(join(projectRoot, '.project.json'))?.usage ?? [];
    if (resource && usage.some(item => item.resource === `pkg:sysand/${resource}`)) {
        run('sysand', ['remove', resource], projectRoot);
        return;
    }
    // Releases before 1.2 linked a local package into memo_packages. The link goes; what it points to stays.
    const folder = join(projectRoot, 'memo_packages', name.replace(/^@[^/]+\//, ''));
    if (existsSync(folder)) {
        if (!lstatSync(folder).isSymbolicLink()) throw new Error(`${name} is a folder of this project (${folder}). Delete it yourself if you no longer need it.`);
        unlinkSync(folder);
        return;
    }
    throw new Error(`${name} is not a dependency of this project. Another package brings it in.`);
}
