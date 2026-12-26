import { DefaultDocumentScope } from '../dhf/DocumentScopeFields';
// ─── Settings ────────────────────────────────────────────────────────────────
//
// One place for the choices a person makes about how Architect shows the model, in sections down the
// left, the way an editor's settings are laid out. Nothing here is a new setting: each section hosts
// the control that used to sit in the top bar or above the explorer, and saves the way it always did
// (this person's `memo.user.yaml`, or the model's own settings file for the compiler).
// ─────────────────────────────────────────────────────────────────────────────

import { confirmDialog } from '../components/AppDialogs';
import { useEffect, useMemo, useState } from 'react';
import { useExplorerMode } from '../store/explorer-mode';
import { useModelStore, type DhfSettings } from '../store/model-store';
import { CompilerSettings } from '../components/CompilerSettings';
import { RoleSelector } from '../components/RoleSelector';
import { VersionSelector } from '../components/VersionSelector';
import { WorkspaceSelector } from '../components/WorkspaceSelector';
import { RulesEditor } from '../components/RulesEditor';
import { sendAiClientsCheck, sendAiClientsSet, sendOntologySelection } from '../store/ws-client';
import { jupyterAction, jupyterIsManaged, jupyterStatus, saveJupyterBin, type JupyterReport } from '../analysis/jupyter-client';
import type { AiClientCheck } from '@engine/browser';
import { modelPlaceholder, ORIGIN_LABEL, useLlmSettingsForm } from './LlmSettings';
import { EXPLORER_MODES, groupableAttributes } from '../lib/explorer-modes';
import { experimentalGrantedByCli, FEATURE_FLAGS, isFeatureEnabled } from '../config/feature-flags';
import { COLOR, FONT } from '../styles/tokens';
import { useSidePanel } from '../components/side-panel';
import { LogoField } from '../dhf/LogoField';
import {
    clearKindColorOverride, clearLayerColorOverride, resetAllColorOverrides,
    setKindColorOverride, setLayerColorOverride, useColorOverrides,
} from '../lib/color-overrides';
import { kindColor, layerColor } from '../lib/element-colors';

type SectionId = 'model' | 'rules' | 'methodology' | 'explorer' | 'colors' | 'features' | 'compiler' | 'documents' | 'assistant' | 'integrations';

/** The sections, grouped by what they act on: the model itself, the workbench around it, and what comes out of it. */
const SECTION_GROUPS: { label: string; sections: { id: SectionId; label: string; icon: string }[] }[] = [
    { label: 'The model', sections: [
        { id: 'model', label: 'Model', icon: '☰' },
        { id: 'methodology', label: 'Methodology', icon: '☑' },
        { id: 'rules', label: 'Rules', icon: '⚖' },
    ] },
    { label: 'Workbench', sections: [
        { id: 'compiler', label: 'Compiler', icon: '⚙' },
        { id: 'explorer', label: 'Explorer', icon: '▤' },
        { id: 'colors', label: 'Colors', icon: '◐' },
        { id: 'features', label: 'Features', icon: '✦' },
    ] },
    { label: 'Output and assistance', sections: [
        { id: 'documents', label: 'Documents', icon: '⊞' },
        { id: 'assistant', label: 'AI assistant', icon: '◉' },
        { id: 'integrations', label: 'Jupyter and AI tools', icon: '⇄' },
    ] },
];
const SECTIONS = SECTION_GROUPS.flatMap(group => group.sections);

/** A heading over a group of rows. */
function Group({ title, children }: { title?: string; children: React.ReactNode }) {
    return (
        <section style={{ marginBottom: 32 }}>
            {title && <h2 style={{ fontSize: 18, fontWeight: 600, color: COLOR.primary, margin: '0 0 8px' }}>{title}</h2>}
            {children}
        </section>
    );
}

/** One setting: its name and what it does on the left, its control on the right. */
function Row({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, padding: '16px 0', borderBottom: `1px solid ${COLOR.borderLight}` }}>
            <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: FONT.lg, fontWeight: 500, color: COLOR.primary }}>{title}</div>
                {hint && <div style={{ fontSize: FONT.md, color: COLOR.muted, marginTop: 2, lineHeight: 1.45 }}>{hint}</div>}
            </div>
            {children && <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>{children}</div>}
        </div>
    );
}

function Switch({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
    return (
        <button
            type="button" role="switch" aria-label={label} aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
            style={{
                width: 44, height: 26, borderRadius: 13, border: 0, padding: 3, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1,
                background: checked ? COLOR.accent : COLOR.border, display: 'flex', justifyContent: checked ? 'flex-end' : 'flex-start', transition: 'background 120ms',
            }}
        >
            <span style={{ width: 20, height: 20, borderRadius: 10, background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
        </button>
    );
}

const selectStyle: React.CSSProperties = { background: '#fff', color: COLOR.primary, border: `1px solid ${COLOR.border}`, borderRadius: 8, padding: '8px 12px', fontSize: FONT.md, minWidth: 200 };
const buttonStyle: React.CSSProperties = { padding: '8px 16px', border: `1px solid ${COLOR.border}`, borderRadius: 8, background: '#fff', color: COLOR.primary, fontSize: FONT.md, cursor: 'pointer' };
const inputStyle: React.CSSProperties = { ...selectStyle, minWidth: 280, boxSizing: 'border-box' };

function ModelSection() {
    return (
        <Group>
            <Row title="Version" hint="Show the working model, a release, or an unreleased ref (read only)."><VersionSelector tone="light" /></Row>
            <Row title="Workspace" hint="Show one system or the whole model. Saved for you only, in memo.user.yaml."><WorkspaceSelector tone="light" /></Row>
            <Row title="Role" hint="Show the viewpoints written for one stakeholder. Saved for you only."><RoleSelector tone="light" /></Row>
        </Group>
    );
}

/** The rules the project is checked against, with the means to tailor them: the editor itself, not a link to it. */
function RulesSection() {
    return (
        <Group>
            <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 16px', lineHeight: 1.45 }}>
                What this project is checked against, and the clause each rule enforces. You may switch off, downgrade or replace any rule; the record of who decided and why is kept.
            </p>
            <div style={{ border: `1px solid ${COLOR.border}`, borderRadius: 10, overflow: 'hidden' }}><RulesEditor /></div>
        </Group>
    );
}

/** The packages every project builds on; they cannot be turned off. */
const FOUNDATION_PACKAGES = ['@memoarchitect/ontology'];

const TYPE_LABEL: Record<string, string> = { ontology: 'Ontology', profile: 'Profile', extension: 'Extension', methodology: 'Methodology' };

/**
 * Which MEMO extensions and layers the model uses. Each installed package is a switch; a package's
 * layers are listed under it. Turning one off is saved the way the Ontology tab saves it, after
 * the same check for elements whose kinds the package defines.
 */
function MethodologySection() {
    const available = useModelStore(s => s.availableOntologies);
    const selected = useModelStore(s => s.selectedOntologies);
    const toggle = useModelStore(s => s.toggleOntologySelection);
    const check = useModelStore(s => s.saveOntologySelection);
    const methodology = useModelStore(s => s.methodology);
    const effective = methodology?.effective;
    const chosen = effective?.chain[effective.chain.length - 1];

    async function change(name: string, on: boolean) {
        toggle(name);
        const next = new Set(selected);
        if (on) next.add(name); else next.delete(name);
        if (!on) {
            // `check` reads the store after the toggle; keep the elements that depend on this package.
            const orphanedElements = (check().orphanedElements ?? []).filter(element => element.fromOntology === name);
            if (orphanedElements.length > 0 && !await confirmDialog({
                title: `Turn off ${name}?`,
                message: `${orphanedElements.length} element(s) use kinds that ${name} defines. They stay in the model but lose their kind.`,
                confirmLabel: 'Turn off',
            })) { toggle(name); return; }
        }
        sendOntologySelection([...next]);
    }

    if (available.length === 0) {
        return <Group><Row title="No packages found" hint="Architect has not loaded the project's ontology packages." /></Group>;
    }
    return (
        <Group>
            <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                The MEMO extensions and layers this model uses. Each layer is a group of element kinds, such as requirements, risk or architecture.
                {chosen ? ` Methodology: ${chosen.displayName ?? chosen.usageName}${chosen.version ? ` ${chosen.version}` : ''}.` : ''}
            </p>
            {available.map(pkg => {
                const foundation = FOUNDATION_PACKAGES.includes(pkg.name);
                const layers = pkg.layers.map(layer => `${layer.label} (${layer.kindCount})`).join(', ');
                return (
                    <Row key={pkg.name} title={`${pkg.name} ${pkg.version}`}
                        hint={[TYPE_LABEL[pkg.type] ?? pkg.type, pkg.extends ? `extends ${pkg.extends}` : '', pkg.description, layers ? `Layers: ${layers}` : ''].filter(Boolean).join(' · ')}>
                        <Switch label={pkg.name} checked={selected.has(pkg.name)} disabled={foundation} onChange={on => change(pkg.name, on)} />
                    </Row>
                );
            })}
        </Group>
    );
}

const PHASES: { value: DhfSettings['phase']; label: string }[] = [
    { value: '', label: 'Not set' },
    { value: 'concept', label: 'Concept' },
    { value: 'design', label: 'Design & Development' },
    { value: 'verification', label: 'Verification & Validation' },
    { value: 'production', label: 'Production' },
];

/** Identity, branding and layout of generated design history documents; each change applies as it is made. */
function DocumentsSection() {
    const settings = useModelStore(s => s.dhfSettings);
    const update = useModelStore(s => s.updateDhfSettings);
    const memoTemplates = useModelStore(s => s.memoTemplates);
    const setMemoTemplates = useModelStore(s => s.setMemoTemplates);
    const projectMemoTemplates = useModelStore(s => s.projectMemoTemplates);
    const setProjectMemoTemplates = useModelStore(s => s.setProjectMemoTemplates);
    const text = (key: Exclude<keyof DhfSettings, 'compactMode' | 'phase' | 'primaryColor' | 'paperSize' | 'showPageBreaks'>, placeholder?: string, mono?: boolean) => (
        <input aria-label={key} value={settings[key]} placeholder={placeholder} onChange={e => update({ [key]: e.target.value })}
            style={{ ...inputStyle, fontFamily: mono ? 'ui-monospace, Menlo, monospace' : undefined }} />
    );
    return (
        <>
            <Group title="Templates">
                <Row title="Show MEMO built-in templates"
                    hint="Show MEMO's built-in medical-device templates in the New Document wizard. Saved for you only, in memo.user.yaml.">
                    <Switch label="Show MEMO built-in templates" checked={memoTemplates} onChange={setMemoTemplates} />
                </Row>
                <Row title="Project default: show MEMO templates"
                    hint="Team default stored in memo.package.yaml (preferences.memoTemplates). Turn off when this project uses its own templates in dhf/templates/.">
                    <Switch label="Project default: show MEMO templates" checked={projectMemoTemplates} onChange={setProjectMemoTemplates} />
                </Row>
            </Group>
            <Group title="Model identity">
                <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                    These values fill the {'{{project.*}}'} tokens in every template and the AI drafting context.
                </p>
                <Row title="Company" hint="The manufacturer named on documents.">{text('company', 'Acme Medical Devices Inc.')}</Row>
                <Row title="Default system and version" hint="New documents start with this system and release.">
                    <DefaultDocumentScope value={settings} update={update} />
                </Row>
                <Row title="Device type" hint="Its class or kind.">{text('deviceType', 'Class II active implantable')}</Row>
                <Row title="Development phase" hint="Where the product is in its lifecycle.">
                    <select aria-label="Development phase" value={settings.phase} onChange={e => update({ phase: e.target.value as DhfSettings['phase'] })} style={selectStyle}>
                        {PHASES.map(phase => <option key={phase.value} value={phase.value}>{phase.label}</option>)}
                    </select>
                </Row>
                <Row title="Document ID prefix" hint={`Used in document ids, for example ${settings.documentNumberingPrefix || 'DOC'}-RMP-001.`}>{text('documentNumberingPrefix', 'DOC', true)}</Row>
            </Group>
            <Group title="Branding">
                <Row title="Logo" hint="Shown in document headers and Word cover pages. Upload to assets/branding/ or enter a URL.">
                    <div style={{ minWidth: 320 }}>
                        <LogoField ariaLabel="Logo" value={settings.logoUrl} onChange={v => update({ logoUrl: v })} previewMaxHeight={40} />
                    </div>
                </Row>
                <Row title="Compact logo" hint="Shown in running page headers. Falls back to the logo when empty.">
                    <div style={{ minWidth: 320 }}>
                        <LogoField ariaLabel="Compact logo" value={settings.compactLogoUrl} onChange={v => update({ compactLogoUrl: v })} previewMaxHeight={28} />
                    </div>
                </Row>
                <Row title="Primary colour" hint="Headings, table headers and badges in exported documents.">
                    <input type="color" aria-label="Primary colour" value={settings.primaryColor || '#1B3A4B'} onChange={e => update({ primaryColor: e.target.value })}
                        style={{ width: 40, height: 36, padding: 2, border: `1px solid ${COLOR.border}`, borderRadius: 8, marginRight: 8, cursor: 'pointer' }} />
                    <input aria-label="Primary colour value" value={settings.primaryColor} onChange={e => update({ primaryColor: e.target.value })}
                        style={{ ...selectStyle, minWidth: 110, width: 110, fontFamily: 'ui-monospace, Menlo, monospace' }} />
                </Row>
            </Group>
            <Group title="Layout">
                <Row title="Paper size" hint="Page dimensions used for document preview and page-break guides.">
                    <select
                        aria-label="Paper size"
                        value={settings.paperSize ?? 'letter'}
                        onChange={e => update({ paperSize: e.target.value as DhfSettings['paperSize'] })}
                        style={selectStyle}
                    >
                        <option value="letter">US Letter (8.5 × 11 in)</option>
                        <option value="a4">A4 (210 × 297 mm)</option>
                        <option value="legal">US Legal (8.5 × 14 in)</option>
                        <option value="tabloid">Tabloid (11 × 17 in)</option>
                    </select>
                </Row>
                <Row title="Show page breaks" hint="Display page-break guides in document preview.">
                    <Switch label="Show page breaks" checked={settings.showPageBreaks ?? true} onChange={on => update({ showPageBreaks: on })} />
                </Row>
                <Row title="Compact mode" hint="Tighter line spacing and smaller headings, useful for regulatory submissions.">
                    <Switch label="Compact mode" checked={settings.compactMode} onChange={on => update({ compactMode: on })} />
                </Row>
                <Row title="Page header" hint="Tokens: {{logo}} {{system.name}} {{id}} {{title}} {{project.product}} {{project.version}} {{date}}. Templates can override with header: frontmatter.">{text('headerTemplate', undefined, true)}</Row>
                <Row title="Page footer" hint="The same tokens, plus {{page}} and {{pages}}. Templates can override with footer: frontmatter.">{text('footerTemplate', undefined, true)}</Row>
            </Group>
        </>
    );
}

/** The provider, model and key the assistant uses. The key is write-only: it is saved outside the project and never sent back. */
function AssistantSection() {
    const { settings, provider, setProvider, model, setModel, apiKey, setApiKey, saving, note, save, clearKey } = useLlmSettingsForm();
    const keyFixed = Boolean(settings && !settings.keyEditable && settings.configured);
    return (
        <Group title="Model Assistant">
            <Row title="Provider" hint="Which service answers the assistant.">
                <select aria-label="Provider" value={provider} onChange={e => setProvider(e.target.value)} style={selectStyle}>
                    <option value="anthropic">Anthropic</option>
                    <option value="openai">OpenAI-compatible</option>
                </select>
            </Row>
            <Row title="Model" hint="The model to ask. Leave empty for the provider's default.">
                <input aria-label="Model" value={model} onChange={e => setModel(e.target.value)} placeholder={modelPlaceholder(settings, provider)} style={inputStyle} />
            </Row>
            <Row title="API key"
                hint={keyFixed
                    ? `A key is supplied by ${ORIGIN_LABEL[settings!.keyOrigin ?? 'default']}, which takes precedence over anything saved here. Remove it there to set one from this screen.`
                    : 'Stored in ~/.memo/credentials.json with owner-only permissions, outside this project, so it is never committed. ANTHROPIC_API_KEY in the environment also works.'}>
                {!keyFixed && (
                    <input aria-label="API key" type="password" autoComplete="off" value={apiKey} onChange={e => setApiKey(e.target.value)}
                        placeholder={settings?.configured ? 'Saved. Type a new key to replace it' : 'sk-…'} style={inputStyle} />
                )}
            </Row>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 0' }}>
                <button style={{ ...buttonStyle, background: COLOR.primary, color: '#fff', opacity: saving ? 0.5 : 1 }} disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
                {settings?.configured && settings.keyEditable && (
                    <button style={{ ...buttonStyle, color: '#DC2626' }} disabled={saving} onClick={clearKey}>Remove saved key</button>
                )}
                {note && <span style={{ fontSize: FONT.md, color: COLOR.muted }}>{note}</span>}
            </div>
        </Group>
    );
}

/**
 * The AI coding tools (Claude Code, Cursor, VS Code) that work on this model through its MCP server.
 * Each switch adds or removes the tool's `memo` entry in the tool's own file in the project, which is
 * safe to commit: it names no path on this machine. Proposing edits is a second switch, and even then
 * a proposal waits under AI Tools › Pending changes until someone applies it.
 */
function AiCodingToolsSection() {
    const clients = useModelStore(s => s.aiClients);
    const error = useModelStore(s => s.aiClientsError);
    const waiting = useModelStore(s => s.aiProposals.length);
    const setActiveView = useModelStore(s => s.setActiveView);
    const anyConnected = clients.some(client => client.connected);
    const proposes = clients.some(client => client.connected && client.proposesEdits);
    const setProposes = (on: boolean) => {
        for (const client of clients) if (client.connected) sendAiClientsSet(client.id, true, on);
    };
    const projectRoot = useModelStore(s => s.projectRoot);
    const registerLlmRequest = useModelStore(s => s.registerLlmRequest);
    const [checks, setChecks] = useState<Record<string, AiClientCheck | { error: string }>>({});
    const [checking, setChecking] = useState<string | null>(null);
    const check = async (id: string) => {
        setChecking(id);
        const requestId = `ai-check-${Date.now()}`;
        try {
            const result = await new Promise<AiClientCheck>((resolve, reject) => {
                registerLlmRequest(requestId, resolve, reject);
                sendAiClientsCheck(requestId, id);
                setTimeout(() => reject(new Error('No answer within 2 minutes.')), 130_000);
            });
            setChecks(prev => ({ ...prev, [id]: result }));
        } catch (e: any) {
            setChecks(prev => ({ ...prev, [id]: { error: e?.message ?? String(e) } }));
        } finally {
            setChecking(null);
        }
    };
    return (
        <Group title="AI coding tools">
            <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                Let an AI coding tool open on this project look up elements, follow traces and check its work against the model's rules.
                Restart the tool after changing a switch.
            </p>
            {clients.map(client => (
                <Row key={client.id} title={client.label} hint={checkHint(client.file, checks[client.id], checking === client.id)}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {client.connected && projectRoot && <OpenInTool id={client.id} label={client.label} projectRoot={projectRoot} />}
                        {client.connected && (
                            <button style={buttonStyle} disabled={checking !== null} onClick={() => check(client.id)}
                                title="Runs the server as the tool would. The first run may download Architect.">
                                {checking === client.id ? 'Checking…' : 'Check'}
                            </button>
                        )}
                        <Switch label={`Connect ${client.label}`} checked={client.connected} onChange={on => sendAiClientsSet(client.id, on, on && proposes)} />
                    </div>
                </Row>
            ))}
            <Row title="Let AI tools propose edits"
                hint="Connected tools may propose new elements, changes and relationships. Nothing is written until you apply it under AI Tools › Pending changes.">
                <Switch label="Let AI tools propose edits" checked={proposes} disabled={!anyConnected} onChange={setProposes} />
            </Row>
            {waiting > 0 && (
                <div style={{ padding: '12px 0', fontSize: FONT.md }}>
                    <button onClick={() => setActiveView({ type: 'ai-pending' })}
                        style={{ border: 0, padding: 0, background: 'none', color: COLOR.primary, textDecoration: 'underline', cursor: 'pointer', fontSize: FONT.md }}>
                        {waiting} proposed change{waiting === 1 ? '' : 's'} waiting for review
                    </button>
                </div>
            )}
            {error && <div style={{ padding: '8px 0', fontSize: FONT.md, color: '#DC2626' }}>{error}</div>}
        </Group>
    );
}

/**
 * Opens the model in an AI coding tool: VS Code and Cursor through the links they register
 * (`vscode://file/…`, `cursor://file/…`); Claude Code runs in a terminal, so it gets the command to copy.
 */
function OpenInTool({ id, label, projectRoot }: { id: string; label: string; projectRoot: string }) {
    const [copied, setCopied] = useState(false);
    if (id === 'claude-code') {
        const command = `cd "${projectRoot}" && claude`;
        return (
            <button style={buttonStyle} title={command}
                onClick={() => { void navigator.clipboard?.writeText(command); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
                {copied ? 'Copied' : 'Copy command'}
            </button>
        );
    }
    const scheme = id === 'vscode' ? 'vscode' : id === 'cursor' ? 'cursor' : undefined;
    if (!scheme) return null;
    // A Windows folder (C:\x) is written with forward slashes, as both editors expect.
    const path = projectRoot.replace(/\\/g, '/').split('/').map(segment => /^[A-Za-z]:$/.test(segment) ? segment : encodeURIComponent(segment)).join('/');
    return (
        <a style={{ ...buttonStyle, textDecoration: 'none' }} href={`${scheme}://file${path.startsWith('/') ? '' : '/'}${path}`}
            title={`Opens this model in ${label}`}>
            Open in {label}
        </a>
    );
}

/** What a tool's row says under its name: where it is written, and what the last check found. */
function checkHint(file: string, result: AiClientCheck | { error: string } | undefined, running: boolean): string {
    const where = `Writes the memo server into ${file}.`;
    if (running) return `${where} Checking: the first run may download Architect, which can take a minute.`;
    if (!result) return where;
    if (!('ok' in result) || !result.ok) return `${where} Check failed: ${result.error}`;
    const runs = `Works: runs Architect ${result.version ?? '(version unknown)'} with ${result.tools?.length ?? 0} tools.`;
    if (result.writesDirectly) return `${where} ${runs} That Architect is older than the approval step: its edit tool writes straight to the model. Update Architect in this project.`;
    return `${where} ${runs}${result.proposesEdits ? ' It may propose edits, which wait for you.' : ''}`;
}

const JUPYTER_SOURCE: Record<string, string> = {
    environment: 'set by MEMO_JUPYTER_BIN',
    setting: 'chosen here',
    path: 'found on PATH',
    detected: 'found in a Python environment',
};

/**
 * JupyterLab for the Analysis view: whether it runs, starting and stopping it, and which `jupyter`
 * Architect runs, chosen for this machine (the `jupyter.bin` user setting). Only a page that
 * `memo-architect dev` opened can manage it.
 */
function JupyterSection() {
    const managed = jupyterIsManaged();
    const [report, setReport] = useState<JupyterReport | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [bin, setBin] = useState('');
    const run = async (label: string, action: () => Promise<JupyterReport>) => {
        setBusy(label);
        setError(null);
        try {
            const next = await action();
            setReport(next);
            setBin(next.setting ?? '');
        } catch (e: any) {
            setError(e?.message ?? String(e));
        } finally {
            setBusy(null);
        }
    };
    useEffect(() => { if (managed) void run('status', jupyterStatus); }, [managed]);

    if (!managed) {
        return (
            <Group title="JupyterLab">
                <p style={{ fontSize: FONT.md, color: COLOR.muted, lineHeight: 1.45 }}>
                    Architect manages JupyterLab when it is started with <code>memo-architect dev</code>. This page was opened another way,
                    so the Analysis view uses a JupyterLab you start yourself at http://127.0.0.1:8888.
                </p>
            </Group>
        );
    }
    const state = report?.state ?? 'stopped';
    const running = state === 'ready';
    const describe = !report ? 'Checking…'
        : running ? `Running at ${report.url}${report.owned === false ? ', started outside Architect, so Architect leaves it running' : ''}.`
        : state === 'stopped' ? 'Not running. It starts by itself when you open Analysis.'
        : report.message ?? state;
    const notInstalled = state === 'not-installed';
    return (
        <Group title="JupyterLab">
            <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                The notebooks in the Analysis view run in JupyterLab, serving the model's <code>analysis</code> folder. Architect stops it when Architect exits.
            </p>
            <Row title="Status" hint={describe}>
                <div style={{ display: 'flex', gap: 8 }}>
                    {running && report?.url && (
                        <a style={{ ...buttonStyle, textDecoration: 'none' }} target="_blank" rel="noreferrer"
                            href={`${report.url}/lab${report.token ? `?token=${encodeURIComponent(report.token)}` : ''}`}>Open</a>
                    )}
                    {!running && <button style={buttonStyle} disabled={busy !== null} onClick={() => run('start', () => jupyterAction('start'))}>{busy === 'start' ? 'Starting…' : 'Start'}</button>}
                    {running && report?.owned !== false && <button style={buttonStyle} disabled={busy !== null} onClick={() => run('restart', () => jupyterAction('restart'))}>{busy === 'restart' ? 'Restarting…' : 'Restart'}</button>}
                    {running && report?.owned !== false && <button style={buttonStyle} disabled={busy !== null} onClick={() => run('stop', () => jupyterAction('stop'))}>{busy === 'stop' ? 'Stopping…' : 'Stop'}</button>}
                </div>
            </Row>
            <Row title="JupyterLab program"
                hint={report?.bin ? `${report.bin} (${JUPYTER_SOURCE[report.source ?? ''] ?? report.source}). Leave the field empty to find it automatically. Saved for this machine, in your user settings file.`
                    : 'Not found. Enter the path of the jupyter program, or install JupyterLab and check again.'}>
                <div style={{ display: 'flex', gap: 8 }}>
                    <input aria-label="JupyterLab program" value={bin} onChange={e => setBin(e.target.value)} placeholder="Find automatically" style={inputStyle} />
                    <button style={buttonStyle} disabled={busy !== null} onClick={() => run('save', () => saveJupyterBin(bin || undefined))}>Save</button>
                </div>
            </Row>
            {notInstalled && (
                <Row title="Install JupyterLab" hint="Run this in the Python environment you use, then check again.">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <code style={{ fontSize: FONT.md, padding: '4px 8px', background: COLOR.surfaceAlt, borderRadius: 6 }}>pip install jupyterlab</code>
                        <button style={buttonStyle} onClick={() => void navigator.clipboard?.writeText('pip install jupyterlab')}>Copy</button>
                        <button style={buttonStyle} disabled={busy !== null} onClick={() => run('status', jupyterStatus)}>Check again</button>
                    </div>
                </Row>
            )}
            {error && <div style={{ padding: '8px 0', fontSize: FONT.md, color: '#DC2626' }}>{error}</div>}
        </Group>
    );
}

/**
 * The optional features, each a switch. Those on for everyone (AI Tools, Guided Pathways, Custom
 * Dashboards) can be switched off, and the experimental ones switched on. The choice is saved for this
 * person only (memo.user.yaml: `featuresOff` and `features`). Which features exist and which can be
 * switched comes from the registry in config/feature-flags.ts, not from a list here.
 */
function FeaturesSection() {
    const features = useModelStore(s => s.features);
    const featuresOff = useModelStore(s => s.featuresOff);
    const setFeatureEnabled = useModelStore(s => s.setFeatureEnabled);
    const grantedByCli = experimentalGrantedByCli();
    const onByDefault = FEATURE_FLAGS.filter(flag => flag.stage === 'stable' && flag.canTurnOff);
    const experimental = FEATURE_FLAGS.filter(flag => flag.stage === 'experimental');
    return (
        <>
            <Group title="On for everyone">
                <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                    Switch one off if you do not use it. Saved for you only, in memo.user.yaml.
                </p>
                {onByDefault.map(flag => (
                    <Row key={flag.id} title={flag.label} hint={flag.description}>
                        <Switch label={flag.label} checked={!featuresOff.includes(flag.id)} onChange={on => setFeatureEnabled(flag.id, on)} />
                    </Row>
                ))}
            </Group>
            <Group title="Experimental">
                <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 8px', lineHeight: 1.45 }}>
                    Features that are not part of the regulated workflow stay off until you switch them on. Saved for you only, in memo.user.yaml.
                    {grantedByCli && ' Architect was started with --experimental, so all of them are on.'}
                </p>
                {experimental.map(flag => (
                    <Row key={flag.id} title={flag.label} hint={flag.description}>
                        <Switch label={flag.label} checked={isFeatureEnabled(flag.id)} disabled={grantedByCli} onChange={on => setFeatureEnabled(flag.id, on)} />
                    </Row>
                ))}
                {/* Re-reads the saved list, so the switches follow a change made elsewhere. */}
                <span hidden>{features.length}</span>
            </Group>
        </>
    );
}

function ExplorerSection() {
    const model = useModelStore(s => s.model);
    const mode = useExplorerMode();
    const setMode = useModelStore(s => s.setExplorerMode);
    const split = useModelStore(s => s.explorerSplit);
    const setSplit = useModelStore(s => s.setExplorerSplit);
    const packageFolders = useModelStore(s => s.packageFolders);
    const setPackageFolders = useModelStore(s => s.setPackageFolders);
    const attributes = useMemo(() => groupableAttributes(Object.values(model?.elements ?? {})), [model]);
    return (
        <Group>
            <Row title="Group the Model Explorer" hint="How the top level of the tree is organised. The tree below it follows the model's packages.">
                <select aria-label="Group the Model Explorer" value={mode} onChange={e => setMode(e.target.value as typeof mode)} style={selectStyle}>
                    {EXPLORER_MODES.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
            </Row>
            <Row title="Show packages as folders" hint="On, each SysML package is a folder in the tree. Off, the package level is skipped and elements are listed by type. Saved for you only.">
                <Switch label="Show packages as folders" checked={packageFolders} onChange={setPackageFolders} />
            </Row>
            <Row title="Split folders by" hint="Split each folder by an attribute with a few values. Saved for you only.">
                <select aria-label="Split folders by" data-testid="explorer-group-by" value={split} onChange={e => setSplit(e.target.value)} style={selectStyle}>
                    <option value="">nothing</option>
                    {attributes.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
            </Row>
        </Group>
    );
}

const COLOR_LAYERS: readonly { id: string; label: string; hint: string }[] = [
    { id: 'operational', label: 'Operational', hint: 'Context, clinical procedures, workflows, and actors' },
    { id: 'functional', label: 'Functional', hint: 'System functions and the flows between them' },
    { id: 'logical', label: 'Logical', hint: 'Systems, logical components, interfaces, boundaries, state machines, and behavior trees' },
    { id: 'software', label: 'Software (Implementation)', hint: 'Software modules, processes, runtimes, UI, and SOUP' },
    { id: 'hardware', label: 'Hardware (Realization)', hint: 'Physical assemblies, boards, nodes, and deployment' },
    { id: 'requirements', label: 'Requirements', hint: 'Stakeholder needs and system requirements' },
    { id: 'safety-risk', label: 'Safety & Risk', hint: 'Hazards, hazardous situations, harms, FMEA, and controls' },
    { id: 'cybersecurity', label: 'Cybersecurity', hint: 'Assets, threats, vulnerabilities, and mitigations' },
    { id: 'human-factors', label: 'Human Factors', hint: 'Use errors and task difficulty assessments' },
    { id: 'verification-validation', label: 'Verification & Validation', hint: 'Verification cases, evidence, and clinical evaluations' },
    { id: 'artifacts', label: 'Views, Books & Documents', hint: 'Views, DHF documents, glossary, and standards' },
];

function ColorsSection() {
    const model = useModelStore(s => s.model);
    const overrides = useColorOverrides();
    const [kindSearch, setKindSearch] = useState('');

    const kinds = useMemo(() => {
        const list = [...(model?.registries?.kinds ?? [])].sort((a, b) => a.name.localeCompare(b.name));
        const q = kindSearch.trim().toLowerCase();
        if (!q) return list.slice(0, 80);
        return list.filter(k =>
            k.name.toLowerCase().includes(q)
            || (k.label ?? '').toLowerCase().includes(q)
            || (k.layer ?? '').toLowerCase().includes(q),
        ).slice(0, 80);
    }, [model, kindSearch]);

    const overrideCount = Object.keys(overrides.layers).length + Object.keys(overrides.kinds).length;

    return (
        <>
            <Group title="Layer colors">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 12 }}>
                    <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: 0, lineHeight: 1.45 }}>
                        Customize layer and menu colors locally. Changes apply across menus, trees, tables, and diagrams immediately.
                    </p>
                    {overrideCount > 0 && (
                        <button type="button" style={buttonStyle} onClick={resetAllColorOverrides}>
                            Reset all ({overrideCount})
                        </button>
                    )}
                </div>
                {COLOR_LAYERS.map(layer => {
                    const current = layerColor(layer.id, model);
                    const isCustom = Boolean(overrides.layers[layer.id]);
                    return (
                        <Row key={layer.id} title={layer.label} hint={layer.hint}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="color"
                                    aria-label={`${layer.label} color`}
                                    value={/^#[0-9a-f]{6}$/i.test(current) ? current : '#6B7888'}
                                    onChange={e => setLayerColorOverride(layer.id, e.target.value)}
                                    style={{ width: 32, height: 28, padding: 2, border: `1px solid ${COLOR.border}`, borderRadius: 6, background: '#fff', cursor: 'pointer' }}
                                />
                                <code style={{ fontSize: 12, color: COLOR.muted, minWidth: 64 }}>{current}</code>
                                {isCustom && (
                                    <button type="button" onClick={() => clearLayerColorOverride(layer.id)}
                                        style={{ ...buttonStyle, padding: '4px 10px', fontSize: 12 }}>
                                        Reset
                                    </button>
                                )}
                            </div>
                        </Row>
                    );
                })}
            </Group>
            <Group title="Element kind colors">
                <p style={{ fontSize: FONT.md, color: COLOR.muted, margin: '0 0 12px', lineHeight: 1.45 }}>
                    Override individual ontology element kinds (e.g. <code>HardwareAssembly</code>, <code>Hazard</code>, <code>SoftwareModule</code>).
                </p>
                <input
                    type="search"
                    aria-label="Filter element kinds"
                    placeholder="Filter element kinds by name or layer…"
                    value={kindSearch}
                    onChange={e => setKindSearch(e.target.value)}
                    style={{ ...inputStyle, width: '100%', marginBottom: 12 }}
                />
                {kinds.map(k => {
                    const current = kindColor(k.name, model);
                    const isCustom = Boolean(overrides.kinds[k.name]);
                    return (
                        <Row key={k.name} title={k.label || k.name} hint={`${k.name} · ${k.layer}`}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <input
                                    type="color"
                                    aria-label={`${k.name} color`}
                                    value={/^#[0-9a-f]{6}$/i.test(current) ? current : '#9CA3AF'}
                                    onChange={e => setKindColorOverride(k.name, e.target.value)}
                                    style={{ width: 32, height: 28, padding: 2, border: `1px solid ${COLOR.border}`, borderRadius: 6, background: '#fff', cursor: 'pointer' }}
                                />
                                <code style={{ fontSize: 12, color: COLOR.muted, minWidth: 64 }}>{current}</code>
                                {isCustom && (
                                    <button type="button" onClick={() => clearKindColorOverride(k.name)}
                                        style={{ ...buttonStyle, padding: '4px 10px', fontSize: 12 }}>
                                        Reset
                                    </button>
                                )}
                            </div>
                        </Row>
                    );
                })}
            </Group>
        </>
    );
}

export function SettingsPage() {
    useSidePanel();
    // The tab is part of the view, so it is in the address: /settings/rules.
    const view = useModelStore(s => s.activeView);
    const setActiveView = useModelStore(s => s.setActiveView);
    const requested = view.type === 'settings' ? view.section : undefined;
    const section: SectionId = SECTIONS.some(candidate => candidate.id === requested) ? requested as SectionId : 'model';
    const setSection = (id: SectionId) => setActiveView({ type: 'settings', section: id });
    return (
        <div className="flex-1 flex overflow-hidden" style={{ background: '#fff' }}>
            <nav aria-label="Settings sections" style={{ width: 240, flexShrink: 0, borderRight: `1px solid ${COLOR.border}`, padding: '20px 12px', background: COLOR.surfaceAlt, overflowY: 'auto' }}>
                {SECTION_GROUPS.map(group => (
                    <div key={group.label} style={{ marginBottom: 16 }}>
                        <div style={{ padding: '0 12px 6px', fontSize: FONT.sm, color: COLOR.muted }}>{group.label}</div>
                        {group.sections.map(s => (
                            <button
                                key={s.id}
                                onClick={() => setSection(s.id)}
                                aria-current={section === s.id ? 'page' : undefined}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '9px 12px', marginBottom: 2, border: 0, borderRadius: 8, cursor: 'pointer',
                                    fontSize: FONT.lg, color: COLOR.primary, background: section === s.id ? COLOR.borderLight : 'transparent', fontWeight: section === s.id ? 600 : 400,
                                }}
                            ><span style={{ width: 20, textAlign: 'center', color: COLOR.muted }}>{s.icon}</span>{s.label}</button>
                        ))}
                    </div>
                ))}
            </nav>
            <main style={{ flex: 1, overflowY: 'auto', padding: '32px 48px' }}>
                <div style={{ maxWidth: 820 }}>
                    <h1 style={{ fontSize: 24, fontWeight: 600, color: COLOR.primary, margin: '0 0 24px' }}>{SECTIONS.find(s => s.id === section)!.label}</h1>
                    {section === 'model' && <ModelSection />}
                    {section === 'methodology' && <MethodologySection />}
                    {section === 'rules' && <RulesSection />}
                    {section === 'compiler' && <Group><Row title="SysML compiler" hint="The model names one; your own setting overrides it for you."><CompilerSettings /></Row></Group>}
                    {section === 'explorer' && <ExplorerSection />}
                    {section === 'colors' && <ColorsSection />}
                    {section === 'features' && <FeaturesSection />}
                    {section === 'documents' && <DocumentsSection />}
                    {section === 'assistant' && <AssistantSection />}
                    {section === 'integrations' && <><JupyterSection /><AiCodingToolsSection /></>}
                </div>
            </main>
        </div>
    );
}
