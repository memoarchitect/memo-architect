// ─── memo anatomy generate ───────────────────────────────────────────────────
//
// Up to 1.1 this wrote the anatomy a project selected into its memo_packages
// folder. From 1.2 the anatomy package has every class, so there is nothing to
// generate; the command says what to do instead.
// ─────────────────────────────────────────────────────────────────────────────

import chalk from 'chalk';

export function anatomyGenerateCommand(): void {
    console.error(chalk.red('❌ Anatomy is no longer generated: the anatomy package has every class.'));
    console.error('  A project with generated anatomy: run `memo migrate-packages`. It uses the package instead and deletes what was generated.');
    console.error('  A new use of anatomy:             run `memo install @memoarchitect/extension-anatomy`, and import `memo_extension_anatomy_fma::*`.');
    console.error('  Only one organ system:            install its package instead, for example `@memoarchitect/extension-anatomy-cardiovascular`, and import `memo_extension_anatomy_cardiovascular::*`.');
    process.exitCode = 1;
}
