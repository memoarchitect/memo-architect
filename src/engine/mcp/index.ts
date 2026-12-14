// ─── MCP Module ──────────────────────────────────────────────────────────────
//
// Model Context Protocol server exposing the MEMO model to AI coding tools
// (Cursor, Claude Code, Windsurf), served over stdio, and the AI coding tools' connection to it.
// ─────────────────────────────────────────────────────────────────────────────

export * from './server.js';
export * from './tools.js';
export * from './model-loader.js';
export * from './clients.js';
export * from './architect-address.js';
export * from './prompts-and-resources.js';
