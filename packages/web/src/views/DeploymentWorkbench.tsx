import { useState } from 'react';
import { LinkCoverageTable, type LinkCoverageRow } from './LinkCoverage';
import { indexKinds, kindConformsTo, type MemoElement, type MemoModelDTO, type RelationshipDirection } from '@memoarchitect/tools/browser';
import type { DisciplineMode } from '../lib/discipline-guides';
import { pathwayRelationship } from '../lib/pathway-relationship';
import { PathwayRelationship } from './PathwayRelationship';
import { NewElementForm } from './NewElementForm';

const UNIT = 'SoftwareDeploymentUnit';
const NODE = 'ProcessingNode';
const ENVIRONMENT = 'RuntimeEnvironment';

const categories = [
    { kind: UNIT, label: 'Deployment unit' },
    { kind: NODE, label: 'Processing node' },
    { kind: ENVIRONMENT, label: 'Runtime environment' },
];

// What builds into a unit is the ontology's to say (`BuildsInto`'s source end); the recipe's kind is the fallback
// for a registry that states no end type.
const buildsInto = {
    type: 'buildsInto', sourceKind: 'SoftwareElement', targetKind: UNIT,
    outgoing: { heading: 'Builds into', peerLabel: 'Deployment unit', linkLabel: 'Link deployment unit' },
    incoming: { heading: 'Software items', peerLabel: 'Software item', linkLabel: 'Link software item' },
} as const;
const deploysTo = {
    type: 'deploysTo', sourceKind: UNIT, targetKind: NODE,
    outgoing: { heading: 'Deploys to', peerLabel: 'Processing node', linkLabel: 'Link processing node' },
    incoming: { heading: 'Deployed units', peerLabel: 'Deployment unit', linkLabel: 'Link deployment unit' },
} as const;
const hostedBy = {
    type: 'hostedBy', sourceKind: NODE, targetKind: 'PhysicalElement',
    outgoing: { heading: 'Hosted by', peerLabel: 'Board or assembly', linkLabel: 'Link host' },
    incoming: { heading: 'Hosts', peerLabel: 'Processing node', linkLabel: 'Link processing node' },
} as const;
const providesEnvironment = {
    type: 'providesEnvironment', sourceKind: NODE, targetKind: ENVIRONMENT,
    outgoing: { heading: 'Provides runtime environments', peerLabel: 'Runtime environment', linkLabel: 'Link runtime environment' },
    incoming: { heading: 'Provided by processing nodes', peerLabel: 'Processing node', linkLabel: 'Link processing node' },
} as const;

/**
 * The kind a recipe's relation admits at one end, as the ontology declares it. A recipe may narrow an end the
 * ontology leaves open (`HostedBy` takes any part at both ends; a node is hosted by a physical element), never
 * widen one.
 */
function endKind(model: MemoModelDTO, recipe: DeploymentRecipe, side: 'source' | 'target'): string {
    const definition = model.registries?.relationships?.find(relationship => relationship.name === recipe.type);
    const declared = side === 'source' ? definition?.sourceEnd.type : definition?.targetEnd.type;
    const own = side === 'source' ? recipe.sourceKind : recipe.targetKind;
    if (!declared) return own;
    return kindConformsTo(own, declared, indexKinds(model.registries?.kinds ?? [])) ? own : declared;
}

function isDeploymentPart(element: MemoElement, kind: string, registry: ReturnType<typeof indexKinds>) {
    return element.construct === 'part' && !element.isDefinition && kindConformsTo(element.kind, kind, registry);
}

function visibleInScope(model: MemoModelDTO, element: MemoElement, workspace: string | null) {
    const scopes = model.workspaceMembership?.membership[element.id];
    return !workspace || !scopes?.length || scopes.includes(workspace);
}

type LinkProps = {
    model: MemoModelDTO; workspace: string | null; selected: MemoElement; canWrite: boolean;
    direction: RelationshipDirection; onPeer?: (id: string) => void; admittedKinds?: readonly string[];
};

export function DeploymentLinks(props: LinkProps) {
    return <DeploymentRelationship {...props} recipe={buildsInto} />;
}

type DeploymentRecipe = typeof buildsInto | typeof deploysTo | typeof hostedBy | typeof providesEnvironment;

function deploymentPeerRules(model: MemoModelDTO, workspace: string | null, selected: MemoElement, peerKind: string,
    registry: ReturnType<typeof indexKinds>, admittedKinds?: readonly string[]) {
    const isPeer = (element: MemoElement) => isDeploymentPart(element, peerKind, registry)
        && (!admittedKinds || admittedKinds.some(kind => kindConformsTo(element.kind, kind, registry)));
    const selectedScopes = model.workspaceMembership?.membership[selected.id];
    const allowed = (element: MemoElement) => {
        if (!isPeer(element) || !visibleInScope(model, element, workspace)) return false;
        const peerScopes = model.workspaceMembership?.membership[element.id];
        return !selectedScopes?.length || !peerScopes?.length || selectedScopes.some(scope => peerScopes.includes(scope));
    };
    return { isPeer, allowed };
}

function DeploymentRelationship({ model, workspace, selected, canWrite, direction, onPeer, admittedKinds, recipe }: LinkProps & {
    recipe: DeploymentRecipe;
}) {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const outgoing = direction === 'outgoing';
    if (!isDeploymentPart(selected, endKind(model, recipe, outgoing ? 'source' : 'target'), registry)) return null;
    const { isPeer, allowed } = deploymentPeerRules(model, workspace, selected, endKind(model, recipe, outgoing ? 'target' : 'source'), registry, admittedKinds);
    return <PathwayRelationship model={model} selected={selected} canWrite={canWrite} type={recipe.type} direction={direction}
        {...recipe[direction]} peerAllowed={allowed} onPeer={onPeer} canOpenPeer={isPeer}
        placementNoun={recipe.type === 'providesEnvironment' ? 'link' : 'allocation'} />;
}

const coverageChecks = [
    { kind: UNIT, recipe: buildsInto, direction: 'incoming', label: 'Software items' },
    { kind: UNIT, recipe: deploysTo, direction: 'outgoing', label: 'Processing node deployment' },
    { kind: NODE, recipe: providesEnvironment, direction: 'outgoing', label: 'Runtime environment' },
] as const;

function DeploymentCoverage({ model, workspace, items, realizationKinds, onSelect }: {
    model: MemoModelDTO; workspace: string | null; items: MemoElement[]; realizationKinds: readonly string[];
    onSelect: (id: string) => void;
}) {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const rows: LinkCoverageRow[] = items.flatMap(item => coverageChecks
        .filter(check => realizationKinds.includes(check.kind) && isDeploymentPart(item, check.kind, registry))
        .map(check => {
            const peerKind = endKind(model, check.recipe, check.direction === 'incoming' ? 'source' : 'target');
            const kinds = check.recipe.type === 'buildsInto' ? undefined : realizationKinds;
            const { allowed } = deploymentPeerRules(model, workspace, item, peerKind, registry, kinds);
            return { key: `${item.id}:${check.recipe.type}`, item, relationship: check.label, coverage: pathwayRelationship(model, item, check.recipe.type, check.direction, allowed) };
        }));
    return <LinkCoverageTable label="Deployment link coverage" rows={rows} onSelect={onSelect}
        empty={rows.length ? 'All listed relationships are linked.' : 'No deployment units or processing nodes in this scope.'} />;
}

export function DeploymentWorkbench({ model, workspace, artifactId, canWrite, realizationKinds, onSelect, onModule, discipline = 'all' }: {
    model: MemoModelDTO; workspace: string | null; artifactId?: string; canWrite: boolean; realizationKinds: readonly string[];
    onSelect: (id: string) => void; onModule?: (id: string) => void; discipline?: DisciplineMode;
}) {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const [review, setReview] = useState(false);
    const enabled = categories.filter(({ kind }) => realizationKinds.includes(kind));
    const items = Object.values(model.elements).filter(element => visibleInScope(model, element, workspace));
    const selected = items.find(item => item.id === artifactId && enabled.some(({ kind }) => isDeploymentPart(item, kind, registry)));
    const visibleCategories = enabled.filter(({ kind }) => selected && isDeploymentPart(selected, kind, registry)
        || discipline === 'all' || discipline === 'software' || discipline === 'hardware' && kind === NODE);
    const links = selected && { model, workspace, selected, canWrite };
    return <section className="pathway-workspace" aria-label="Deployment and runtime" style={{ padding: 20 }}>
        <h2>Deployment and runtime</h2>
        <button type="button" className="pathway-button" aria-expanded={review} onClick={() => setReview(value => !value)}>
            {review ? 'Hide link coverage' : 'Review link coverage'}
        </button>
        {review && <DeploymentCoverage model={model} workspace={workspace} items={items} realizationKinds={realizationKinds}
            onSelect={id => { setReview(false); onSelect(id); }} />}
        <div className="pathway-resources">
            {visibleCategories.map(({ kind, label }) => {
                const choices = items.filter(item => isDeploymentPart(item, kind, registry));
                return <section className="pathway-related" key={kind}>
                    <label>{label}{' '}
                        <select value={choices.some(item => item.id === artifactId) ? artifactId : ''} onChange={event => onSelect(event.target.value)}>
                            <option value="" disabled>{choices.length ? 'Choose an existing item…' : 'No items in this scope'}</option>
                            {choices.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
                        </select>
                    </label>
                    {canWrite && <NewElementForm model={model} kinds={[kind]} addLabel={`Add ${label.toLowerCase()}`}
                        saveLabel={`Save ${label.toLowerCase()}`} onCreated={onSelect} />}
                </section>;
            })}
        </div>
        {links && <>
            <h3>{links.selected.name}</h3>
            <DeploymentLinks {...links} direction="incoming" onPeer={onModule} />
            <DeploymentRelationship {...links} recipe={deploysTo} direction="outgoing" onPeer={onSelect} admittedKinds={realizationKinds} />
            <DeploymentRelationship {...links} recipe={deploysTo} direction="incoming" onPeer={onSelect} admittedKinds={realizationKinds} />
            <DeploymentRelationship {...links} recipe={providesEnvironment} direction="outgoing" onPeer={onSelect} admittedKinds={realizationKinds} />
            <DeploymentRelationship {...links} recipe={providesEnvironment} direction="incoming" onPeer={onSelect} admittedKinds={realizationKinds} />
            {/* The board a node is mounted on is Implementation's, so it is offered whatever the layer's own kinds. */}
            <DeploymentRelationship {...links} recipe={hostedBy} direction="outgoing" />
            <details><summary>Source</summary><code>{links.selected.file}</code></details>
        </>}
    </section>;
}
