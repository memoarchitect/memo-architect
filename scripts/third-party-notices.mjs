// Write THIRD-PARTY-NOTICES.md: the work of others that this package contains, with each licence.
//
//     node scripts/third-party-notices.mjs    (part of `pnpm run build`)
//
// The browser app and the viewer are bundled, so their libraries are inside the package. The lists come from
// what is installed: a library added to BUNDLED brings its own dependencies with it.
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FILE = 'THIRD-PARTY-NOTICES.md';
/** The libraries that the browser app and the viewer import. */
const BUNDLED = [
    '@dagrejs/dagre', '@maxgraph/core', '@monaco-editor/react', '@xyflow/react', 'class-variance-authority', 'clsx', 'docx', 'elkjs',
    'fflate', 'html-to-image', 'jspdf', 'libavoid-js', 'monaco-editor', 'react', 'react-dom', 'react-router-dom', 'tailwind-merge', 'zustand',
];

const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
function locate(name, from) {
    for (let dir = from; ; dir = dirname(dir)) {
        const found = join(dir, 'node_modules', name);
        if (existsSync(join(found, 'package.json'))) return realpathSync(found);
        if (dirname(dir) === dir) return undefined;
    }
}

const packages = new Map();
function follow(name, from, required) {
    if (name.startsWith('@types/')) return;
    const dir = locate(name, from);
    if (!dir) { if (required) throw new Error(`${name} is not installed. Run pnpm install first.`); return; }
    const manifest = readJson(join(dir, 'package.json'));
    if (packages.has(manifest.name)) return;
    const text = readdirSync(dir).filter(file => /^(licen[cs]e|notice|copying|thirdpartynotices)(\.(md|txt))?$/i.test(file)).sort()
        .map(file => readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n').trim()).join('\n\n');
    packages.set(manifest.name, { ...manifest, text });
    for (const dependency of Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies })) follow(dependency, dir, false);
}
for (const name of BUNDLED) follow(name, process.cwd(), true);

const sorted = [...packages.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
const source = ({ repository, homepage, name }) => {
    const url = typeof repository === 'string' ? repository : repository?.url;
    const plain = url?.replace(/^git\+/, '').replace(/^git:/, 'https:').replace(/^git@github\.com:/, 'https://github.com/').replace(/\.git$/, '');
    if (plain?.startsWith('https://')) return plain;
    return plain && /^[\w.-]+\/[\w.-]+$/.test(plain) ? `https://github.com/${plain}` : homepage ?? `https://www.npmjs.com/package/${name}`;
};
// One text for the packages that carry the same one.
const texts = new Map();
for (const { name, text } of sorted) if (text) texts.set(text, [...(texts.get(text) ?? []), name]);
/** A fence longer than any the text has. */
const fence = text => '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(([run]) => run.length + 1)));

const content = `# Third-party notices

MEMO Architect is available under the MIT License (see \`LICENSE\`). It contains the work of other authors, listed here. That
work keeps its own license. Its authors do not endorse MEMO.

This file is written by \`scripts/third-party-notices.mjs\`.

## Adapted source code

| Source | Author | License | Used in |
|---|---|---|---|
| [EventCatalog visualiser](https://github.com/event-catalog/eventcatalog) | boyney123 | MIT | The flow walkthrough, and the animation and packing of diagram layouts |
| [Act](https://github.com/Rotorsoft/act-root) | Roger Torres | MIT | The token that moves along a connector |

The full notice is at the top of each adapted source file, and the license text is below.

## Libraries in the browser app and the viewer

They are included unmodified, apart from bundling. The source code of each version is at the link, and in the npm package of that
name and version. That is also where to get the source code of elkjs (EPL 2.0) and libavoid-js (LGPL 2.1 or later).

| Library | License | Source |
|---|---|---|
${sorted.map(item => `| ${item.name} | ${item.license} | ${source(item)} |`).join('\n')}

DOMPurify is used under the Apache License 2.0. Monaco Editor includes the **Codicons** icon font by Microsoft Corporation, under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), unmodified.

## License texts

### EventCatalog visualiser

Copyright (c) 2022-2026 boyney123. MIT License, as below.

### Act

Copyright (c) 2021 Roger Torres. MIT License, as below.

${[...texts].map(([text, names]) => `### ${names.join(', ')}\n\n${fence(text)}text\n${text}\n${fence(text)}`).join('\n\n')}
`;

const missing = sorted.filter(({ text }) => !text).map(({ name }) => name);
if (missing.length > 0) console.error(`These carry no license file, only its name: ${missing.join(', ')}`);
writeFileSync(FILE, content);
console.log(`${FILE}: ${sorted.length} libraries.`);
