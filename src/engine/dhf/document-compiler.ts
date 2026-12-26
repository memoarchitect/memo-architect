// ─── DHF Document Compiler ───────────────────────────────────────────────────
//
// Orchestrates the markdown-first DHF document compilation pipeline:
//
//   1. Load markdown template (built-in or custom)
//   2. Resolve {{include:path}} partials
//   3. Resolve {{project.*}} from DhfConfigV2
//   4. Resolve {{ref:ID.attr}} from model elements
//   5. Resolve {{diagram:id}} (SVG placeholder or embed)
//   6. Resolve {{toc}} / {{glossary}}
//   7. Execute ```memo-query``` blocks
//   8. Execute ```memo-standards``` blocks (clause coverage)
//   9. Execute ```memo-script``` blocks
//  10. Return resolved markdown (+ export pipeline produces DOCX/PDF/HTML/MD)
//
// The existing snapshot/diff system operates on the resolved markdown files.
// The existing LLM draft engine produces markdown with directives.
// ─────────────────────────────────────────────────────────────────────────────

import { interfacesDocument, parseInterfacesDirective } from '../analysis/interfaces-document.js';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import type { QueryContext } from './query-engine.js';
import { parseDirectives, applyDirectives } from './directive-parser.js';
import { processMemoQueryBlocks } from './query-executor.js';
import { diagramNote, diagramDrawsPicture, diagramTextMarkdown, parseDiagramDirective, resolveDiagramRef } from './diagram-embed.js';
import { processMemoScriptBlocks } from './script-runner.js';
import { processMemoStandardsBlocks } from './standards-block.js';
import { loadTemplate, resolveIncludes, resolveProjectDirectives, resolveDocDirectives, parseFrontmatter } from './template-resolver.js';
import { extractProjectMeta, type DhfConfigV2 } from './dhf-config-v2.js';
import { autoNumberMarkdown, parseNumberingOption, type NumberingOptions } from './auto-number.js';
import { loadStandardsLibrary } from '@memoarchitect/tools';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface CompileOptions {
    /** Template ID or path (relative to template_dir or built-in) */
    templateId: string;
    /** Query context for model access */
    ctx: QueryContext;
    /** DHF config V2 */
    config: DhfConfigV2;
    /** Custom template base directory (absolute) */
    customTemplateDir?: string;
    /** Additional metadata injected into project scope */
    extraMeta?: Record<string, unknown>;
    /** Override auto-numbering for sections, figures/views, and tables */
    autoNumber?: boolean | NumberingOptions;
}

export interface CompileResult {
    /** Fully resolved markdown content */
    markdown: string;
    /** Extracted frontmatter from the template */
    frontmatter: Record<string, unknown>;
    /** Template ID used */
    templateId: string;
    /** Resolved title (frontmatter.title or templateId) */
    title: string;
    /** List of warnings accumulated during compilation */
    warnings: string[];
}

// ─── TOC generator ───────────────────────────────────────────────────────────

function generateToc(markdown: string): string {
    const headingRe = /^(#{2,4})\s+(.+)$/gm;
    const items: string[] = [];
    let match: RegExpExecArray | null;

    while ((match = headingRe.exec(markdown)) !== null) {
        const level = match[1].length - 2; // ## = 0, ### = 1, #### = 2
        const title = match[2].trim();
        const anchor = title.toLowerCase().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-');
        const indent = '  '.repeat(level);
        items.push(`${indent}- [${title}](#${anchor})`);
    }

    return items.length > 0 ? '\n## Table of Contents\n\n' + items.join('\n') + '\n' : '';
}

// ─── Document-scoped Glossary, Abbreviations, and Standards generators ───────

function escapeRegex(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escapeCell(text: string): string {
    return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function containsWholeTerm(haystack: string, needle: string, caseSensitive = false): boolean {
    if (!needle || needle.length < 2) return false;
    const flags = caseSensitive ? '' : 'i';
    const re = new RegExp(`(?<![A-Za-z0-9_])${escapeRegex(needle)}(?![A-Za-z0-9_])`, flags);
    return re.test(haystack);
}

interface GlossaryRecord {
    id: string;
    name: string;
    term: string;
    definition: string;
    source: string;
    aliases: string[];
}

interface AbbreviationRecord {
    id: string;
    name: string;
    shortForm: string;
    expansion: string;
    source: string;
}

function glossaryRecords(ctx: QueryContext): GlossaryRecord[] {
    return ctx.allElements()
        .filter(el => el.kind === 'GlossaryTerm')
        .map(el => {
            const rawAliases = el.attributes?.aliases;
            const aliases = typeof rawAliases === 'string' && rawAliases.trim()
                ? rawAliases.replace(/^\(|\)$/g, '').split(',').map(s => s.trim().replace(/^"|"$/g, '')).filter(Boolean)
                : [];
            return {
                id: el.id,
                name: el.name,
                term: String(el.attributes?.term || el.name),
                definition: String(el.attributes?.definition || el.doc || ''),
                source: String(el.attributes?.sourceReference || ''),
                aliases,
            };
        });
}

function abbreviationRecords(ctx: QueryContext): AbbreviationRecord[] {
    return ctx.allElements()
        .filter(el => el.kind === 'Abbreviation')
        .map(el => ({
            id: el.id,
            name: el.name,
            shortForm: String(el.attributes?.shortForm || el.name),
            expansion: String(el.attributes?.expansion || el.doc || ''),
            source: String(el.attributes?.sourceReference || ''),
        }));
}

function findGlossaryTerm(records: readonly GlossaryRecord[], key: string): GlossaryRecord | undefined {
    const k = key.trim().toLowerCase();
    return records.find(r =>
        r.id.toLowerCase() === k
        || r.name.toLowerCase() === k
        || r.term.toLowerCase() === k
        || r.aliases.some(a => a.toLowerCase() === k),
    );
}

function findAbbreviation(records: readonly AbbreviationRecord[], key: string): AbbreviationRecord | undefined {
    const k = key.trim().toLowerCase();
    return records.find(r =>
        r.id.toLowerCase() === k
        || r.name.toLowerCase() === k
        || r.shortForm.toLowerCase() === k,
    );
}

function generateDocumentGlossary(
    ctx: QueryContext,
    documentBody: string,
    explicitTermIds: ReadonlySet<string>,
): string {
    const records = glossaryRecords(ctx);
    // If the model defines GlossaryTerm entries, build a document-scoped table of referenced/mentioned terms.
    if (records.length > 0) {
        const used = records.filter(r =>
            explicitTermIds.has(r.id)
            || containsWholeTerm(documentBody, r.term)
            || r.aliases.some(a => containsWholeTerm(documentBody, a)),
        ).sort((a, b) => a.term.localeCompare(b.term));

        if (used.length === 0) return '\n_No glossary terms referenced in this document._\n';
        const lines = [
            '| Term | Definition | Source |',
            '| --- | --- | --- |',
            ...used.map(r => `| **${escapeCell(r.term)}** | ${escapeCell(r.definition)} | ${escapeCell(r.source)} |`),
        ];
        return `\n${lines.join('\n')}\n`;
    }

    // Legacy fallback when the model has no GlossaryTerm definitions.
    const elements = ctx.allElements();
    if (elements.length === 0) return '\n_No elements in model._\n';

    const byKind = new Map<string, typeof elements>();
    for (const el of elements) {
        if (!byKind.has(el.kind)) byKind.set(el.kind, []);
        byKind.get(el.kind)!.push(el);
    }

    const sorted = [...byKind.entries()].sort(([a], [b]) => a.localeCompare(b));
    const lines: string[] = ['\n## Glossary\n'];

    for (const [kind, els] of sorted) {
        lines.push(`\n### ${kind}\n`);
        for (const el of els.sort((a, b) => a.name.localeCompare(b.name))) {
            const doc = el.doc ? ` — ${el.doc}` : '';
            lines.push(`- **${el.name}** \`${el.id}\`${doc}`);
        }
    }

    return lines.join('\n');
}

function generateDocumentAbbreviations(
    ctx: QueryContext,
    documentBody: string,
    explicitAbbrIds: ReadonlySet<string>,
): string {
    const records = abbreviationRecords(ctx);
    const used = records.filter(r =>
        explicitAbbrIds.has(r.id)
        || containsWholeTerm(documentBody, r.shortForm, true),
    ).sort((a, b) => a.shortForm.localeCompare(b.shortForm));

    if (used.length === 0) return '\n_No abbreviations referenced in this document._\n';
    const lines = [
        '| Abbreviation | Expansion | Source |',
        '| --- | --- | --- |',
        ...used.map(r => `| **${escapeCell(r.shortForm)}** | ${escapeCell(r.expansion)} | ${escapeCell(r.source)} |`),
    ];
    return `\n${lines.join('\n')}\n`;
}

function generateDocumentStandards(
    ctx: QueryContext,
    documentBody: string,
    explicitStandardRefs: ReadonlySet<string>,
    frontmatter?: Record<string, unknown>,
): string {
    const library = loadStandardsLibrary();
    // Collect standard metadata from both the shipped library and any RegulatoryStandard elements in the model.
    const known = new Map<string, { designation: string; edition: string; issuer: string }>();
    for (const [designation, std] of library.standards) {
        known.set(designation, {
            designation,
            edition: std.edition ?? '',
            issuer: std.issuer ?? '',
        });
    }
    for (const el of ctx.allElements()) {
        if (el.kind !== 'RegulatoryStandard') continue;
        const designation = String(el.attributes?.designation || el.name);
        if (!known.has(designation)) {
            known.set(designation, {
                designation,
                edition: String(el.attributes?.edition || ''),
                issuer: String(el.attributes?.issuer || ''),
            });
        }
    }

    // Track referenced designations and any explicit clause citations per standard.
    const citedClauses = new Map<string, Set<string>>();
    const addStandard = (designation: string, clause?: string) => {
        if (!citedClauses.has(designation)) citedClauses.set(designation, new Set());
        if (clause) citedClauses.get(designation)!.add(clause);
    };

    const recordRef = (raw: string) => {
        const trimmed = raw.trim();
        if (!trimmed) return;
        const [desigPart, clausePart] = trimmed.split('§').map(s => s.trim());
        // Exact match or prefix match (e.g. "ISO 14971" matching "ISO 14971:2019")
        const match = known.get(desigPart)
            ?? [...known.values()].find(k => k.designation.startsWith(desigPart));
        if (match) {
            addStandard(match.designation, clausePart ? `§${clausePart}` : undefined);
        } else {
            addStandard(desigPart, clausePart ? `§${clausePart}` : undefined);
        }
    };

    for (const ref of explicitStandardRefs) recordRef(ref);
    if (typeof frontmatter?.standard === 'string') recordRef(frontmatter.standard);
    if (Array.isArray(frontmatter?.standards)) {
        for (const s of frontmatter.standards) if (typeof s === 'string') recordRef(s);
    }
    if (Array.isArray(frontmatter?.clauses)) {
        const defaultStd = typeof frontmatter.standard === 'string' ? frontmatter.standard : undefined;
        for (const c of frontmatter.clauses) {
            if (typeof c !== 'string') continue;
            if (c.includes('§')) recordRef(c);
            else if (defaultStd) recordRef(`${defaultStd} §${c}`);
        }
    }

    // Also scan the compiled document body for mentions of any known standard designation.
    for (const std of known.values()) {
        if (containsWholeTerm(documentBody, std.designation)) {
            addStandard(std.designation);
        }
    }

    const used = [...citedClauses.entries()].sort(([a], [b]) => a.localeCompare(b));
    if (used.length === 0) return '\n_No standards referenced in this document._\n';

    const lines = [
        '| Standard | Edition | Issuer | Clauses Cited |',
        '| --- | --- | --- | --- |',
        ...used.map(([designation, clauses]) => {
            const meta = known.get(designation);
            const clauseStr = clauses.size > 0 ? [...clauses].sort().join(', ') : '—';
            return `| **${escapeCell(designation)}** | ${escapeCell(meta?.edition ?? '')} | ${escapeCell(meta?.issuer ?? '')} | ${escapeCell(clauseStr)} |`;
        }),
    ];
    return `\n${lines.join('\n')}\n`;
}

// ─── Main compile function ────────────────────────────────────────────────────

/** Options for compiling raw markdown content (a workbench document) */
export interface CompileContentOptions {
    /** Markdown body — frontmatter, if any, is stripped */
    content: string;
    /** Base directory for relative {{include:...}} resolution */
    baseDir?: string;
    ctx: QueryContext;
    config: DhfConfigV2;
    customTemplateDir?: string;
    extraMeta?: Record<string, unknown>;
    /** Override auto-numbering for sections, figures/views, and tables */
    autoNumber?: boolean | NumberingOptions;
}

/**
 * Compile already-loaded markdown content (e.g. a workbench document from
 * dhf/documents/) through the same pipeline as template compilation:
 * includes → project directives → ref/diagram/toc/glossary → queries → scripts.
 */
export async function compileMarkdownContent(options: CompileContentOptions): Promise<{ markdown: string; warnings: string[] }> {
    const { content: rawContent, baseDir, ctx, config, customTemplateDir, extraMeta = {}, autoNumber } = options;
    const warnings: string[] = [];
    const { frontmatter, body } = parseFrontmatter(rawContent);
    const projectMeta = { ...extractProjectMeta(config), ...extraMeta };
    const numbering = parseNumberingOption(frontmatter, autoNumber);
    const markdown = runCompilePipeline(
        body, baseDir ?? process.cwd(), ctx, config, customTemplateDir, projectMeta, warnings, undefined, frontmatter, numbering,
    );
    return { markdown, warnings };
}

export async function compileMarkdownDocument(options: CompileOptions): Promise<CompileResult> {
    const { templateId, ctx, config, customTemplateDir, extraMeta = {}, autoNumber } = options;
    const warnings: string[] = [];

    // 1. Load template
    const tpl = loadTemplate(templateId, customTemplateDir ?? config.template_dir);
    if (!tpl) {
        warnings.push(`Template not found: ${templateId}`);
        return {
            markdown: `# ${templateId}\n\n_Template not found: ${templateId}_\n`,
            frontmatter: {},
            templateId,
            title: templateId,
            warnings,
        };
    }

    const projectMeta = { ...extractProjectMeta(config), ...extraMeta };
    const numbering = parseNumberingOption(tpl.frontmatter, autoNumber);
    const content = runCompilePipeline(
        tpl.body, dirname(tpl.sourcePath), ctx, config, customTemplateDir, projectMeta, warnings, templateId, tpl.frontmatter, numbering,
    );

    const title = String(tpl.frontmatter.title ?? templateId);

    return {
        markdown: content,
        frontmatter: tpl.frontmatter,
        templateId,
        title,
        warnings,
    };
}

/** Steps 2–9 of the compile pipeline, shared by template and content compilation */
function runCompilePipeline(
    body: string,
    baseDir: string,
    ctx: QueryContext,
    config: DhfConfigV2,
    customTemplateDir: string | undefined,
    projectMeta: Record<string, unknown>,
    warnings: string[],
    source?: string,
    frontmatter?: Record<string, unknown>,
    numbering?: NumberingOptions,
): string {
    // 2. Resolve {{include:path}} partials
    let content = resolveIncludes(
        body,
        baseDir,
        customTemplateDir ?? config.template_dir,
    );

    // 3. Resolve {{project.*}} and {{doc.*}} directives
    content = resolveProjectDirectives(content, projectMeta);
    content = resolveDocDirectives(content, projectMeta.doc as Record<string, unknown> | undefined);

    const terms = glossaryRecords(ctx);
    const abbrs = abbreviationRecords(ctx);
    const explicitTermIds = new Set<string>();
    const explicitAbbrIds = new Set<string>();
    const explicitStandardRefs = new Set<string>();

    // 4. Resolve {{ref:ID.attr}}, {{term:key}}, {{abbr:key}}, {{std:ref}}, {{diagram:id}}, {{toc}}, {{glossary}}, {{abbreviations}}, {{standards}}
    content = applyDirectives(content, (directive) => {
        switch (directive.kind) {
            case 'ref': {
                if (!directive.elementId) return directive.raw;
                const el = ctx.element(directive.elementId);
                if (!el) {
                    warnings.push(`Element not found: ${directive.elementId}`);
                    return `_[ref: ${directive.elementId} not found]_`;
                }
                if (el.kind === 'GlossaryTerm') explicitTermIds.add(el.id);
                if (el.kind === 'Abbreviation') explicitAbbrIds.add(el.id);
                if (el.kind === 'RegulatoryStandard') {
                    explicitStandardRefs.add(String(el.attributes?.designation || el.name));
                }
                const attr = directive.attribute || 'name';
                if (attr === 'name') return el.name;
                if (attr === 'id') return el.id;
                if (attr === 'kind') return el.kind;
                if (attr === 'layer') return el.layer;
                if (attr === 'doc' || attr === 'description') return el.doc || '';
                return el.attributes?.[attr] ? String(el.attributes[attr]) : `_[${attr} not found]_`;
            }
            case 'term': {
                const key = directive.termKey ?? '';
                const found = findGlossaryTerm(terms, key);
                if (!found) {
                    warnings.push(`Glossary term not found: ${key}`);
                    return `_[term: ${key} not found]_`;
                }
                explicitTermIds.add(found.id);
                return found.term;
            }
            case 'abbr': {
                const key = directive.abbrKey ?? '';
                const found = findAbbreviation(abbrs, key);
                if (!found) {
                    warnings.push(`Abbreviation not found: ${key}`);
                    return `_[abbr: ${key} not found]_`;
                }
                explicitAbbrIds.add(found.id);
                return found.shortForm;
            }
            case 'std': {
                const ref = directive.standardRef ?? '';
                if (!ref) return directive.raw;
                explicitStandardRefs.add(ref);
                return ref;
            }
            case 'project': {
                const val = getNestedValue(projectMeta, directive.projectKey ?? '');
                return val !== undefined ? String(val) : directive.raw;
            }
            case 'diagram': {
                // The same reading and words as a `select: diagram` block; the picture is a note an exporter may draw.
                const { embed, problems } = parseDiagramDirective(directive.diagramId ?? '');
                if (!embed) {
                    warnings.push(`${directive.raw}: ${problems.join('; ')}`);
                    return `_[${directive.raw}: ${problems.join('; ')}]_`;
                }
                const picture = diagramDrawsPicture(embed) ? diagramNote(embed.ref) : '';
                const model = ctx.modelView?.();
                if (!model) {
                    // The picture is still a note an exporter may draw; nothing can be checked or described.
                    if (embed.include === 'diagram') return picture;
                    warnings.push(`${directive.raw}: no model view to read the diagram from`);
                    return `${picture}_[${directive.raw}: no model view]_`;
                }
                const diagram = resolveDiagramRef(model, embed.ref);
                if (!diagram) {
                    warnings.push(`${directive.raw}: diagram "${embed.ref}" not found`);
                    return `_[${directive.raw}: diagram "${embed.ref}" not found]_`;
                }
                if (embed.include === 'diagram') return picture;
                return `${picture || '\n\n'}${diagramTextMarkdown(model, diagram, embed)}\n\n`;
            }
            case 'toc': {
                // TOC is resolved after all other directives and auto-numbering
                return '{{__TOC_PLACEHOLDER__}}';
            }
            case 'glossary': {
                return '{{__GLOSSARY_PLACEHOLDER__}}';
            }
            case 'abbreviations': {
                return '{{__ABBREVIATIONS_PLACEHOLDER__}}';
            }
            case 'standards': {
                return '{{__STANDARDS_PLACEHOLDER__}}';
            }
            default:
                return directive.raw;
        }
    });

    // 4b. {{interfaces:A | B | ports=Family}}: the shorthand of a `select: interfaces` block, rendered the same way.
    content = content.replace(/\{\{interfaces:([^}]+)\}\}/g, (raw, body: string) => {
        const query = parseInterfacesDirective(body);
        const model = ctx.modelView?.();
        if (!query) { warnings.push(`${raw}: write one part id, or two separated by |`); return `_[${raw}: write one part id, or two separated by |]_`; }
        if (!model) { warnings.push(`${raw}: no model view to read interfaces from`); return `_[${raw}: no model view]_`; }
        const result = interfacesDocument(model, query);
        if (result.error) warnings.push(`${raw}: ${result.error}`);
        return `\n${result.markdown}\n`;
    });

    // 5. Execute memo-query blocks
    content = processMemoQueryBlocks(content, ctx, { source });

    // 6. Execute memo-standards blocks — clause coverage, which no query can
    //    express: an unclaimed clause is not in the model.
    content = processMemoStandardsBlocks(content, ctx, { source });

    // 7. Execute memo-script blocks
    content = processMemoScriptBlocks(content, ctx, projectMeta);

    // 8. Resolve document-scoped glossary, abbreviations, and standards tables
    //    from everything now present in the compiled document body.
    if (content.includes('{{__GLOSSARY_PLACEHOLDER__}}')) {
        const bodyForScan = content.replace('{{__GLOSSARY_PLACEHOLDER__}}', '');
        content = content.replace('{{__GLOSSARY_PLACEHOLDER__}}', generateDocumentGlossary(ctx, bodyForScan, explicitTermIds));
    }
    if (content.includes('{{__ABBREVIATIONS_PLACEHOLDER__}}')) {
        const bodyForScan = content.replace('{{__ABBREVIATIONS_PLACEHOLDER__}}', '');
        content = content.replace('{{__ABBREVIATIONS_PLACEHOLDER__}}', generateDocumentAbbreviations(ctx, bodyForScan, explicitAbbrIds));
    }
    if (content.includes('{{__STANDARDS_PLACEHOLDER__}}')) {
        const bodyForScan = content.replace('{{__STANDARDS_PLACEHOLDER__}}', '');
        content = content.replace('{{__STANDARDS_PLACEHOLDER__}}', generateDocumentStandards(ctx, bodyForScan, explicitStandardRefs, frontmatter));
    }

    // 9. Auto-number sections, views/figures, and tables when enabled (before TOC so TOC reflects numbers)
    if (numbering) {
        content = autoNumberMarkdown(content, numbering);
    }

    // 10. Replace TOC placeholder with actual TOC (after query/script/numbering are rendered)
    const toc = generateToc(content);
    content = content.replace('{{__TOC_PLACEHOLDER__}}', toc);

    return content;
}

// ─── Batch compile ───────────────────────────────────────────────────────────

export interface BatchCompileOptions {
    templates: Array<{ id: string; outputPath?: string }>;
    ctx: QueryContext;
    config: DhfConfigV2;
    outputDir: string;
    customTemplateDir?: string;
}

export interface BatchCompileResult {
    results: Map<string, CompileResult>;
    failed: string[];
}

export async function batchCompileMarkdown(options: BatchCompileOptions): Promise<BatchCompileResult> {
    const { templates, ctx, config, outputDir, customTemplateDir } = options;

    if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

    const results = new Map<string, CompileResult>();
    const failed: string[] = [];

    for (const tpl of templates) {
        try {
            const result = await compileMarkdownDocument({
                templateId: tpl.id,
                ctx,
                config,
                customTemplateDir,
            });
            results.set(tpl.id, result);

            if (tpl.outputPath) {
                const outputPath = resolve(outputDir, tpl.outputPath);
                mkdirSync(dirname(outputPath), { recursive: true });
                writeFileSync(outputPath, result.markdown, 'utf-8');
            }
        } catch (err) {
            failed.push(tpl.id);
        }
    }

    return { results, failed };
}

// ─── Utility ─────────────────────────────────────────────────────────────────

function getNestedValue(obj: Record<string, unknown>, key: string): unknown {
    const parts = key.split('.');
    let current: unknown = obj;
    for (const part of parts) {
        if (current === null || typeof current !== 'object') return undefined;
        current = (current as Record<string, unknown>)[part];
    }
    return current;
}

// ─── Load a raw DHF markdown file (for editing in the workbench) ─────────────

export function loadDhfMarkdownFile(filePath: string): {
    content: string;
    frontmatter: Record<string, unknown>;
    body: string;
} | null {
    try {
        if (!existsSync(filePath)) return null;
        const content = readFileSync(filePath, 'utf-8');
        const { frontmatter, body } = parseFrontmatter(content);
        return { content, frontmatter, body };
    } catch {
        return null;
    }
}
