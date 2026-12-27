import { readFileSync, writeFileSync } from 'node:fs';

const checkOnly = process.argv.includes('--check');
const version = readFileSync('VERSION', 'utf8').trim();
if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('VERSION must contain a semantic version.');
const changes = [];
const replace = (path, pattern, replacement) => {
  const before = readFileSync(path, 'utf8');
  const after = before.replace(pattern, replacement);
  if (after === before && !pattern.test(before)) throw new Error(`${path}: version marker not found`);
  if (after !== before) changes.push({ path, after });
};
// A second marker in a file that is already changed.
const replaceAgain = (path, pattern, replacement) => {
  const known = changes.find(change => change.path === path);
  if (known) known.after = known.after.replace(pattern, replacement);
  else replace(path, pattern, replacement);
};
replace('package.json', /^(  "version": ")[^"]+(",)$/m, `$1${version}$2`);
replace('pyproject.toml', /^(version = ")[^"]+("$)/m, `$1${version}$2`);
replace('README.md', /memo-architect \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g, `memo-architect ${version}`);
// The README names this release and the exact ontology and tools it installs.
const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
const readme = changes.find(({ path }) => path === 'README.md')?.after ?? readFileSync('README.md', 'utf8');
const stamped = readme
  .replace(/\*\*\S+ Stable Release/, `**${version} Stable Release`)
  .replace(/@memoarchitect\/(ontology|tools)@\d+\.\d+\.\d+/g, (_, name) => `@memoarchitect/${name}@${dependencies[`@memoarchitect/${name}`]}`);
if (stamped !== readFileSync('README.md', 'utf8')) {
  const known = changes.find(({ path }) => path === 'README.md');
  if (known) known.after = stamped;
  else changes.push({ path: 'README.md', after: stamped });
}
replace('docs/src/index.md', /Version \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?</, `Version ${version}<`);
// The user guide names the release a user should pin.
replaceAgain('docs/src/index.md', /\(currently \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?\)/, `(currently ${version})`);
replace('docs/src/getting-started/installation.md', /\(Version \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)? at the time of writing\.\)/, `(Version ${version} at the time of writing.)`);
if (checkOnly && changes.length) {
  console.error(`VERSION ${version} is not synchronized to: ${changes.map(({ path }) => path).join(', ')}`);
  process.exit(1);
}
for (const { path, after } of changes) writeFileSync(path, after);
console.log(checkOnly ? `VERSION ${version} is synchronized.` : `Synchronized product files to VERSION ${version}.`);
