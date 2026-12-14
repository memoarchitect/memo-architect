// ─── memo-architect rules tailoring / rules tailor / new rule ──────────────────
//
// Writing rule policy and a project's own rules. The rule context, the writers
// and the tailoring record are MEMO Tools' engine; this file is the commands.
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import chalk from 'chalk';
import {
    bulkDecisions, checkNewRule, checkRulePolicy, commitSource, dryRunRule, insertRule, insertRulePolicy,
    loadRulesContext, renderRulePolicy, resolveClauseReference, resolveStandardReference, rulesSelectedBy,
    selectedOutlineSource, tailoringRecord, type NewRuleRequest, type RulePolicyRequest,
} from '../../engine/index.js';

const RULE_OBLIGATIONS = ['required', 'recommended', 'bestPractice'];

// ─── memo-architect rules tailoring ────────────────────────────────────────────────────
//
// The record of every rule this project's policies switched off, downgraded or
// replaced, with who decided and why. A user may tailor any rule; what the
// project owes is this record, and it belongs in the DHF.

export async function rulesTailoringCommand(
    projectDir?: string,
    options?: { format?: 'text' | 'json' | 'markdown' },
): Promise<void> {
    const { effectiveRules, ruleDiagnostics } = await loadRulesContext(projectDir);
    const entries = tailoringRecord(effectiveRules);
    const decisions = bulkDecisions(entries);
    const describe = (d: { selection: { standard?: string; category?: string } }) =>
        d.selection.standard ? `every rule of the standard ${d.selection.standard}` : `every rule on the layer ${d.selection.category}`;
    // A policy whose target is not in the project's rule set changes nothing,
    // but the decision it states is still the project's record.
    const inert = ruleDiagnostics.filter(d => d.code === 'missing-target');
    const format = options?.format ?? 'text';

    if (format === 'json') {
        console.log(JSON.stringify({ tailored: entries, total: entries.length, decisions, inertPolicies: inert }, null, 2));
        return;
    }

    if (format === 'markdown') {
        console.log('# Rule tailoring record\n');
        if (entries.length === 0) console.log('No rule has been switched off, downgraded or replaced.');
        if (decisions.length > 0) {
            console.log('## Decisions that reached several rules\n');
            for (const d of decisions) {
                console.log(`### ${d.policy}: ${describe(d)}\n`);
                console.log(`- ${d.disposition ?? 'enabled'}${d.severityOverride ? `, severity ${d.severityOverride}` : ''} (${d.level}, ${d.source}): ${d.rationaleText ?? '*no rationale*'}`);
                console.log(`- Authority: ${d.authority ?? '*none*'}; approval: ${d.approvalReference ?? '*none*'}`);
                console.log(`- Reached ${d.ruleIds.length} rule(s): ${d.ruleIds.join(', ')}\n`);
            }
            console.log('## Rules\n');
        }
        for (const entry of entries) {
            console.log(`## ${entry.ruleId} ${entry.ruleType}${entry.domain === 'medicalDevice' ? ' (medical device)' : ''}\n`);
            console.log(`- Disposition: ${entry.disposition}${entry.activeRuleId ? ` → ${entry.activeRuleId}` : ''}`);
            console.log(`- Severity: ${entry.declaredSeverity} → ${entry.effectiveSeverity}`);
            for (const change of entry.changes) {
                console.log(`- ${change.policy} (${change.level}, ${change.source}): ${change.rationaleText ?? '*no rationale*'}`);
                console.log(`  - Authority: ${change.authority ?? '*none*'}; approval: ${change.approvalReference ?? '*none*'}`
                    + `${change.approvedBy ? `; approved by ${change.approvedBy}` : ''}${change.approvedOn ? ` on ${change.approvedOn}` : ''}`);
            }
            if (entry.gaps.length > 0) console.log(`- **Record incomplete:** ${entry.gaps.join(', ')}`);
            console.log();
        }
        if (inert.length > 0) {
            console.log('## Policies that target a rule outside the project\'s rule set\n');
            for (const d of inert) console.log(`- ${d.policy}: ${d.message}`);
        }
        return;
    }

    console.log(chalk.bold('\n📝 Rule tailoring record\n'));
    if (entries.length === 0) {
        console.log(chalk.gray('  No rule has been switched off, downgraded or replaced.\n'));
    }
    for (const d of decisions) {
        console.log(`  ${chalk.bold(d.policy)} — ${chalk.yellow(`${d.disposition ?? 'enabled'}${d.severityOverride ? ` at ${d.severityOverride}` : ''} ${describe(d)}`)}`);
        console.log(chalk.gray(`    ${d.rationaleText ?? 'no rationale'}`));
        console.log(chalk.gray(`    authority: ${d.authority ?? 'none'}; approval: ${d.approvalReference ?? 'none'}`));
        console.log(chalk.gray(`    reached ${d.ruleIds.length} rule(s): ${d.ruleIds.join(', ')}`));
    }
    if (decisions.length > 0) console.log();
    for (const entry of entries) {
        const medical = entry.domain === 'medicalDevice' ? chalk.magenta(' [medical device]') : '';
        const state = entry.disposition === 'enabled'
            ? `severity ${entry.declaredSeverity} → ${entry.effectiveSeverity}`
            : entry.disposition === 'replaced' ? `replaced by ${entry.activeRuleId}` : 'disabled';
        console.log(`  ${chalk.white(entry.ruleId)} ${entry.ruleType}${medical} — ${chalk.yellow(state)}`);
        for (const change of entry.changes) {
            console.log(chalk.gray(`    ${change.policy} (${change.level}): ${change.rationaleText ?? 'no rationale'}`));
            console.log(chalk.gray(`    authority: ${change.authority ?? 'none'}; approval: ${change.approvalReference ?? 'none'}`
                + `${change.approvedBy ? `; approved by ${change.approvedBy}` : ''}${change.approvedOn ? ` on ${change.approvedOn}` : ''}`));
        }
        if (entry.gaps.length > 0) console.log(chalk.yellow(`    record incomplete: ${entry.gaps.join(', ')}`));
    }
    if (entries.length > 0) console.log(chalk.gray(`\n  ${entries.length} rule(s) tailored.\n`));
    if (inert.length > 0) {
        console.log(chalk.bold('  Policies that target a rule outside this project\'s rule set (they change nothing)\n'));
        for (const d of inert) console.log(chalk.gray(`    ${d.policy}: ${d.message}`));
        console.log();
    }
}


// ─── memo-architect new rule ──────────────────────────────────────────────────────────
//
// Write a rule of the project's own. It is checked, its effect on the model as
// it stands is shown, and it is written through the same compile-before-commit
// path every authoring write takes, so a rule the compiler rejects never
// reaches the file. `--dry-run` stops after the preview.

export interface RulesNewOptions {
    id?: string;
    type?: string;
    appliesTo?: string;
    predicate?: string;
    severity?: string;
    rationale?: string;
    enforces?: string[];
    file?: string;
    tailoring?: string;
    obligation?: string;
    dryRun?: boolean;
}

export async function rulesNewCommand(projectDir: string | undefined, options: RulesNewOptions): Promise<void> {
    const missing = (['id', 'type', 'appliesTo', 'predicate', 'rationale', 'file'] as const).filter(key => !options[key]);
    if (missing.length > 0) {
        console.error(chalk.red(`❌ Missing: ${missing.map(m => `--${m.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}`).join(', ')}`));
        process.exit(1);
    }
    if (options.obligation && !RULE_OBLIGATIONS.includes(options.obligation)) {
        console.error(chalk.red(`❌ --obligation expects one of ${RULE_OBLIGATIONS.join(', ')}, got "${options.obligation}".`));
        process.exit(1);
    }
    const { projectRoot, config, constraints, model, ontologyRegistries, clauseFacts } = await loadRulesContext(projectDir);

    const enforces: string[] = [];
    for (const text of options.enforces ?? []) {
        const clause = resolveClauseReference(clauseFacts, text);
        if (!clause) {
            console.error(chalk.red(`❌ "${text}" names no single clause. Use the qualified name, or "<standard> §<number>" such as "62304 §5.2".`));
            process.exit(1);
        }
        enforces.push(clause.qualifiedName);
    }
    const request: NewRuleRequest = {
        id: options.id!, typeName: options.type!, appliesTo: options.appliesTo!,
        predicateExpression: options.predicate!, severity: (options.severity ?? (options.obligation === 'required' ? 'error' : options.obligation === 'bestPractice' ? 'info' : 'warning')) as NewRuleRequest['severity'],
        rationaleText: options.rationale!, file: options.file!,
        ...(options.obligation ? { obligation: options.obligation as NewRuleRequest['obligation'] } : {}),
        ...(options.tailoring ? { tailoring: options.tailoring as NewRuleRequest['tailoring'] } : {}),
        ...(enforces.length > 0 ? { enforces } : {}),
    };

    const kindRegistry = ontologyRegistries?.kindRegistry;
    const refusal = checkNewRule(request, {
        existingIds: new Set(constraints.map(c => c.id)),
        existingTypeNames: new Set(constraints.map(c => c.typeName).filter((n): n is string => Boolean(n))),
        kindNames: kindRegistry ? new Set(kindRegistry.kindNames()) : undefined,
        clauses: clauseFacts,
    });
    if (refusal) {
        console.error(chalk.red(`❌ [${refusal.code}] ${refusal.message}`));
        process.exit(1);
    }

    if (model) {
        const result = dryRunRule(request, model, kindRegistry);
        console.log(chalk.bold(`\nDry run: ${request.id} would flag ${result.flagged.length} of ${result.subjects} ${request.appliesTo}`));
        for (const element of result.flagged.slice(0, 20)) {
            console.log(`  ${chalk.yellow('⚠')} ${element.elementKind} ${element.elementName || element.elementId}`);
        }
        if (result.flagged.length > 20) console.log(chalk.gray(`  … and ${result.flagged.length - 20} more`));
        console.log();
    }
    if (options.dryRun) return;

    const relativePath = request.file.replaceAll('\\', '/');
    const filePath = resolve(projectRoot, relativePath);
    if (!existsSync(filePath)) {
        // A methodology runs the rules of the packages it includes, so a rule in a
        // package nothing includes is written and never runs. Put it in one the project has.
        console.error(chalk.red(
            `❌ ${relativePath} does not exist. Write the rule into a file of a package the project already includes; `
            + 'a methodology only runs the rules of the packages it includes.'));
        process.exit(1);
    }
    const updated = insertRule(readFileSync(filePath, 'utf8'), request);
    if (updated === undefined) {
        console.error(chalk.red(`❌ ${relativePath} declares no package to put the rule in; nothing was written.`));
        process.exit(1);
    }
    const committed = await commitSource(filePath, relativePath, updated, selectedOutlineSource(projectRoot, config));
    if (!committed.success) {
        console.error(chalk.red(`❌ ${committed.error}`));
        process.exit(1);
    }
    console.log(chalk.green(`✅ Wrote ${request.id} (${request.typeName}) to ${relativePath}`));
}


// ─── memo-architect rules tailor ───────────────────────────────────────────────────────
//
// Switch off, or change the severity of, a rule, every rule that enforces a
// clause of a standard, or every rule on a layer: one `RulePolicy`, so one
// decision with one rationale and one approval in the tailoring record. It goes
// through the checks and the writer Architect uses, and through the
// compile-before-commit write, so a policy the compiler rejects never reaches
// the file. `--dry-run` shows the rules the policy reaches and stops.

export interface RulesTailorOptions {
    rule?: string;
    standard?: string;
    category?: string;
    disable?: boolean;
    severity?: string;
    replaceWith?: string;
    rationale?: string;
    authority?: string;
    approval?: string;
    file?: string;
    dryRun?: boolean;
}

export async function rulesTailorCommand(projectDir: string | undefined, options: RulesTailorOptions): Promise<void> {
    const fail = (message: string): never => { console.error(chalk.red(`❌ ${message}`)); process.exit(1); };
    const given = [options.rule, options.standard, options.category].filter(Boolean);
    if (given.length !== 1) fail('Name exactly one of --rule, --standard and --category.');
    if (!options.disable && !options.severity && !options.replaceWith) {
        fail('State the decision: --disable, --severity <error|warning|info>, or --replace-with <rule> (one rule only).');
    }
    if (options.severity && !['error', 'warning', 'info'].includes(options.severity)) fail('--severity expects error, warning or info.');
    if (!options.dryRun && !options.file) fail('Missing --file: the project binding or methodology source to write the policy into.');

    const { projectRoot, config, effectiveRules, clauseFacts } = await loadRulesContext(projectDir);

    const request: RulePolicyRequest = {
        disposition: options.replaceWith ? 'replaced' : options.disable ? 'disabled' : 'enabled',
        rationaleText: options.rationale ?? '',
        ...(options.severity ? { severityOverride: options.severity as 'error' | 'warning' | 'info' } : {}),
        ...(options.replaceWith ? { replacementRuleType: options.replaceWith } : {}),
        ...(options.authority ? { authority: options.authority } : {}),
        ...(options.approval ? { approvalReference: options.approval } : {}),
    };
    if (options.rule) {
        // A rule is named by its `constraint def` or by its id.
        const target = effectiveRules.find(r => r.sourceRuleType === options.rule || r.sourceRuleId === options.rule);
        request.targetRuleType = target?.sourceRuleType ?? options.rule;
    } else if (options.standard) {
        if (clauseFacts.length === 0) {
            fail('A standard is selected by the clauses its rules enforce, which only a compiler that builds the model can read. '
                + 'Select the compiler (--toolchain.compiler, or the compiler setting), or name rules one at a time.');
        }
        const standard = resolveStandardReference(clauseFacts, options.standard);
        if (!standard) fail(`"${options.standard}" names no single standard of the model. Use its designation, such as "ISO 14971", or its qualified name.`);
        request.targetStandard = standard;
    } else {
        request.targetCategory = options.category;
    }

    const refusal = checkRulePolicy(request, effectiveRules);
    if (refusal) fail(`[${refusal.code}] ${refusal.message}`);

    const reached = request.targetRuleType
        ? effectiveRules.filter(r => r.sourceRuleType === request.targetRuleType)
        : rulesSelectedBy(effectiveRules, request);
    const left = reached.filter(r => r.tailoring === 'invariant' && request.disposition !== 'enabled');
    const changed = reached.filter(r => !left.includes(r));
    console.log(chalk.bold(`\n${request.disposition === 'disabled' ? 'Disables' : request.disposition === 'replaced' ? 'Replaces' : 'Changes the severity of'} ${changed.length} rule(s):`));
    for (const r of changed) {
        const medical = r.domain === 'medicalDevice' ? chalk.magenta(' [medical device]') : '';
        console.log(`  ${r.sourceRuleId} ${r.sourceRuleType}${medical}`);
    }
    if (left.length > 0) {
        console.log(chalk.yellow(`  ${left.length} invariant rule(s) in the selection keep running: ${left.map(r => r.sourceRuleId).join(', ')}`));
    }
    if (changed.some(r => r.domain === 'medicalDevice') && request.disposition !== 'enabled'
        && !(request.authority && request.approvalReference)) {
        console.log(chalk.yellow('  A medical-device rule\'s record also needs --authority and --approval; the tailoring record will report it incomplete.'));
    }
    console.log();
    if (options.dryRun) return;

    const relativePath = options.file!.replaceAll('\\', '/');
    const filePath = resolve(projectRoot, relativePath);
    if (!existsSync(filePath)) fail(`${relativePath} does not exist.`);
    const updated = insertRulePolicy(readFileSync(filePath, 'utf8'), renderRulePolicy(request));
    if (updated === undefined) fail(`${relativePath} declares no ModelMethodBinding or MethodologyDefinition to attach the policy to; nothing was written.`);
    const committed = await commitSource(filePath, relativePath, updated!, selectedOutlineSource(projectRoot, config));
    if (!committed.success) fail(committed.error ?? 'The compiler rejected the policy; nothing was written.');
    console.log(chalk.green(`✅ Wrote the policy to ${relativePath}`));
}
