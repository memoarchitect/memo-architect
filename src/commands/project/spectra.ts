// ─── memo-architect export spectra / import spectra ─────────────────────────
//
// Both ways between a MEMO model and the draft tables of SPECTRA 1.0 beta 1. The mapping is data in the ontology and
// the tables are made and read in `engine/analysis/spectra*.ts`, which the app uses too. An import writes one new
// file, never over one that is there, and only when it compiles with the project.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import {
    defaultRegistry, documentModelView, findProjectRoot, indexKinds, kindConformsTo, loadProjectModel, loadProjectSettings, ownProjectFiles, readSpectra,
    spectraFileName, spectraJson, spectraSysml, spectraTables, spectraZip, withToolchainOverrides, SPECTRA_BASIS, type MemoModelDTO, type SpectraModelText,
} from '../../engine/index.js';

const FORMATS = ['csv', 'json', 'sysml'] as const;

export interface SpectraOptions { dir?: string; output?: string }
export interface SpectraExportOptions extends SpectraOptions { of?: string; format?: string }
export interface SpectraImportOptions extends SpectraOptions { package?: string; dryRun?: boolean }

async function load(options: SpectraOptions) {
    const projectRoot = findProjectRoot(resolve(options.dir ?? process.cwd()));
    if (!projectRoot) throw new Error('No MEMO project found. A project is located by the `entrypoint` in its `memo.package.yaml`.');
    const config = withToolchainOverrides(loadProjectSettings(projectRoot), options as Record<string, unknown>, defaultRegistry);
    const { model, registries } = await loadProjectModel({ projectRoot, config });
    return { projectRoot, config, dto: documentModelView(model, registries), kinds: registries?.kindRegistry?.toDefinitionDTOs() ?? [] };
}

/** The scope or system asked for, or the only one there is. */
function subjectOf(dto: MemoModelDTO, asked: string | undefined): string {
    const registry = indexKinds(dto.registries?.kinds ?? []), all = Object.values(dto.elements);
    const listed = (ids: readonly string[]) => ids.map(id => `  ${id}`).join('\n');
    if (asked) {
        const found = dto.elements[asked] ? [asked] : all.filter(element => element.name === asked || element.shortName === asked || element.shortId === asked).map(element => element.id);
        if (!found.length) throw new Error(`No model element named "${asked}".`);
        if (found.length > 1) throw new Error(`"${asked}" names more than one element. Give one of these with --of:\n${listed(found)}`);
        return found[0];
    }
    const scopes = all.filter(element => !element.isDefinition && kindConformsTo(element.kind, 'SecurityAssessmentScope', registry)).map(element => element.id);
    const systems = (dto.workspaceMembership?.workspaces ?? []).map(({ root }) => root).filter(id => dto.elements[id]);
    const [only, ...others] = scopes.length ? scopes : systems;
    if (!only) throw new Error('The model has no security assessment scope and no system to export.');
    if (others.length) throw new Error(`Say what to export with --of:\n${listed([only, ...others])}`);
    return only;
}

/** Where to write: never over a file that is there. */
function target(path: string): string {
    const file = resolve(process.cwd(), path);
    if (existsSync(file)) throw new Error(`${path} is already there. Name another file with --output.`);
    return file;
}

function write(file: string, content: string | Uint8Array): void {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, { flag: 'wx' });
}

const listing = (title: string, entries: readonly { table: string; text: string }[]) => {
    if (entries.length) console.log(`\n${title}\n${entries.map(({ table, text }) => `  ${table}: ${text}`).join('\n')}`);
};

export async function exportSpectraCommand(options: SpectraExportOptions = {}): Promise<void> {
    const format = FORMATS.find(name => name === (options.format ?? 'csv').toLowerCase());
    if (!format) throw new Error(`No format "${options.format}". Use ${FORMATS.join(', ')}.`);
    const { dto, kinds } = await load(options);
    const made = spectraTables(dto, subjectOf(dto, options.of));
    if (!made.tables.length) throw new Error(made.gaps[0].text);
    if (!made.tables.some(({ rows }) => rows.length)) throw new Error(`The model says nothing about what is inside ${made.system}, so there is nothing to export. Assign its parts to it, or name them in a security assessment scope.`);
    const file = target(options.output ?? spectraFileName(made, format));
    const written = format === 'sysml' ? spectraSysml(made, kinds, { comments: [`A draft made by MEMO Architect, based on ${SPECTRA_BASIS}. It does not claim conformance.`] }) : undefined;
    write(file, written?.sysml ?? (format === 'json' ? spectraJson(made, new Date().toISOString()) : spectraZip(made)));
    console.log(`Exported ${made.system} to ${relative(process.cwd(), file)}. It is a draft based on ${SPECTRA_BASIS} and does not claim conformance.`);
    console.log(made.tables.filter(({ rows }) => rows.length).map(({ name, rows }) => `  ${name}: ${rows.length}`).join('\n'));
    listing('Not stated in the model, or left out:', [...made.gaps, ...written?.left ?? []]);
}

/** The files of an import, by name: one file, or the CSV files of a folder. */
function filesAt(path: string): Record<string, Uint8Array> {
    const at = resolve(process.cwd(), path);
    if (!existsSync(at)) throw new Error(`Cannot read ${path}.`);
    if (!statSync(at).isDirectory()) return { [basename(at)]: readFileSync(at) };
    return Object.fromEntries(readdirSync(at).filter(name => /\.csv$/i.test(name)).sort().map(name => [name, readFileSync(join(at, name))]));
}

const report = ({ left, existing }: SpectraModelText, unknown: readonly string[]) => {
    listing('Already in the model, so referred to and not declared again. What the file says about these is neither compared nor imported:', existing.map(({ table, name, id }) => ({ table, text: name === id ? name : `${name} (${id})` })));
    listing('Not imported:', left);
    if (unknown.length) console.log(`\nNot part of the format as MEMO knows it:\n${unknown.map(text => `  ${text}`).join('\n')}`);
};

export async function importSpectraCommand(path: string, options: SpectraImportOptions = {}): Promise<void> {
    const files = filesAt(path);
    const { projectRoot, config, dto, kinds } = await load(options);
    const source = readSpectra(files, kinds);
    if (!source.tables.some(({ rows }) => rows.length)) throw new Error(`The tables of ${path} have no rows, so there is nothing to import.`);
    const packageName = options.package ?? `spectra_${basename(path, extname(path)).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toLowerCase() || 'import'}`;
    const written = spectraSysml(source, kinds, { packageName, model: dto, comments: [`Imported from ${basename(path)}, based on ${SPECTRA_BASIS}. Check it before you use it.`] });
    if (options.dryRun) { console.log(written.sysml); report(written, source.unknown); return; }

    const file = target(options.output ?? `${packageName}.sysml`);
    // Compiled with the project first, from memory: a file that does not compile is not written.
    try {
        await loadProjectModel({ projectRoot, config, files: [...ownProjectFiles(projectRoot), file], sources: new Map([[file, written.sysml]]), cache: false });
    } catch (error) {
        throw new Error(`Nothing was written: the imported model does not compile with this project. Use --dry-run to read it.\n${error instanceof Error ? error.message : error}`);
    }
    write(file, written.sysml);
    console.log(`Imported ${source.system} into ${relative(process.cwd(), file)}: ${written.declared} elements and links. It compiles with this project. Your own files are unchanged.`);
    report(written, source.unknown);
}
