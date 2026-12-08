import { composeBlock, promotionReadiness, seedApps, seedBlocks, STATIONS } from './model.js';
import {
  DEMO_AUTHOR, DEMO_REVIEWER, PRINCIPALS, blockReviewSubject, catalogManifest,
  manifestFingerprint, nonblank, sameIds, validBlockReview, validateManifest,
} from './manifest.js';

export { DEMO_AUTHOR, DEMO_REVIEWER, PRINCIPALS, validBlockReview, validateManifest };
export const DEMO_DAY = '2026-12-08';
export const DEMO_WEEK = '2026-12-07';
const DEMO_EVENT = DEMO_DAY + 'T06:30:00.000Z';
const DAY = 86_400_000;

function utcDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

export function elapsedDays(from, asOf = DEMO_DAY) {
  const elapsed = (utcDate(asOf) - utcDate(from)) / DAY;
  return elapsed >= 0 ? elapsed : null;
}

function appSubject(app) {
  return JSON.stringify([
    app.id, app.name, app.owner, app.station, app.team, app.runner, app.version, app.createdBy,
    app.parentId, app.parentVersion, manifestFingerprint(app.manifest),
  ]);
}

function validEvidence(evidence, app) {
  return evidence?.actor === DEMO_REVIEWER && app.createdBy !== DEMO_REVIEWER
    && app.owner !== PRINCIPALS[DEMO_REVIEWER].name && Number.isFinite(Date.parse(evidence.at))
    && evidence.subject === appSubject(app);
}

export function validAppApproval(app) {
  return Boolean(app && validEvidence(app.approval, app));
}

export function validAppPromotion(app) {
  return validAppApproval(app) && validEvidence(app.promotion, app)
    && Date.parse(app.promotion.at) >= Date.parse(app.approval.at);
}

function appEvidence(app, at = DEMO_EVENT) {
  return { actor: DEMO_REVIEWER, at, subject: appSubject(app) };
}

export function seedGovernance() {
  const blocks = seedBlocks().map((block) => ({ ...block, dependencies: block.dependencies || [], review: null }));
  const original = seedApps();
  const apps = original.map((app) => {
    const normalized = {
      ...app,
      manifest: catalogManifest(app.blockIds, blocks),
      parentVersion: original.find((parent) => parent.id === app.parentId)?.version || null,
      createdBy: null,
      lastUsedAt: new Date(utcDate(DEMO_DAY) - app.lastUsedDaysAgo * DAY).toISOString().slice(0, 10),
      usageWeek: DEMO_WEEK,
      weeklyUses: app.lastUsedDaysAgo > 1 ? 0 : app.weeklyUses,
      approval: null,
      promotion: null,
      archivedAt: null,
    };
    if (app.status !== 'promoted') return normalized;
    const approval = appEvidence(normalized);
    return { ...normalized, approval, promotion: approval };
  });
  return { apps, blocks };
}

function failure(state, ...errors) {
  return { state, result: { ok: false, errors } };
}

function success(state, item, key = 'app') {
  return { state, result: { ok: true, id: item.id, [key]: item, errors: [] } };
}

function event(actor, message) {
  return {
    id: `L-${globalThis.crypto.randomUUID()}`,
    at: DEMO_EVENT,
    message: `${PRINCIPALS[actor].name} ${message}`,
  };
}

function withLog(state, actor, message) {
  return { ...state, logs: [event(actor, message), ...state.logs].slice(0, 40) };
}

function appChange(state, app, actor, description, changes) {
  const changed = {
    ...app,
    ...changes,
    history: [{ version: app.version, at: DEMO_EVENT, actor: PRINCIPALS[actor].name, event: description }, ...app.history].slice(0, 200),
  };
  return success(withLog({
    ...state,
    apps: state.apps.map((item) => item.id === changed.id ? changed : item),
  }, actor, `${description} “${changed.name}” v${changed.version}.`), changed);
}

function freshApp({ name, prompt, station, runner, blockIds, manifest, owner, actor, parent }) {
  const version = '0.1.0';
  return {
    id: `app-${globalThis.crypto.randomUUID()}`,
    name,
    version,
    owner,
    station,
    team: STATIONS.find((item) => item.id === station).team,
    runner,
    blockIds: [...blockIds],
    manifest: manifest.map(({ id, version: pin }) => ({ id, version: pin })),
    parentId: parent?.id || null,
    parentVersion: parent?.version || null,
    createdBy: actor,
    origin: parent ? 'fork' : 'built',
    status: 'active',
    lastUsedAt: DEMO_DAY,
    lastUsedDaysAgo: 0,
    usageWeek: DEMO_WEEK,
    users: 0,
    weeklyUses: 0,
    approval: null,
    promotion: null,
    archivedAt: null,
    lean: parent?.lean || (runner === 'station-gate' ? 'Operational readiness' : runner === 'gemba' ? 'Open findings' : 'Usage'),
    leanNote: parent?.leanNote || 'Synthetic example',
    summary: parent ? `Fork of ${parent.name} v${parent.version}.` : prompt,
    history: [{
      version,
      at: DEMO_EVENT,
      actor: PRINCIPALS[actor].name,
      event: parent ? `Forked from ${parent.name} v${parent.version} for station reevaluation` : 'Registered a versioned manifest',
    }],
  };
}

export function registerApp(state, plan, { reuse = true, actor = DEMO_AUTHOR } = {}) {
  if (actor !== DEMO_AUTHOR) return failure(state, 'Only the synthetic floor lead can register an app.');
  if (!nonblank(plan?.appName) || plan.appName.trim().length > 100) return failure(state, 'Enter an app name of at most 100 characters.');
  const validation = validateManifest(plan, state.blocks, { actor, allowUnpinned: true });
  if (!validation.ok) return failure(state, ...validation.errors);
  const found = reuse && state.apps.find((item) => ['active', 'promoted'].includes(item.status) && item.runner === plan.runner
    && item.station === plan.station && manifestFingerprint(item.manifest) === manifestFingerprint(validation.manifest)
    && validateManifest(item, state.blocks).ok);
  if (found) return success(state, found);
  if (state.apps.length >= 100) return failure(state, 'This browser can hold up to 100 synthetic app records.');
  const app = freshApp({
    ...plan,
    name: plan.appName.trim(),
    prompt: typeof plan.prompt === 'string' ? plan.prompt.slice(0, 1500) : '',
    manifest: validation.manifest,
    owner: PRINCIPALS[actor].name,
    actor,
  });
  return success(withLog({ ...state, apps: [app, ...state.apps] }, actor, `registered “${app.name}” at ${app.station}.`), app);
}

export function submitBlock(state, request, actor = DEMO_AUTHOR) {
  if (actor !== DEMO_AUTHOR) return failure(state, 'Only the synthetic floor lead can submit a contribution.');
  if (state.blocks.length >= 100) return failure(state, 'This browser can hold up to 100 synthetic catalog records.');
  const source = state.apps.find((app) => app.id === request?.sourceAppId && ['active', 'promoted'].includes(app.status));
  if (!source || !sameIds(request?.blockIds, source.blockIds)) return failure(state, 'The contribution must match its active source manifest.');
  if (source.blockIds.length < 2 || !nonblank(request.name) || !nonblank(request.description)
    || request.name.trim().length > 100 || request.description.trim().length > 1500) {
    return failure(state, 'Name and describe a combination of at least two approved blocks.');
  }
  const validated = validateManifest(source, state.blocks, { actor });
  if (!validated.ok) return failure(state, ...validated.errors);
  const children = source.manifest.map(({ id }) => state.blocks.find((block) => block.id === id));
  const composed = {
    ...composeBlock(children, {
      name: request.name.trim(), description: request.description.trim(), owner: PRINCIPALS[actor].name,
      sourceAppId: source.id, sourceAppName: source.name,
    }),
    id: `cmp-${globalThis.crypto.randomUUID()}`,
    sourceAppVersion: source.version,
    dependencies: source.manifest.map((ref) => ({ ...ref })),
    review: null,
  };
  const changed = appChange(state, source, actor, `Submitted “${composed.name}” for catalog review`, {});
  return success({ ...changed.state, blocks: [composed, ...state.blocks] }, composed, 'block');
}

export function reviewBlock(state, id, decision, actor) {
  const block = state.blocks.find((item) => item.id === id && item.status === 'in-review');
  if (actor !== DEMO_REVIEWER || !block || block.owner === PRINCIPALS[actor].name || !['approve', 'reject'].includes(decision)) {
    return failure(state, 'A separate synthetic IT reviewer must review a pending catalog submission.');
  }
  if (decision === 'approve' && block.category === 'Composed') {
    const source = state.apps.find((app) => app.id === block.sourceAppId && app.version === block.sourceAppVersion
      && ['active', 'promoted'].includes(app.status));
    if (!source || manifestFingerprint(source.manifest) !== manifestFingerprint(block.dependencies)) {
      return failure(state, 'The source app and its versioned manifest must match the submission.');
    }
    const validation = validateManifest(source, state.blocks, { actor });
    if (!validation.ok) return failure(state, ...validation.errors);
  }
  const approved = decision === 'approve';
  const note = `${approved ? 'Approved' : 'Rejected'} by ${PRINCIPALS[actor].name} in the synthetic catalog workflow.`;
  const changed = {
    ...block,
    status: approved ? 'approved' : 'rejected',
    review: { actor, decision, at: DEMO_EVENT, subject: blockReviewSubject(block) },
    history: [{ version: block.version, date: DEMO_DAY, note }, ...block.history],
  };
  const blocks = state.blocks.map((item) => item.id === id ? changed : item);
  if (approved) {
    const validation = validateManifest({ blockIds: [id], manifest: [{ id, version: block.version }] }, blocks, { actor, catalogOnly: true });
    if (!validation.ok) return failure(state, ...validation.errors);
  }
  return success(withLog({ ...state, blocks }, actor, `${approved ? 'approved' : 'rejected'} catalog block “${block.name}”.`), changed, 'block');
}

export function forkRegisteredApp(state, id, request, actor = DEMO_AUTHOR) {
  const parent = state.apps.find((app) => app.id === id && ['active', 'promoted'].includes(app.status));
  if (actor !== DEMO_AUTHOR || !parent) return failure(state, 'Select an active parent app using the synthetic floor lead role.');
  if (state.apps.length >= 100) return failure(state, 'This browser can hold up to 100 synthetic app records.');
  if (!nonblank(request?.name) || !nonblank(request?.owner) || request.name.trim().length > 100
    || request.owner.trim().length > 100 || request.station === parent.station) {
    return failure(state, 'The fork needs a name, an accountable owner, and a different station.');
  }
  const fork = { ...parent, station: request.station };
  const validation = validateManifest(fork, state.blocks, { actor });
  if (!validation.ok) return failure(state, ...validation.errors);
  const app = freshApp({ ...fork, name: request.name.trim(), owner: request.owner.trim(), actor, parent });
  return success(withLog({ ...state, apps: [app, ...state.apps] }, actor, `forked “${parent.name}” to ${app.station}.`), app);
}

export function reviewApp(state, id, actor) {
  const app = state.apps.find((item) => item.id === id && item.status === 'active');
  if (actor !== DEMO_REVIEWER || !app || app.createdBy === actor || app.owner === PRINCIPALS[actor].name) {
    return failure(state, 'A separate synthetic IT reviewer must evaluate the active app.');
  }
  const readiness = promotionReadiness(app, state.blocks);
  if (!readiness.ok) return failure(state, ...readiness.checks.filter((item) => !item.met).map((item) => item.detail), ...readiness.report.gaps.map((gap) => gap.text));
  if (validAppApproval(app)) return success(state, app);
  return appChange(state, app, actor, 'Reviewed exact manifest and station scope for', { approval: appEvidence(app) });
}

export function promoteRegisteredApp(state, id, actor) {
  const app = state.apps.find((item) => item.id === id && item.status === 'active');
  if (actor !== DEMO_REVIEWER || !app) return failure(state, 'Only the synthetic IT reviewer can promote an active app.');
  const readiness = promotionReadiness(app, state.blocks);
  if (!validAppApproval(app) || !readiness.ok) return failure(state, 'Promotion requires matching independent review and closed applicable gaps.');
  return appChange(state, app, actor, 'Recorded synthetic promotion of', { status: 'promoted', promotion: appEvidence(app) });
}

export function archiveEligibility(app, state, asOf = DEMO_DAY) {
  const errors = [];
  const age = elapsedDays(app?.lastUsedAt, asOf);
  if (app?.status !== 'active') errors.push('Only active apps can be archived. Promoted support must be decommissioned separately.');
  if (age === null || age < 30) errors.push('Archive requires at least 30 UTC calendar days of verified inactivity.');
  if (app && state.apps.some((item) => item.parentId === app.id && item.status !== 'archived')) {
    errors.push('A registered fork still depends on this app.');
  }
  if (app && state.blocks.some((block) => {
    if (block.sourceAppId !== app.id) return false;
    if (block.status === 'in-review') return true;
    return block.status === 'approved' && state.apps.some((consumer) => consumer.status !== 'archived'
      && validateManifest(consumer, state.blocks).expanded.some((item) => item.id === block.id));
  })) {
    errors.push('A pending or in-use catalog contribution still depends on this app.');
  }
  return { ok: errors.length === 0, errors, age };
}

export function archiveRegisteredApp(state, id, actor = DEMO_AUTHOR) {
  const app = state.apps.find((item) => item.id === id);
  if (!app || actor !== DEMO_AUTHOR) return failure(state, 'Select an app using the synthetic floor lead role.');
  const eligibility = archiveEligibility(app, state);
  if (!eligibility.ok) return failure(state, ...eligibility.errors);
  return appChange(state, app, actor, 'Archived', { status: 'archived', archivedAt: DEMO_DAY, approval: null, promotion: null });
}

export function restoreRegisteredApp(state, id, actor = DEMO_AUTHOR) {
  const app = state.apps.find((item) => item.id === id && item.status === 'archived');
  if (!app || actor !== DEMO_AUTHOR) return failure(state, 'Select an archived app using the synthetic floor lead role.');
  const validation = validateManifest(app, state.blocks, { actor });
  if (!validation.ok) return failure(state, ...validation.errors);
  if (app.parentId && !state.apps.some((item) => item.id === app.parentId && item.version === app.parentVersion && item.status !== 'archived')) {
    return failure(state, 'Restore the matching parent app before restoring the fork.');
  }
  return appChange(state, app, actor, 'Restored for station reevaluation', {
    status: 'active', archivedAt: null, approval: null, promotion: null,
  });
}

export function recordAppUse(state, id, actor = DEMO_AUTHOR) {
  const app = state.apps.find((item) => item.id === id && ['active', 'promoted'].includes(item.status));
  if (actor !== DEMO_AUTHOR || !app) return failure(state, 'Choose an available app using the synthetic floor lead role.');
  const validation = validateManifest(app, state.blocks, { actor });
  if (!validation.ok) return failure(state, ...validation.errors);
  const changed = {
    ...app,
    users: Math.max(1, app.users),
    weeklyUses: (app.usageWeek === DEMO_WEEK ? app.weeklyUses : 0) + 1,
    usageWeek: DEMO_WEEK,
    lastUsedAt: DEMO_DAY,
    lastUsedDaysAgo: 0,
  };
  return success(withLog({
    ...state, apps: state.apps.map((item) => item.id === id ? changed : item),
  }, actor, `opened “${app.name}” at ${app.station}.`), changed);
}
