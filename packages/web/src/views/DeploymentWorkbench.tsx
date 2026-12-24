import { useState } from 'react';
import { LinkCoverageTable, type LinkCoverageRow } from './LinkCoverage';
import { indexKinds, kindConformsTo, relationshipsOfType, type MemoElement, type MemoModelDTO, type RelationshipDirection } from '@engine/browser';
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
const containsPart = {
    type: 'containsPart', sourceKind: 'PhysicalElement', targetKind: NODE,
    outgoing: { heading: 'Contains', peerLabel: 'Processing node', linkLabel: 'Link processing node' },
    incoming: { heading: 'Contained by', peerLabel: 'Board or assembly', linkLabel: 'Link board or assembly' },
} as const;
const deployedOn = {
    type: 'deployedOn',
    sourceKinds: ['SoftwareComponent', ENVIRONMENT] as readonly string[],
    targetKinds: [ENVIRONMENT, NODE] as readonly string[],
    outgoing: { heading: 'Deployed on', peerLabel: 'Execution host', linkLabel: 'Link execution host' },
    incoming: { heading: 'Runs', peerLabel: 'Software or environment', linkLabel: 'Link deployed element' },
} as const;

/**
 * The kinds a recipe's relation admits at one end, as the ontology declares it. A recipe may narrow an end the
 * ontology leaves open (`HostedBy` takes any part at both ends; `DeployedOn` declares `AADL::Component` ends
 * narrowed by CR-ONT-127/128), never widen one.
 */
function endKinds(model: MemoModelDTO, recipe: DeploymentRecipe, side: 'source' | 'target'): readonly string[] {
    const definition = model.registries?.relationships?.find(relationship => relationship.name === recipe.type);
    const declared = side === 'source' ? definition?.sourceEnd.type : definition?.targetEnd.type;
    const own: readonly string[] = 'sourceKinds' in recipe
        ? (side === 'source' ? recipe.sourceKinds : recipe.targetKinds)
        : [side === 'source' ? recipe.sourceKind : recipe.targetKind];
    if (!declared) return own;
    const kinds = indexKinds(model.registries?.kinds ?? []);
    const conforming = own.filter(kind => kindConformsTo(kind, declared, kinds));
    return conforming.length > 0 ? conforming : [declared];
}

function isDeploymentPart(element: MemoElement, kinds: string | readonly string[], registry: ReturnType<typeof indexKinds>) {
    if (element.construct !== 'part' || element.isDefinition) return false;
    return typeof kinds === 'string'
        ? kindConformsTo(element.kind, kinds, registry)
        : kinds.some(kind => kindConformsTo(element.kind, kind, registry));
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

/** What contains a node: the physical part it is nested in, else the one a ContainsPart link names. */
function NodeContainer(props: Omit<LinkProps, 'direction'>) {
    const { model, selected } = props;
    const registry = indexKinds(model.registries?.kinds ?? []);
    const owner = relationshipsOfType(model, 'composes')
        .filter(edge => edge.targetId === selected.id).map(edge => model.elements[edge.sourceId])
        .find(element => element && kindConformsTo(element.kind, containsPart.sourceKind, registry));
    if (!owner || !isDeploymentPart(selected, NODE, registry)) return <DeploymentRelationship {...props} recipe={containsPart} direction="incoming" />;
    return <section className="pathway-related" aria-label={containsPart.incoming.heading}>
        <h4>{containsPart.incoming.heading}</h4>
        <p>{owner.name}</p>
    </section>;
}

type DeploymentRecipe = typeof buildsInto | typeof deploysTo | typeof containsPart | typeof deployedOn;

function deploymentPeerRules(model: MemoModelDTO, workspace: string | null, selected: MemoElement, peerKinds: readonly string[],
    registry: ReturnType<typeof indexKinds>, admittedKinds?: readonly string[]) {
    const isPeer = (element: MemoElement) => element.id !== selected.id
        && isDeploymentPart(element, peerKinds, registry)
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
    if (!isDeploymentPart(selected, endKinds(model, recipe, outgoing ? 'source' : 'target'), registry)) return null;
    const { isPeer, allowed } = deploymentPeerRules(model, workspace, selected, endKinds(model, recipe, outgoing ? 'target' : 'source'), registry, admittedKinds);
    return <PathwayRelationship model={model} selected={selected} canWrite={canWrite} type={recipe.type} direction={direction}
        {...recipe[direction]} peerAllowed={allowed} onPeer={onPeer} canOpenPeer={isPeer}
        placementNoun={recipe === containsPart ? 'link' : 'allocation'} />;
}

const coverageChecks = [
    { kind: UNIT, recipe: buildsInto, direction: 'incoming', label: 'Software items' },
    { kind: UNIT, recipe: deploysTo, direction: 'outgoing', label: 'Processing node deployment' },
    { kind: ENVIRONMENT, recipe: deployedOn, direction: 'outgoing', label: 'Execution host' },
] as const;

function DeploymentCoverage({ model, workspace, items, realizationKinds, onSelect }: {
    model: MemoModelDTO; workspace: string | null; items: MemoElement[]; realizationKinds: readonly string[];
    onSelect: (id: string) => void;
}) {
    const registry = indexKinds(model.registries?.kinds ?? []);
    const rows: LinkCoverageRow[] = items.flatMap(item => coverageChecks
        .filter(check => realizationKinds.includes(check.kind) && isDeploymentPart(item, check.kind, registry))
        .map(check => {
            const peerKinds = endKinds(model, check.recipe, check.direction === 'incoming' ? 'source' : 'target');
            const kinds = check.recipe.type === 'buildsInto' ? undefined : realizationKinds;
            const { allowed } = deploymentPeerRules(model, workspace, item, peerKinds, registry, kinds);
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
                    {canWrite && <NewElementForm model={model} kinds={[kind]} preferredFile={workspace ? model.elements[workspace]?.file : undefined} addLabel={`Add ${label.toLowerCase()}`}
                        saveLabel={`Save ${label.toLowerCase()}`} onCreated={onSelect} />}
                </section>;
            })}
        </div>
        {links && <>
            <h3>{links.selected.name}</h3>
            <DeploymentLinks {...links} direction="incoming" onPeer={onModule} />
            <DeploymentRelationship {...links} recipe={deploysTo} direction="outgoing" onPeer={onSelect} admittedKinds={realizationKinds} />
            <DeploymentRelationship {...links} recipe={deploysTo} direction="incoming" onPeer={onSelect} admittedKinds={realizationKinds} />
            <DeploymentRelationship {...links} recipe={deployedOn} direction="outgoing" onPeer={onSelect} admittedKinds={realizationKinds} />
            {/* Software components deployed on an environment or node live in Implementation, so incoming DeployedOn is not narrowed to Realization kinds. */}
            <DeploymentRelationship {...links} recipe={deployedOn} direction="incoming" onPeer={onSelect} />
            {/* The board that contains a node is Implementation's, so it is offered whatever the layer's own kinds. */}
            <NodeContainer {...links} />
            <details><summary>Source</summary><code>{links.selected.file}</code></details>
        </>}
    </section>;
}
