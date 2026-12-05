// The version of MEMO Architect itself, set at build time from its package.json (vite.config.ts). Absent in tests.

declare const __ARCHITECT_VERSION__: string | undefined;

export const ARCHITECT_VERSION: string | undefined = typeof __ARCHITECT_VERSION__ === 'string' ? __ARCHITECT_VERSION__ : undefined;
