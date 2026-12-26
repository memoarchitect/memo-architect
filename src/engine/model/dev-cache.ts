/**
 * Disk cache for expensive Stage 2 assessment results (`assessBuild` + clause facts)
 * stored at `<projectRoot>/.memo/dev-assessment-cache.json.gz`.
 *
 * Keyed by a SHA-256 fingerprint of all project `.sysml` file contents, the ontology hash,
 * and the methodology descriptor. Any file edit invalidates the cache automatically so
 * incremental rebuilds stay exact while warm launches skip re-evaluating all rules.
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const CACHE_SCHEMA_VERSION = 1;
const CACHE_FILENAME = 'dev-assessment-cache.json.gz';

export interface CachedAssessmentEnvelope<T> {
    version: number;
    fingerprint: string;
    payload: T;
}

function replacer(_key: string, value: unknown): unknown {
    if (value instanceof Map) {
        return { __memoType: 'Map', entries: Array.from(value.entries()) };
    }
    if (value instanceof Set) {
        return { __memoType: 'Set', values: Array.from(value.values()) };
    }
    return value;
}

function reviver(_key: string, value: unknown): unknown {
    if (value && typeof value === 'object') {
        const obj = value as Record<string, unknown>;
        if (obj.__memoType === 'Map' && Array.isArray(obj.entries)) {
            return new Map(obj.entries as [unknown, unknown][]);
        }
        if (obj.__memoType === 'Set' && Array.isArray(obj.values)) {
            return new Set(obj.values as unknown[]);
        }
    }
    return value;
}

export function assessmentCachePath(projectRoot: string): string {
    return join(projectRoot, '.memo', CACHE_FILENAME);
}

/** Deterministic SHA-256 over all compiled SysML file texts, ontology hash, and methodology signature. */
export function computeAssessmentFingerprint(
    compiledTexts: ReadonlyMap<string, string>,
    ontologyHash: string,
    methodologyKey: string,
): string {
    const hash = createHash('sha256');
    hash.update(`v=${CACHE_SCHEMA_VERSION}\0ont=${ontologyHash}\0meth=${methodologyKey}\0`);
    const paths = Array.from(compiledTexts.keys()).sort();
    for (const p of paths) {
        hash.update(p);
        hash.update('\0');
        hash.update(compiledTexts.get(p) ?? '');
        hash.update('\0');
    }
    return hash.digest('hex');
}

/** Read cached assessment payload if present and matching `fingerprint`; otherwise undefined. */
export function readAssessmentCache<T>(projectRoot: string, fingerprint: string): T | undefined {
    const file = assessmentCachePath(projectRoot);
    if (!existsSync(file)) return undefined;
    try {
        const raw = gunzipSync(readFileSync(file)).toString('utf8');
        const parsed = JSON.parse(raw, reviver) as CachedAssessmentEnvelope<T>;
        if (parsed.version !== CACHE_SCHEMA_VERSION || parsed.fingerprint !== fingerprint) {
            return undefined;
        }
        return parsed.payload;
    } catch {
        return undefined;
    }
}

/** Atomically persist assessment payload to `<projectRoot>/.memo/dev-assessment-cache.json.gz`. */
export function writeAssessmentCache<T>(projectRoot: string, fingerprint: string, payload: T): void {
    const file = assessmentCachePath(projectRoot);
    try {
        mkdirSync(dirname(file), { recursive: true });
        const envelope: CachedAssessmentEnvelope<T> = {
            version: CACHE_SCHEMA_VERSION,
            fingerprint,
            payload,
        };
        const compressed = gzipSync(Buffer.from(JSON.stringify(envelope, replacer), 'utf8'));
        const tmp = `${file}.tmp.${process.pid}.${Date.now()}`;
        writeFileSync(tmp, compressed);
        renameSync(tmp, file);
    } catch {
        // Non-fatal: cache write failure never blocks the dev server.
    }
}
