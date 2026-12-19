import { human } from './text.js';

/* ---------- what the MEMO ontology's layers and relationships mean, in plain words ---------- */
export const LAYERS=[
 ['operational','Use & workflows','How people use it','users'],
 ['functional','Functions','What it does','flow'],
 ['logical','Architecture','How it is structured','layers'],
 ['implementation','Hardware & software','What is built','cpu'],
 ['realization','Realization','How it is made','gear'],
 ['requirements','Requirements','What it must do','clip'],
 ['safety_risk','Risks','What could go wrong and how it is controlled','shield'],
 ['verification_validation','Verification','How we know it works','check'],
 ['cybersecurity','Cybersecurity','Threats and protections','lock'],
 ['human-factors','Usability','How people use it safely','eye'],
 ['human_factors','Usability','How people use it safely','eye'],
 ['artifacts','Documents','Records and evidence','file'],
 ['core','Shared definitions','Values and terms used across the model','box'],
 ['unknown','Other','Other model content','box']];
export const LAYER=Object.fromEntries(LAYERS.map(([k,t,s,i])=>[k,{t,s,i}]));
export const layerInfo=l=>LAYER[l]||{t:human(l),s:'',i:'box'};
// How each relationship reads from the element being shown, in the direction it is stored (source to target):
// [heading when it points out, heading when it points in, sentence when it points out, sentence when it points in].
// Two kinds share a phrase only when they are each other's inverse, so one heading never mixes unrelated links.
export const REL={
 mitigates:['Reduces','Reduced by','reduces','is reduced by'],reducedBy:['Reduced by','Reduces','is reduced by','reduces'],
 verifiedBy:['Checked by','Checks','is checked by','checks'],validates:['Validated by','Validates','is validated by','validates'],
 satisfiedBy:['Met by','Meets','is met by','meets'],
 derivesFrom:['Basis for','Derived from','is the basis for','is derived from'],derivesCyberRequirement:['Basis for','Derived from','is the basis for','is derived from'],
 realizedBy:['Built as','Builds','is built as','builds'],realizes:['Builds','Built as','builds','is built as'],
 allocatedTo:['Assigned to','Responsible for','is assigned to','is responsible for'],
 tracesRisk:['Leads to','Comes from','can lead to','can come from'],causes:['Can cause','Caused by','can cause','can be caused by'],
 performs:['Performs','Performed by','performs','is performed by'],producesEvidence:['Produces evidence','Evidence from','produces evidence for','has evidence from'],
 conformsTo:['Conforms to','Conformed to by','conforms to','is conformed to by'],
 independentOf:['Independent of','Independent of','is independent of','is independent of'],succession:['Followed by','Follows','is followed by','follows'],
 flow:['Sends to','Receives from','sends to','receives from'],requires:['Requires','Required by','requires','is required by'],
 dependency:['Depends on','Needed by','depends on','is needed by'],buildsInto:['Builds into','Built from','builds into','is built from'],
 deployedOn:['Runs on','Runs','runs on','runs'],deploysTo:['Deploys to','Receives','deploys to','receives'],hostedBy:['Hosted by','Hosts','is hosted by','hosts'],
 hasFailureMode:['Can fail by','Failure mode of','can fail by','is a way to fail for'],detectedBy:['Detected by','Detects','is detected by','detects'],
 estimatedFor:['Estimated for','Estimate','estimates the risk of','has its risk estimated in'],assessedAgainst:['Assessed against','Assesses','is assessed against','is used to assess'],
 tracesToDocument:['Recorded in','Records','is recorded in','records'],realizesUseCase:['Carries out','Carried out by','carries out','is carried out by'],
 realizedByScenario:['Carried out by','Carries out','is carried out by','carries out'],containsEvent:['Contains','Part of','contains','is part of'],
 participatesIn:['Takes part in','Involves','takes part in','involves'],impactsSafety:['Affects safety of','Safety affected by','affects the safety of','has its safety affected by'],
 threatenedBy:['Threatened by','Threatens','is threatened by','threatens'],exploits:['Exploits','Exploited by','exploits','is exploited by'],
 heldBy:['Held by','Holds','is held by','holds'],hasSubject:['About','Subject of','is about','is the subject of'],
 scopedTo:['Applies to','Covered by','applies to','is covered by'],subsets:['Refines','Refined by','refines','is refined by'],
 testedByUsability:['Usability tested by','Tests usability of','has its usability tested by','tests the usability of'],
 commitsUseError:['Can make use error','Use error made by','can make the use error','can be made by'],
 evaluatedIn:['Evaluated in','Evaluates','is evaluated in','evaluates'],inputToGate:['Feeds','Fed by','feeds','is fed by'],
 includesStep:['Includes','Step of','includes','is a step of'],enablesUseCase:['Enables','Enabled by','enables','is enabled by'],
 requiresCapability:['Needs capability','Capability needed by','needs the capability','is a capability needed by'],
 appliesInContext:['Context for','Used in context','is the context for','is used in'],
 interactsInContext:['Interacts with','Interacted with by','interacts with','is interacted with by'],
 crossesTrustBoundary:['Crossed by','Crosses','is crossed by','crosses'],governs:['Governs','Governed by','governs','is governed by'],
 weighedAgainst:['Weighed against','Weighed against','is weighed against','is weighed against'],producesEvent:['Produces','Produced by','produces','is produced by'],
 assumes:['Assumes','Assumed by','assumes','is assumed by'],variant:['Has variant','Variant of','has the variant','is a variant of']};
export const CONNECT=/interface|exchange|connect|transfer|connector|bind/i;
export const relPhrase=(k,out)=>CONNECT.test(k)?'Connects to':REL[k]?REL[k][out?0:1]:(out?human(k):human(k)+' (from)');
export const SEV=v=>/catastroph|critical|serious|high|major/i.test(v)?'hi':/moderate|medium/i.test(v)?'md':/minor|negligible|low/i.test(v)?'lo':'';
export const KEYATTR=/severity|probability|criticality|status|priority|acceptance|safetyClass|riskLevel|result|verdict|method|requirementType|actorKind|channelRole|responsibility/i;

