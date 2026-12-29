// ─── Writing the ontology lock ───────────────────────────────────────────────
//
// memo.lock.yaml records the packages a project resolves, so an ontology change
// is noticed. MEMO Tools reads and checks it; writing it is the `init` and
// `lock` commands'.
// ─────────────────────────────────────────────────────────────────────────────

import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
    checksumRoot, compareVersions, contentPackageName, LOCK_FILENAME,
    type LockableDependency, type LockableRoot, type OntologyLock,
} from '@memoarchitect/tools';

export interface LockCompilerInfo {
    id: string;
    version: string;
}

/**
 * Serialize an OntologyLock to YAML (hand-written to avoid yaml dependency).
 */
function serializeLock(lock: OntologyLock & { compiler?: LockCompilerInfo }): string {
    let out = `# memo.lock.yaml — Ontology lock file (auto-generated)\n`;
    out += `# Do not edit manually. Regenerate with the lock command.\n\n`;
    out += `ontology: "${lock.ontology}"\n`;
    out += `version: "${lock.version}"\n`;
    out += `lockedAt: "${lock.lockedAt}"\n`;
    if (lock.compiler?.id) {
        out += `compiler:\n`;
        out += `  id: "${lock.compiler.id}"\n`;
        out += `  version: "${lock.compiler.version}"\n`;
    }
    out += `packages:\n`;
    for (const pkg of lock.packages) {
        out += `  - name: "${pkg.name}"\n`;
        out += `    version: "${pkg.version}"\n`;
        out += `    type: "${pkg.type}"\n`;
        out += `    checksum: "${pkg.checksum}"\n`;
    }
    if (lock.dependencies) {
        out += lock.dependencies.length === 0 ? `dependencies: []\n` : `dependencies:\n`;
        for (const dep of lock.dependencies) {
            out += `  - dependency: "${dep.name}"\n`;
            out += `    range: "${dep.range}"\n`;
            out += `    version: "${dep.version}"\n`;
            out += `    checksum: "${dep.checksum}"\n`;
        }
    }
    return out;
}

export function createLockFile(
    projectRoot: string,
    allRoots: readonly LockableRoot[],
    dependencies: readonly LockableDependency[] = [],
    compiler?: LockCompilerInfo,
): { lockPath: string; lock: OntologyLock & { compiler?: LockCompilerInfo } } {
    // A dependency is a model the project builds on, not the ontology: it has its own section, with the
    // range beside the version, and is never the lock's primary package.
    const dependencyDirs = new Set(dependencies.flatMap(d => d.root ? [d.root.dir] : []));
    const selectedRoots = allRoots.filter(root => !dependencyDirs.has(root.dir));
    // One entry per package NAME, not per resolved directory.
    //
    // A workspace can offer the same package from two roots — an installed
    // `node_modules/@memoarchitect/ontology` beside a linked source checkout of
    // the same package at a different version. Recording both wrote a lock that
    // pinned `version: 0.6.4` while the loader resolved 0.6.5 through the
    // import graph, so every freshly initialized project failed its own
    // ontology-version check on the first `memo validate`.
    //
    // The winner is the root the import graph actually resolves through: lowest
    // importDepth, ties broken by the higher version so a rebuild is
    // reproducible rather than dependent on directory scan order.
    const byName = new Map<string, LockableRoot>();
    for (const root of selectedRoots) {
        const existing = byName.get(root.packageName);
        if (!existing
            || root.importDepth < existing.importDepth
            || (root.importDepth === existing.importDepth
                && compareVersions(root.packageVersion, existing.packageVersion) > 0)) {
            byName.set(root.packageName, root);
        }
    }
    const roots = [...byName.values()].sort((a, b) => a.packageName.localeCompare(b.packageName));
    if (roots.length === 0) {
        throw new Error(
            'This project resolves no reusable packages, so there is nothing to lock. '
            + 'Add an import to model/methodology/project.sysml first.',
        );
    }

    // The primary is the ontology: the methodology and the extensions are packages
    // that build on it. A project on another ontology has the package it imports most
    // directly, with ties broken by name so the lock is byte-stable across runs.
    const primary = byName.get(contentPackageName()) ?? [...roots].sort(
        (a, b) => a.importDepth - b.importDepth || a.packageName.localeCompare(b.packageName),
    )[0];

    const lock: OntologyLock & { compiler?: LockCompilerInfo } = {
        ontology: primary.packageName,
        version: primary.packageVersion ?? '0.0.0',
        lockedAt: new Date().toISOString().split('T')[0],
        ...(compiler?.id ? { compiler } : {}),
        packages: roots.map(root => ({
            name: root.packageName,
            version: root.packageVersion ?? '0.0.0',
            type: root.origin,
            checksum: checksumRoot(root),
        })),
        dependencies: dependencies.flatMap(dep => dep.root ? [{
            name: dep.name,
            range: dep.range,
            version: dep.root.packageVersion ?? '0.0.0',
            checksum: checksumRoot(dep.root),
        }] : []).sort((a, b) => a.name.localeCompare(b.name)),
    };

    const lockPath = join(resolve(projectRoot), LOCK_FILENAME);
    writeFileSync(lockPath, serializeLock(lock));
    return { lockPath, lock };
}

