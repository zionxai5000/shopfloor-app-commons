import './architecture.css';

export const architectureNodes = {
  people: {
    title: 'Manufacturing personnel',
    summary: 'Start with a station problem',
    maturity: 'Synthetic scenario',
    purpose: 'Turn a local problem at kit staging into a bounded app request. At KS-04 the floor lead needs to know which scheduled operations have everything they need before a crew arrives.',
    inputs: 'Station, shift, scheduled operation, user role, and the floor team’s description of the delay.',
    outputs: 'A station-scoped app brief with the decisions, resources, and exception owners the app needs to surface.',
    dependencies: 'Manufacturing engineering owns the workflow. Production, quality, and tool-crib staff own their respective records and actions.',
    implementation: 'The prototype uses a fixed floor-lead persona and a synthetic KS-04 workload. Production would derive identity and station scope from enterprise sign-in and personnel assignments.',
    controls: 'A local problem statement grants no new system permissions. The requested action must stay within the role, station, and record scope.',
    value: 'Give the crew a clear way to surface process friction and identify who can resolve it.',
  },
  catalog: {
    title: 'Approved block catalog',
    summary: 'Find versioned components',
    maturity: 'Prototype catalog · simulated approvals',
    purpose: 'Make connector, UI, and optional model patterns reusable with an explicit owner and review scope.',
    inputs: 'A block identifier and version, owner, permissions, dependencies, review status, and evidence.',
    outputs: 'A candidate set of components and the control evidence that can be reused within each component’s approved scope.',
    dependencies: 'Named maintainers, the governed semantic layer, compatibility rules, and a shared review process.',
    implementation: 'The prototype ships a catalog with example versions and review metadata. A production catalog would reference signed packages, versioned schemas, and CI/CD test evidence.',
    controls: 'Unknown, unapproved, incompatible, and out-of-scope blocks are rejected. Review of a block covers its documented scope. A composition still needs review.',
    value: 'Use the same job, tool, and parts definitions across stations while giving teams a predictable set of components to build with.',
  },
  compose: {
    title: 'Discover & compose',
    summary: 'Assemble a station app',
    maturity: 'Implemented in prototype',
    purpose: 'Use a preset or simple text request to assemble a local kit-staging app from the catalog.',
    inputs: 'The station brief, catalog versions, connector scopes, and app owner.',
    outputs: 'A proposed manifest with station scope, pinned blocks, dependencies, and the reason each block was selected.',
    dependencies: 'An approved block catalog and semantic contracts for work orders, people, tools, materials, and revisions.',
    implementation: 'The default matcher selects blocks deterministically in the browser. The guided demo uses a fixed kit-staging recipe.',
    controls: 'A recommendation has draft status. Validation rechecks the selected blocks and their requested permissions before use.',
    value: 'Make a working station prototype with familiar components and a reviewable record of how it was assembled.',
  },
  validation: {
    title: 'Validation & governance',
    summary: 'Check scope and evidence',
    maturity: 'Prototype checks · production enforcement proposed',
    purpose: 'Decide whether a composition can run locally and what a promotion reviewer still needs to see.',
    inputs: 'Versioned manifest, catalog approval records, dependency graph, requested permissions, test results, and open control gaps.',
    outputs: 'A validation decision with specific gaps, reusable evidence by control scope, and review requirements.',
    dependencies: 'A policy owner, approval queue, catalog metadata, and scoped evidence from tests and reviewers.',
    implementation: 'The prototype evaluates manifest and lifecycle rules locally. Production would enforce those rules server-side with RBAC for role privileges, ABAC for site and record scope, and auditable reviewer decisions.',
    controls: 'Review the exact version being promoted. Require a named owner, applicable checks, and resolved required gaps. Framework mappings are illustrative.',
    value: 'Focus scarce IT, quality, and engineering review capacity on the changes that need an explicit decision.',
  },
  execution: {
    title: 'Application execution',
    summary: 'Evaluate kit readiness',
    maturity: 'Deterministic prototype · synthetic records',
    purpose: 'Evaluate whether the planned operation has the resources and evidence it needs. In the demo, drill DR-114 fails the calibration check for WO-4412 / OP-20.',
    inputs: 'Scheduled operation, station, assigned person and qualifications, tools and calibration, material quantities, drawing revision, predecessors, and quality holds.',
    outputs: 'A readiness result with named blockers, an exception owner, and the result after a permitted source-record change.',
    dependencies: 'The approved manifest, governed source records, and designated owners such as the tool crib.',
    implementation: 'Pure deterministic rules evaluate each required input. In the synthetic workflow, a tool-crib actor assigns available replacement DR-208 and the gate re-evaluates.',
    controls: 'Missing, stale, invalid, or conflicting critical input blocks readiness. An app can report operational readiness. Formal release stays with the authoritative manufacturing workflow, and AI has no override authority.',
    value: 'Show the reason an operation is blocked before the crew stages the job, and route the exception to the right owner.',
  },
  monitoring: {
    title: 'Monitoring & Lean value',
    summary: 'Observe blockers and flow',
    maturity: 'Illustrative measures',
    purpose: 'Record where work waits and give a local improvement team evidence to investigate recurring constraints.',
    inputs: 'Readiness decisions, blocker categories, exception decisions, usage events, and measurement assumptions.',
    outputs: 'An exception history and synthetic indicators with denominators and assumptions displayed alongside them.',
    dependencies: 'Consistent event IDs and timestamps, reason codes, shift boundaries, and a clearly defined comparison period.',
    implementation: 'The browser computes example indicators from the scenario. Production would correlate versioned runtime events with operational telemetry and an auditable metric model.',
    controls: 'Distinguish scenario counts and projected time from measured savings. Production should retain the calculation definition, record provenance, and data access policy.',
    value: 'Identify whether expired tools, shortages, revisions, or qualifications are driving the queue before investing in a countermeasure.',
  },
  registry: {
    title: 'Application registry',
    summary: 'Register, promote, retire',
    maturity: 'Prototype lifecycle · simulated decisions',
    purpose: 'Give every app a traceable owner, release, station, and lifecycle so useful work can be supported and unsafe or obsolete versions can be retired.',
    inputs: 'Pinned manifest, owner, station, validation result, usage evidence, reviewer decision, and parent version for forks.',
    outputs: 'A catalogued app version, lifecycle state, lineage, and an audit event for each transition.',
    dependencies: 'A reviewer, registry integrity checks, current dependency and usage information, and a team willing to support promoted versions.',
    implementation: 'The prototype stores local lifecycle records in browser storage. Production would require authenticated transactions, an immutable history, controlled deployments, and a rollback path.',
    controls: 'A fork keeps lineage and goes through its own assessment. Promotion needs a separate decision. Retirement checks elapsed inactivity and active downstream dependencies.',
    value: 'Share a useful station app with another team while keeping accountability for updates and retirement.',
  },
  'paved-road': {
    title: 'Corporate IT paved road',
    summary: 'Identity, gateways & delivery',
    maturity: 'Production design proposed',
    purpose: 'Provide one managed path for identity, data access, deployment, optional AI, and operational support.',
    inputs: 'Enterprise identity claims, application manifest, approved connectors, policy revision, and requests from the execution environment.',
    outputs: 'Scoped access decisions, gateway-mediated requests, versioned deployment artifacts, and correlated audit events.',
    dependencies: 'Enterprise SSO, API gateway, server-side policy service, secrets manager, model gateway, observability, and controlled CI/CD.',
    implementation: 'The prototype displays these control surfaces and uses a simulated persona. Production would use per-app identities, centrally managed secrets, approved deployment pipelines, and an approved model gateway with budget and content policies.',
    controls: 'Apply RBAC and ABAC at the server boundary. Route approved model traffic through the gateway, log policy decisions, and require evidence before advancing environments.',
    value: 'Give local teams a short path to deployment while Corporate IT retains a consistent support and control model.',
  },
  semantic: {
    title: 'Governed semantic layer',
    summary: 'Resolve authoritative context',
    maturity: 'Synthetic object model · production integration proposed',
    purpose: 'Use shared identifiers and versioned relationships for work orders, operations, stations, people, tools, material and quality records.',
    inputs: 'Approved connector events or reads, source identifiers, effective timestamps, revisions, and data stewardship rules.',
    outputs: 'Typed, provenance-bearing records for readiness, including explicit missing, stale, and conflicting states.',
    dependencies: 'Source ownership, schema contracts, canonical identifiers, versioned transformation rules, and event freshness thresholds.',
    implementation: 'The demonstration uses local synthetic records. A Palantir Ontology could represent objects, links, and governed actions. Databricks could curate source data products with lineage. Both are candidate technologies.',
    controls: 'Resolve source precedence explicitly and propagate uncertainty. Separate read access from any write authority and test schema compatibility before promotion.',
    value: 'Keep a floor team’s definition of “calibrated drill” consistent with the records quality and tool-crib staff rely on.',
  },
  integrations: {
    title: 'ArsenalOS, Forge & enterprise',
    summary: 'Proposed source integrations',
    maturity: 'Conceptual integrations',
    purpose: 'Position Commons alongside ArsenalOS as the broader industrial ecosystem and Forge as the proposed manufacturing execution, maintenance, and quality integration surface.',
    inputs: 'Potential operation and maintenance context from manufacturing systems, engineering revisions from PLM, material allocations from ERP, and disposition from QMS.',
    outputs: 'Proposed contextual records and events flowing to the semantic layer. Routed exception references can return to an authorized workflow after interface and authority review.',
    dependencies: 'Enterprise integration agreements, source-system owners, documented interfaces, identity federation, and policy-approved connector scopes.',
    implementation: 'The public site runs on synthetic fixtures. A production design would use approved APIs and event-driven adapters with schema checks, retry, and reconciliation. Actual interfaces and deployment topology require discovery with system owners.',
    controls: 'Maintain authoritative ownership of release, revision, and quality dispositions. Validate freshness and provenance and require the source system’s permission for updates.',
    value: 'Add focused station experiences that use enterprise context while ERP, PLM, MES, and QMS continue their authoritative work.',
  },
};

export const architectureDetailFields = [
  ['purpose', 'Purpose'],
  ['inputs', 'Inputs'],
  ['outputs', 'Outputs'],
  ['dependencies', 'Dependencies'],
  ['implementation', 'Technical implementation'],
  ['controls', 'Controls'],
  ['value', 'Manufacturing value'],
];

function FlowArrow({ name, direction = 'right', label }) {
  return (
    <span className={`commons-arch-arrow commons-arch-arrow--${direction} commons-arch-arrow--${name}`} role="img" aria-label={label}>
      <span aria-hidden="true" />
    </span>
  );
}

export function ArchitectureDetails({ node }) {
  return (
    <>
      <p className="commons-arch-maturity">{node.maturity}</p>
      <dl className="commons-arch-detail">
        {architectureDetailFields.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>{node[key]}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export default function Architecture({ activeId, onSelect, compact = false }) {
  function node(id) {
    const { title, summary } = architectureNodes[id];
    return (
      <button
        className={`commons-arch-node commons-arch-node--${id}`}
        type="button"
        data-architecture-node={id}
        aria-current={activeId === id ? 'true' : undefined}
        onClick={(event) => onSelect(id, event.currentTarget)}
      >
        <span className="commons-arch-node-title">{title}</span>
        <span className="commons-arch-node-summary">{summary}</span>
      </button>
    );
  }

  return (
    <section className={compact ? 'commons-arch commons-arch--compact' : 'commons-arch'} aria-label="Commons master architecture">
      <div className="commons-arch-board">
        <div className="commons-arch-lane">
          <div className="commons-arch-lane-heading">
            <h2>Design &amp; govern</h2>
            <p>Select a component for details</p>
          </div>
          <div className="commons-arch-flow commons-arch-flow--build">
            {node('people')}
            <FlowArrow name="discover" label="Station problem guides catalog discovery" />
            {node('catalog')}
            <FlowArrow name="select" label="Approved block versions flow into composition" />
            {node('compose')}
            <FlowArrow name="submit" label="Composition submits the proposed manifest for validation" />
            {node('validation')}
          </div>
        </div>
        <div className="commons-arch-handoff commons-arch-handoff--validated">
          <span aria-hidden="true">Validated manifest</span>
          <FlowArrow name="validated" direction="down" label="Validated manifest configures application execution" />
        </div>
        <div className="commons-arch-lane">
          <h2>Run &amp; improve</h2>
          <div className="commons-arch-flow commons-arch-flow--run">
            {node('execution')}
            <FlowArrow name="observe" direction="left" label="Runtime sends decisions and exceptions to monitoring" />
            {node('monitoring')}
            <FlowArrow name="review" direction="left" label="Usage and value evidence informs registry decisions" />
            {node('registry')}
          </div>
        </div>
        <div className="commons-arch-handoff commons-arch-handoff--context">
          <span aria-hidden="true">Policy &amp; source records</span>
          <FlowArrow name="context" direction="up" label="Enterprise policy and governed source records inform execution" />
        </div>
        <div className="commons-arch-lane commons-arch-lane--foundation">
          <h2>Enterprise foundation</h2>
          <div className="commons-arch-flow commons-arch-flow--foundation">
            {node('paved-road')}
            <FlowArrow name="policy" label="Paved road applies access policy to the governed semantic layer" />
            {node('semantic')}
            <FlowArrow name="source" direction="left" label="Approved enterprise connector records feed the semantic layer" />
            {node('integrations')}
          </div>
        </div>
      </div>
    </section>
  );
}
