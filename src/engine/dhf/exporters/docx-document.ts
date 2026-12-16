// ─── The Word document built from a DHF document ─────────────────────────────
//
// A real .docx (Office Open XML, a zip), written with the `docx` package:
//   - 2-column framed running header on every page: organization logo (from common doc settings) on the left,
//     `<DocumentNumber> Rev <Revision> : <Title>` (or custom headerText) on the right.
//   - Styled headings, bordered tables with shaded repeating header rows, lists, TOC field, and embedded PNGs.
//   - 3-column running footer on every page: confidentiality notice (left), "Page X of Y" (center), and
//     uncontrolled-when-printed notice (right).
//
// Nothing here touches the filesystem or Node's Buffer, so the same document is built in the CLI
// (`docx-exporter.ts`) and in the browser (Architect's Word download).
// ─────────────────────────────────────────────────────────────────────────────

import {
    AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph,
    ShadingType, Table, TableCell, TableOfContents, TableRow, TextRun, VerticalAlign, WidthType, type ParagraphChild,
} from 'docx';
import type { DhfBlock, DhfDocument, DhfDocumentStyle, DhfFrontmatter, DhfInline, DhfLogoImage, DhfTable } from '../document-ir.js';

/** The document as a Blob, for a browser download. */
export function docxToBlob(doc: DhfDocument): Promise<Blob> {
    return Packer.toBlob(buildDocxDocument(doc));
}

/** The document as bytes, for a file. */
export function docxToBytes(doc: DhfDocument): Promise<Uint8Array> {
    return Packer.toBuffer(buildDocxDocument(doc));
}

function base64ToBytes(base64: string): Uint8Array {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}

/** The widest a picture may be on the page: US Letter less 1in margins, 6.5in at 96 dpi. */
export const WORD_TEXT_WIDTH_PX = 624;

/**
 * A picture's size on the page: its own, shrunk to fit the text width, never enlarged. The PNG is drawn at twice the
 * size it is shown at, so its pixels are halved to the size it was drawn at.
 */
export function fitToPage(width: number, height: number, max = WORD_TEXT_WIDTH_PX): { width: number; height: number } {
    const natural = { width: Math.max(1, Math.round(width / 2)), height: Math.max(1, Math.round(height / 2)) };
    if (natural.width <= max) return natural;
    return { width: max, height: Math.max(1, Math.round(natural.height * max / natural.width)) };
}

export const DEFAULT_DOCUMENT_STYLE: Required<DhfDocumentStyle> = {
    fontFamily: 'Arial',
    headingColor: '2E5B88',
    tableHeaderFill: 'C8C8C8',
    tableBorderColor: '4B5563',
    chromeBorderColor: 'D1D5DB',
};

const BODY_INK = '111827';
const MUTED = '4B5563';
const BADGE_COLOR: Record<string, string> = { success: '059669', warning: 'D97706', error: 'DC2626', info: '2563EB', neutral: '374151' };
const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;
const NO_BORDERS = { top: NO_BORDER, bottom: NO_BORDER, left: NO_BORDER, right: NO_BORDER } as const;

function stripHash(hex: string | undefined, fallback: string): string {
    const clean = (hex ?? '').replace(/^#/, '').trim();
    return /^[0-9A-Fa-f]{6}$/.test(clean) ? clean.toUpperCase() : fallback;
}

function resolveStyle(style?: DhfDocumentStyle): Required<DhfDocumentStyle> {
    return {
        fontFamily: style?.fontFamily?.trim() || DEFAULT_DOCUMENT_STYLE.fontFamily,
        headingColor: stripHash(style?.headingColor, DEFAULT_DOCUMENT_STYLE.headingColor),
        tableHeaderFill: stripHash(style?.tableHeaderFill, DEFAULT_DOCUMENT_STYLE.tableHeaderFill),
        tableBorderColor: stripHash(style?.tableBorderColor, DEFAULT_DOCUMENT_STYLE.tableBorderColor),
        chromeBorderColor: stripHash(style?.chromeBorderColor, DEFAULT_DOCUMENT_STYLE.chromeBorderColor),
    };
}

/** Controlled document header banner text: `<ID> Rev <Rev> : <Title>`. */
export function formatHeaderBanner(frontmatter: DhfFrontmatter): string {
    if (frontmatter.headerText?.trim()) return frontmatter.headerText.trim();
    const id = frontmatter.documentNumber?.trim() || frontmatter.documentId?.trim();
    const rev = frontmatter.revision?.trim() || frontmatter.version?.trim();
    const prefix = [id, rev ? `Rev ${rev}` : undefined].filter(Boolean).join(' ');
    return prefix ? `${prefix} : ${frontmatter.title}` : frontmatter.title;
}

function logoImageRun(img: DhfLogoImage, maxHeightPx: number, maxWidthPx = 220): ImageRun {
    const scale = Math.min(1, maxHeightPx / Math.max(1, img.height), maxWidthPx / Math.max(1, img.width));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    return new ImageRun({
        type: img.mime === 'image/jpeg' ? 'jpg' : 'png',
        data: base64ToBytes(img.base64),
        transformation: { width, height },
        altText: { name: 'Logo', title: 'Logo', description: 'Organization logo' },
    });
}

function chromeRuns(templateText: string, font: string, size = 20, color = BODY_INK): ParagraphChild[] {
    const out: ParagraphChild[] = [];
    const tokens = templateText.split(/(\{\{page\}\}|\{\{pages\}\})/g);
    for (const token of tokens) {
        if (token === '{{page}}') {
            out.push(new TextRun({ children: [PageNumber.CURRENT], font, size, color }));
        } else if (token === '{{pages}}') {
            out.push(new TextRun({ children: [PageNumber.TOTAL_PAGES], font, size, color }));
        } else if (token) {
            const formatted = token.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
            for (const part of formatted) {
                if (!part) continue;
                if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
                    out.push(new TextRun({ text: part.slice(2, -2), bold: true, font, size, color }));
                } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
                    out.push(new TextRun({ text: part.slice(1, -1), italics: true, font, size, color }));
                } else {
                    out.push(new TextRun({ text: part, font, size, color }));
                }
            }
        }
    }
    return out;
}

function buildRunningHeader(frontmatter: DhfFrontmatter, style: Required<DhfDocumentStyle>): Header {
    const headerLogo = frontmatter.compactLogo ?? frontmatter.logo;
    const border = { style: BorderStyle.SINGLE, size: 4, color: style.chromeBorderColor };
    const cellBorders = { top: border, bottom: border, left: border, right: border };
    const banner = formatHeaderBanner(frontmatter);

    const leftCell = new TableCell({
        width: { size: 28, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        borders: cellBorders,
        margins: { top: 80, bottom: 80, left: 100, right: 100 },
        children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: headerLogo
                ? [logoImageRun(headerLogo, 44, 140)]
                : [new TextRun({ text: frontmatter.organization?.trim() || 'MEMO', bold: true, font: style.fontFamily, size: 22, color: style.headingColor })],
        })],
    });

    const rightCell = new TableCell({
        width: { size: 72, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        borders: cellBorders,
        margins: { top: 80, bottom: 80, left: 140, right: 140 },
        children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: chromeRuns(banner, style.fontFamily, 21, BODY_INK),
        })],
    });

    return new Header({
        children: [
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [new TableRow({ children: [leftCell, rightCell] })],
            }),
            new Paragraph({ spacing: { after: 120 }, children: [] }),
        ],
    });
}

function buildRunningFooter(frontmatter: DhfFrontmatter, style: Required<DhfDocumentStyle>): Footer {
    const org = frontmatter.organization || 'the organization';
    const confidentiality = frontmatter.confidentialityNotice?.trim()
        || `This document and all information contained herein is the sole property of ${org}. Any reproduction in whole or in part without written permission is prohibited.`;
    const uncontrolled = frontmatter.uncontrolledNotice?.trim()
        || 'This document is UNCONTROLLED in printed form.';

    const leftCell = new TableCell({
        width: { size: 38, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        borders: NO_BORDERS,
        margins: { top: 60, bottom: 0, left: 0, right: 80 },
        children: [
            new Paragraph({
                spacing: { after: 20 },
                children: [new TextRun({ text: 'SENSITIVE AND CONFIDENTIAL', bold: true, font: style.fontFamily, size: 14, color: BODY_INK })],
            }),
            new Paragraph({
                children: [new TextRun({ text: confidentiality, font: style.fontFamily, size: 13, color: MUTED })],
            }),
        ],
    });

    const centerCell = new TableCell({
        width: { size: 24, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        borders: NO_BORDERS,
        margins: { top: 60, bottom: 0, left: 40, right: 40 },
        children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: frontmatter.footerText?.trim()
                ? chromeRuns(frontmatter.footerText.trim(), style.fontFamily, 18, BODY_INK)
                : [new TextRun({ children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES], font: style.fontFamily, size: 19, color: BODY_INK })],
        })],
    });

    const rightCell = new TableCell({
        width: { size: 38, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        borders: NO_BORDERS,
        margins: { top: 60, bottom: 0, left: 80, right: 0 },
        children: [new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [new TextRun({ text: uncontrolled, font: style.fontFamily, size: 18, color: BODY_INK })],
        })],
    });

    return new Footer({
        children: [
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: NO_BORDERS,
                rows: [new TableRow({ children: [leftCell, centerCell, rightCell] })],
            }),
        ],
    });
}

export function buildDocxDocument(doc: DhfDocument): Document {
    const { frontmatter, sections } = doc;
    const style = resolveStyle(frontmatter.style);
    const children: (Paragraph | Table | TableOfContents)[] = [];

    // Document metadata summary when authors/date/standards are present and not already rendered by a template control header.
    const metaRows: string[][] = [];
    if (frontmatter.documentNumber) metaRows.push(['Document ID', frontmatter.documentNumber]);
    if (frontmatter.revision || frontmatter.version) metaRows.push(['Revision', frontmatter.revision ?? frontmatter.version ?? '']);
    if (frontmatter.authors && frontmatter.authors.length > 0) metaRows.push(['Author', frontmatter.authors.join(', ')]);
    if (frontmatter.releaseDate) metaRows.push(['Release Date', frontmatter.releaseDate]);
    if (frontmatter.standards && frontmatter.standards.length > 0) metaRows.push(['Standards', frontmatter.standards.join(', ')]);

    const firstSectionHasMeta = sections[0]?.blocks.some(b => b.type === 'table');
    if (metaRows.length > 0 && !firstSectionHasMeta) {
        children.push(table(['Field', 'Value'], metaRows, style));
        children.push(new Paragraph({ spacing: { after: 120 }, children: [] }));
    }

    for (const section of sections) {
        if (section.title) {
            children.push(new Paragraph({
                heading: HeadingLevel.HEADING_1,
                spacing: { before: 240, after: 80 },
                children: [new TextRun({ text: section.title, bold: true, font: style.fontFamily, size: 28, color: style.headingColor })],
            }));
        }
        for (const block of section.blocks) children.push(...renderBlock(block, style));
    }

    if (frontmatter.approvers && frontmatter.approvers.length > 0) {
        children.push(new Paragraph({
            heading: HeadingLevel.HEADING_1,
            spacing: { before: 240, after: 80 },
            children: [new TextRun({ text: 'Approvals', bold: true, font: style.fontFamily, size: 28, color: style.headingColor })],
        }));
        children.push(table(['Name', 'Role', 'Date', 'Signature'],
            frontmatter.approvers.map(a => [a.name, a.role, a.date || '________', '________________']), style));
    }

    return new Document({
        creator: frontmatter.authors?.[0] || 'MEMO Architect',
        title: frontmatter.title,
        features: { updateFields: true },
        styles: {
            default: {
                document: { run: { font: style.fontFamily, size: 21, color: BODY_INK } },
            },
        },
        sections: [{
            properties: {
                page: {
                    size: { width: 12240, height: 15840 },
                    margin: { top: 1440, right: 1080, bottom: 1440, left: 1080, header: 540, footer: 540 },
                },
            },
            headers: { default: buildRunningHeader(frontmatter, style) },
            footers: { default: buildRunningFooter(frontmatter, style) },
            children,
        }],
    });
}

function runs(inlines: DhfInline[], style: Required<DhfDocumentStyle>, boldOverride?: boolean): ParagraphChild[] {
    return inlines.map(inline => {
        if (inline.type === 'xref') return new TextRun({ text: inline.label, bold: true, font: style.fontFamily, size: 20 });
        if (inline.type === 'badge') return new TextRun({ text: inline.label, bold: true, font: style.fontFamily, size: 20, color: BADGE_COLOR[inline.variant] });
        return new TextRun({
            text: inline.value,
            font: inline.code ? 'Courier New' : style.fontFamily,
            size: inline.code ? 19 : 20,
            bold: boldOverride ?? inline.bold,
            italics: inline.italic,
            underline: inline.change === 'added' ? {} : undefined,
            color: inline.change === 'added' ? '166534' : inline.change === 'removed' ? '991B1B' : BODY_INK,
            strike: inline.change === 'removed',
        });
    });
}

function gridBorders(color: string) {
    const edge = { style: BorderStyle.SINGLE, size: 4, color };
    return { top: edge, bottom: edge, left: edge, right: edge };
}

function table(headers: string[] | undefined, rows: string[][], style: Required<DhfDocumentStyle>): Table {
    const borders = gridBorders(style.tableBorderColor);
    const cell = (text: string, header: boolean) => new TableCell({
        borders,
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 70, bottom: 70, left: 110, right: 110 },
        shading: header ? { type: ShadingType.CLEAR, fill: style.tableHeaderFill, color: 'auto' } : undefined,
        children: [new Paragraph({
            alignment: header ? AlignmentType.CENTER : AlignmentType.LEFT,
            children: [new TextRun({ text, bold: header, font: style.fontFamily, size: 20, color: BODY_INK })],
        })],
    });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            ...(headers ? [new TableRow({ tableHeader: true, children: headers.map(h => cell(h, true)) })] : []),
            ...rows.map(r => new TableRow({ cantSplit: true, children: r.map(c => cell(c, false)) })),
        ],
    });
}

function inlineTable(t: DhfTable, style: Required<DhfDocumentStyle>): Table {
    const borders = gridBorders(style.tableBorderColor);
    const cell = (inlines: DhfInline[], header: boolean) => new TableCell({
        borders,
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 70, bottom: 70, left: 110, right: 110 },
        shading: header ? { type: ShadingType.CLEAR, fill: style.tableHeaderFill, color: 'auto' } : undefined,
        children: [new Paragraph({
            alignment: header ? AlignmentType.CENTER : AlignmentType.LEFT,
            children: runs(inlines, style, header ? true : undefined),
        })],
    });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
            ...(t.headers.length > 0 ? [new TableRow({ tableHeader: true, children: t.headers.map(h => cell(h.content, true)) })] : []),
            ...t.rows.map(r => new TableRow({ cantSplit: true, children: r.cells.map(c => cell(c.content, !!c.header)) })),
        ],
    });
}

// The section title is Heading 1; blocks inside a section start at level 3 (markdown ###),
// so level 3 is Heading 2 and level 4 Heading 3 — no skipped levels in Word's outline.
const HEADINGS = [HeadingLevel.HEADING_2, HeadingLevel.HEADING_3] as const;

function renderBlock(block: DhfBlock, style: Required<DhfDocumentStyle>): (Paragraph | Table)[] {
    switch (block.type) {
        case 'heading': {
            const level = HEADINGS[Math.max(0, Math.min(block.level, 4) - 3)];
            const size = block.level <= 3 ? 24 : 22;
            return [new Paragraph({
                heading: level,
                spacing: { before: 180, after: 60 },
                children: [new TextRun({ text: block.text, bold: true, font: style.fontFamily, size, color: style.headingColor })],
            })];
        }
        case 'paragraph':
            return [new Paragraph({ spacing: { after: 120 }, children: runs(block.content, style) })];
        case 'table':
            return [inlineTable(block, style), new Paragraph({ spacing: { after: 100 }, children: [] })];
        case 'list':
            return block.items.map((item, i) => new Paragraph(block.ordered
                ? { indent: { left: 360, hanging: 360 }, spacing: { after: 60 }, children: [new TextRun({ text: `${i + 1}.\t`, font: style.fontFamily, size: 20 }), ...runs(item, style)] }
                : { bullet: { level: 0 }, spacing: { after: 60 }, children: runs(item, style) }));
        case 'badge':
            return [new Paragraph({ children: [new TextRun({ text: block.label, bold: true, font: style.fontFamily, size: 20, color: BADGE_COLOR[block.variant] })] })];
        case 'metric':
            return [new Paragraph({ children: [new TextRun({ text: `${block.label}: `, bold: true, font: style.fontFamily, size: 20 }), new TextRun({ text: `${block.value}${block.unit ? ` ${block.unit}` : ''}`, font: style.fontFamily, size: 20 })] })];
        case 'metric-group':
            return block.metrics.flatMap(m => renderBlock(m, style));
        case 'progress': {
            const pct = block.max > 0 ? Math.round((block.value / block.max) * 100) : 0;
            return [new Paragraph({ children: [new TextRun({ text: `${block.label}: `, bold: true, font: style.fontFamily, size: 20 }), new TextRun({ text: `${block.value}/${block.max} (${pct}%)`, font: style.fontFamily, size: 20 })] })];
        }
        case 'image': {
            if (!block.data) return [new Paragraph({ children: [new TextRun({ text: `[Diagram: ${block.alt} — ${block.src}]`, italics: true, font: style.fontFamily, size: 20 })] })];
            const size = fitToPage(block.data.width, block.data.height);
            return [new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 120, after: 120 },
                children: [new ImageRun({
                    type: 'png',
                    data: base64ToBytes(block.data.base64),
                    transformation: size,
                    altText: { name: block.alt, title: block.alt, description: block.alt },
                })],
            })];
        }
        case 'divider':
            return [new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: style.chromeBorderColor, space: 1 } }, children: [] })];
        default:
            return [];
    }
}
