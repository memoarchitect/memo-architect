// The browser-safe surface the web app reads: MEMO Tools' own, and Architect's.
// Keep it free of parser, filesystem, server and other Node-only dependencies.
export * from '@memoarchitect/tools/browser';

// How the writer states a relationship, so a page offers only what it would write in the form it expects.
export { notationFor, notationIsNameable, type RelationshipNotation } from '../server/sysml-notation.js';
export * from '../analysis/dsm.js';
export * from '../analysis/impact.js';
export * from '../analysis/interfaces-between.js';
export * from '../analysis/named-element.js';
export * from '../analysis/attack-surface.js';
export * from '../analysis/vulnerability-triage.js';
export * from '../analysis/vex.js';
export * from '../analysis/behavior-tree.js';
export * from '../analysis/behavior-tree-format.js';
export * from '../analysis/behavior-tree-xml.js';
export * from '../analysis/behavior-tree-import.js';
export * from '../analysis/spectra.js';
export { exchangesDocument } from '../analysis/spectra-document.js';
export { spectraFileName, spectraJson, spectraZip, SPECTRA_BASIS } from '../analysis/spectra-files.js';
export { spectraSysml } from '../analysis/spectra-sysml.js';
export { csvText, parseCsvText } from '../serializer/csv-text.js';
export * from '../analysis/security-items.js';
export * from '../analysis/interface-parts.js';
export * from '../analysis/port-counts.js';
export * from '../analysis/link-speeds.js';
export * from '../analysis/interfaces-document.js';
export * from '../analysis/port-reading.js';
export * from '../analysis/suspect-links.js';
export * from '../model/contract-changes.js';
export { readBook, type Book } from '../model/book-page.js';
// The model and its workspaces with the homes Architect adds, in place of MEMO Tools' own two types.
export { systemUse } from '../model/system-use.js';
export { homeOfView, type MemoModelDTO, type WorkspaceMembershipDTO } from '../model/system-home.js';
export * from '../analysis/where-used.js';
export { READ_ONLY_MESSAGES, isReadOnlyMessage } from '../server/mutation-domain.js';
export * from '../import/import-sources.js';
export * from '../import/recipes.js';
export * from '../import/column-mapper.js';
export type * from '../protocol/messages.js';
export type { DocumentAddRequest } from '../server/document-writer.js';
export type { ConditionSpec } from '../server/rule-writer.js';

// LLM types only. These modules reach for node:fs and fetch, but `export type`
// is erased at compile time, so nothing Node-only reaches the bundle.
export type { ChatMessage, ToolCall, LLMProviderName } from '../llm/llm-provider.js';
export type {
    ProposedChange,
    ProposedElementCreate,
    ProposedElementUpdate,
    ProposedRelationshipCreate,
    ProposedRelationshipDelete,
} from '../llm/chat-engine.js';
export type { LlmSettingsStatus, LlmSettingsOrigin } from '../llm/llm-settings.js';
export type { QueuedProposal } from '../llm/proposal-queue.js';
export type { AiClientCheck, AiClientId, AiClientStatus } from '../mcp/clients.js';

// A diagram referenced from a document: read, checked, resolved and described the same way everywhere.
export * from '../dhf/diagram-embed.js';

// The rows a document's query block selects: the preview shows what the export writes.
export * from '../dhf/query-rows.js';
export * from '../dhf/gql-engine.js';

// The list of documents a release's design history has, and where each is held.
export * from '../dhf/design-history.js';

// The Word document built from a DHF document (a real .docx; the `docx` package runs in a browser).
export { docxToBlob, buildDocxDocument, fitToPage, WORD_TEXT_WIDTH_PX } from '../dhf/exporters/docx-document.js';
export type {
    DhfDocument, DhfDocumentStyle, DhfBlock, DhfDocumentSection, DhfFrontmatter, DhfInline, DhfImage, DhfLogoImage, DhfCell, DhfRow,
} from '../dhf/document-ir.js';
export * from './diagram-creation.js';
