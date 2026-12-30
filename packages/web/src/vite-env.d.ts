/// <reference types="vite/client" />

/** Every DHF template of the installed ontology as markdown, by id ("iso-14971/rmp"): `dhf-templates.plugin.ts`. */
declare module 'virtual:memo-dhf-templates' {
    const templates: Record<string, string>;
    export default templates;
}
