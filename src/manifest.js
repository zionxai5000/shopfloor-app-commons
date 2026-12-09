export const DEMO_AUTHOR = 'FL-204';
export const DEMO_REVIEWER = 'IT-017';

const STATION_IDS = ['KS-04', 'KS-06', 'HB-02', 'PS-12', 'OB-01', 'WB-02'];
const READ_SCOPES = ['station:read', 'synthetic-cui:read', 'pattern:invoke'];
export const PRINCIPALS = Object.freeze({
  [DEMO_AUTHOR]: Object.freeze({ name: 'Casey Lin', role: 'Floor lead' }),
  [DEMO_REVIEWER]: Object.freeze({ name: 'Morgan Ruiz', role: 'IT reviewer' }),
});

const REQUIRED = {
  'station-gate': ['dc-jobs', 'dc-parts', 'dc-tools', 'dc-drawings', 'dc-quals', 'ui-station', 'ui-exception', 'ui-kpi'],
  gemba: ['ui-gemba', 'dc-jobs'],
  generic: [],
};

export const validVersion = (value) => typeof value === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value);
export const nonblank = (value) => typeof value === 'string' && Boolean(value.trim());
const validId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]*$/.test(value);
const own = (object, key) => Object.hasOwn(object, key);
const AI_FIELDS = {
  rmf: ['govern', 'map', 'measure', 'manage'],
  iso42001: ['policy', 'impact', 'operations', 'performance'],
  rai: ['responsible', 'equitable', 'traceable', 'reliable', 'governable'],
};

function validAI(profile) {
  return ['low', 'moderate', 'high'].includes(profile?.risk)
    && Object.entries(AI_FIELDS).every(([framework, fields]) => fields.every((field) =>
      [framework === 'rai' ? 'pass' : 'covered', 'partial', 'gap'].includes(profile[framework]?.[field])));
}

export function sameIds(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const sorted = [...right].sort();
  return [...left].sort().every((id, index) => id === sorted[index]);
}

export function catalogManifest(blockIds, blocks) {
  if (!Array.isArray(blockIds)) return [];
  return blockIds.map((id) => ({ id, version: blocks.find((block) => block?.id === id)?.version }));
}

export function manifestFingerprint(manifest) {
  return Array.isArray(manifest)
    ? JSON.stringify(manifest.map((ref) => [ref?.id, ref?.version]).sort(([a], [b]) => String(a).localeCompare(String(b))))
    : '';
}

export function blockReviewSubject(block) {
  return JSON.stringify([
    block.id, block.version, block.name, block.owner, block.summary, block.sourceAppId, block.sourceAppVersion,
    manifestFingerprint(block.dependencies),
  ]);
}

export function validBlockReview(block) {
  const review = block?.review;
  return review?.actor === DEMO_REVIEWER && block.owner !== PRINCIPALS[DEMO_REVIEWER].name
    && Number.isFinite(Date.parse(review.at)) && review.subject === blockReviewSubject(block)
    && ((block.status === 'approved' && review.decision === 'approve')
      || (block.status === 'rejected' && review.decision === 'reject'));
}

export function blockPermissionScopes(block) {
  return [...new Set([
    'station:read',
    ...(block.cui ? ['synthetic-cui:read'] : []),
    ...(block.ai ? ['pattern:invoke'] : []),
    ...(Array.isArray(block.permissions) ? block.permissions : []),
  ])];
}

export function validateManifest(subject, blocks, {
  allowUnpinned = false,
  actor = DEMO_AUTHOR,
  catalogOnly = false,
} = {}) {
  const errors = new Set();
  const expanded = new Map();
  const available = new Map();
  const ambiguous = new Set();
  if (!Array.isArray(blocks)) return { ok: false, errors: ['Catalog is unavailable.'], manifest: [], expanded: [] };

  for (const block of blocks) {
    if (!validId(block?.id)) continue;
    if (available.has(block.id)) ambiguous.add(block.id);
    available.set(block.id, block);
  }

  const principal = own(PRINCIPALS, actor) ? PRINCIPALS[actor] : null;
  if (!principal) errors.add('A recognized synthetic identity is required.');
  if (!catalogOnly) {
    if (!STATION_IDS.includes(subject?.station)) errors.add('Select an authorized station.');
    if (!own(REQUIRED, subject?.runner)) errors.add('Select a supported runtime.');
  }

  const ids = subject?.blockIds;
  const manifest = subject?.manifest === undefined && allowUnpinned ? catalogManifest(ids, blocks) : subject?.manifest;
  if (!Array.isArray(ids) || ids.length === 0 || ids.some((id) => !validId(id)) || new Set(ids).size !== ids.length) {
    errors.add('Select at least one distinct catalog block.');
  }
  if (!Array.isArray(manifest) || !sameIds(ids, manifest.map((ref) => ref?.id))) {
    errors.add('Each selected block must have a matching version pin.');
  }

  const visited = new Map();
  const visiting = new Set();
  function visit(ref) {
    const id = ref?.id;
    if (!validId(id)) {
      errors.add('A dependency has an invalid block ID.');
      return;
    }
    const block = available.get(id);
    if (!block || ambiguous.has(id)) {
      errors.add(ambiguous.has(id) ? `${id} has conflicting catalog records.` : `${id} is missing from the catalog.`);
      return;
    }
    if (!validVersion(ref.version) || ref.version !== block.version) {
      errors.add(`${id} requires the current catalog version (${block.version}).`);
      return;
    }
    if (visiting.has(id)) {
      errors.add(`Circular catalog dependency at ${id}.`);
      return;
    }
    if (visited.has(id)) return;
    visited.set(id, block);
    if (block.status !== 'approved') {
      errors.add(`${id} is ${block.status === 'rejected' ? 'rejected' : 'awaiting catalog approval'}.`);
    } else if (!nonblank(block.owner) || block.auditTrail !== true
      || !Array.isArray(block.history)
      || !block.history.some((event) => event?.version === block.version && nonblank(event.note))
      || ((block.category === 'Composed' || block.id === 'ui-coat') && !validBlockReview(block))
      || !Array.isArray(block.isa95) || block.isa95.length === 0 || block.isa95.some((level) => !['L2', 'L3', 'L4'].includes(level))) {
      errors.add(`${id} lacks valid catalog review or operating scope evidence.`);
    } else if ((block.ai && !validAI(block.ai)) || (block.category === 'AI patterns' && !block.ai)) {
      errors.add(`${id} has invalid AI evaluation metadata.`);
    } else {
      expanded.set(id, block);
    }

    if (block.permissions !== undefined && !Array.isArray(block.permissions)) {
      errors.add(`${id} has invalid permission metadata.`);
    }
    const scopes = blockPermissionScopes(block);
    if (!principal || scopes.some((scope) => !READ_SCOPES.includes(scope))) {
      errors.add(`The synthetic identity cannot grant ${id} the requested permissions.`);
    }

    const dependencies = block.dependencies ?? [];
    if (!Array.isArray(dependencies) || (block.category === 'Composed' && (
      dependencies.length < 2 || !sameIds(block.composedOf, dependencies.map((item) => item?.id))
    ))) {
      errors.add(`${id} has incomplete dependency pins.`);
      return;
    }
    if (new Set(dependencies.map((item) => item?.id)).size !== dependencies.length) {
      errors.add(`${id} repeats a dependency.`);
      return;
    }

    visiting.add(id);
    for (const dependency of dependencies) visit(dependency);
    visiting.delete(id);
  }

  if (Array.isArray(manifest)) for (const ref of manifest) visit(ref);

  if (!catalogOnly && own(REQUIRED, subject?.runner)) {
    for (const id of REQUIRED[subject.runner]) {
      if (!expanded.has(id)) errors.add(`The ${subject.runner} runtime requires ${id}.`);
    }
  }

  return { ok: errors.size === 0, errors: [...errors], manifest: Array.isArray(manifest) ? manifest : [], expanded: [...expanded.values()] };
}
