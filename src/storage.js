import { INSPECTION, STATIONS, composeBlock, promotionReadiness, seedFindings, seedJobs, seedLogs } from './model.js';
import { DEMO_DAY, DEMO_WEEK, archiveEligibility, elapsedDays, seedGovernance, validAppApproval, validAppPromotion, validBlockReview } from './governance.js';
import { DEMO_AUTHOR, PRINCIPALS, catalogManifest, manifestFingerprint, validateManifest, validVersion } from './manifest.js';
import { replayReadinessActions } from './readiness.js';

export const STORAGE_KEY = 'commons.demo.v1';
const STORAGE_VERSION = 2;
const DAY_MS = 86_400_000;
const MAX_SNAPSHOT = 750_000;
const stationIds = new Set(STATIONS.map(({ id }) => id));
const inspectionIds = new Set(INSPECTION.map(({ id }) => id));
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const hasText = (value, max = 500) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const hasId = (value) => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/.test(value);
const dateOnly = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const count = (value) => Number.isInteger(value) && value >= 0 && value <= 100_000;
const unique = (records) => new Set(records.map(({ id }) => id)).size === records.length;
const historyOk = (history, validator) => Array.isArray(history) && history.length > 0
  && history.length <= 200 && history.every((entry) => isRecord(entry) && validator(entry));
const appHistoryOk = (history) => historyOk(history, ({ version, at, actor, event }) =>
  validVersion(version) && hasText(at, 100) && hasText(actor, 120) && hasText(event, 1_000));
const blockHistoryOk = (history) => historyOk(history, ({ version, date, note }) =>
  validVersion(version) && hasText(date, 100) && hasText(note, 1_000));

export function validFinding(finding) {
  return isRecord(finding) && hasId(finding.id) && hasText(finding.text, 2_000) && hasText(finding.owner, 120)
    && stationIds.has(finding.station) && dateOnly(finding.due)
    && ['Flow', 'Quality', 'Safety'].includes(finding.severity) && ['open', 'done'].includes(finding.status);
}

export function freshState() {
  const { apps, blocks } = seedGovernance();
  return {
    version: STORAGE_VERSION,
    jobs: seedJobs(),
    findings: seedFindings(),
    blocks,
    apps,
    inspection: {},
    scheduleHours: 3,
    logs: seedLogs(),
  };
}

function readFindings(value, fallback) {
  if (!Array.isArray(value) || value.length > 100 || !value.every(validFinding) || !unique(value)) return fallback;
  return value.map(({ id, text, owner, station, due, severity, status }) =>
    ({ id, text, owner, station, due, severity, status }));
}

function readInspection(value) {
  return isRecord(value)
    ? Object.fromEntries(Object.entries(value).filter(([key, set]) => inspectionIds.has(key) && typeof set === 'boolean'))
    : {};
}

function readLogs(value, fallback) {
  if (!Array.isArray(value) || value.length > 40 || !value.every((row) =>
    isRecord(row) && hasId(row.id) && hasText(row.at, 100) && hasText(row.message, 1_000)) || !unique(value)) return fallback;
  return value.map(({ id, at, message }) => ({ id, at, message }));
}

function readJobs(value, baseline) {
  if (!Array.isArray(value) || value.length !== baseline.length || !value.every((job) => isRecord(job) && hasId(job.id))
      || !unique(value)) return baseline;
  const saved = new Map(value.map((job) => [job.id, job.readinessHistory]));
  return baseline.map((seed) => replayReadinessActions(seed, saved.get(seed.id)));
}

function baseAppValid(app) {
  return isRecord(app) && hasId(app.id) && hasText(app.name, 120) && hasText(app.owner, 120)
    && stationIds.has(app.station) && validVersion(app.version) && ['active', 'archived', 'promoted'].includes(app.status)
    && ['seed', 'fork', 'built'].includes(app.origin) && (app.parentId === null || hasId(app.parentId))
    && Array.isArray(app.blockIds) && app.blockIds.length > 0 && app.blockIds.length <= 40 && app.blockIds.every(hasId)
    && count(app.users) && count(app.weeklyUses) && appHistoryOk(app.history)
    && hasText(app.lean, 80) && typeof app.leanNote === 'string' && app.leanNote.length <= 2_000
    && typeof app.summary === 'string' && app.summary.length <= 2_000;
}

function pickApp(app) {
  const {
    id, name, owner, station, users, weeklyUses, status, version, blockIds, runner,
    parentId, origin, lean, leanNote, summary, history, parentVersion, manifest,
    approval, promotion, lastUsedAt, lastUsedDaysAgo, archivedAt, usageWeek, createdBy,
  } = app;
  return {
    id, name, owner, station, users, weeklyUses, status, version, blockIds, runner,
    team: STATIONS.find((candidate) => candidate.id === station).team,
    parentId, origin, lean, leanNote, summary,
    history: history.map(({ version, at, actor, event }) => ({ version, at, actor, event })),
    parentVersion, manifest: manifest.map(({ id, version }) => ({ id, version })),
    approval: appEvidence(approval), promotion: appEvidence(promotion),
    lastUsedAt, lastUsedDaysAgo, archivedAt, usageWeek, createdBy,
  };
}

function appEvidence(evidence) {
  if (evidence === null) return null;
  const { actor, at, subject } = evidence;
  return { actor, at, subject };
}

function lineageValid(app, byId) {
  if ((app.origin === 'fork') !== Boolean(app.parentId)) return false;
  const seen = new Set([app.id]);
  let child = app;
  while (child.parentId) {
    const parent = byId.get(child.parentId);
    if (!parent || seen.has(parent.id) || child.parentVersion !== parent.version
        || (parent.status === 'archived' && child.status !== 'archived')) return false;
    seen.add(parent.id);
    child = parent;
  }
  return true;
}

function readApps(value, baseline, blocks) {
  if (!Array.isArray(value) || value.length > 100 || !value.every(baseAppValid) || !unique(value)) return null;
  const baselineMap = new Map(baseline.map((app) => [app.id, app]));
  const byId = new Map(value.map((app) => [app.id, app]));
  if (baseline.some(({ id }) => !byId.has(id))) return null;
  const valid = value.every((app) => {
    const fixture = baselineMap.get(app.id);
    const team = STATIONS.find((station) => station.id === app.station).team;
    if (app.team !== team || app.createdBy !== (fixture ? null : DEMO_AUTHOR)) return false;
    if (fixture && (
      ['name', 'owner', 'station', 'version', 'runner', 'parentId', 'origin'].some((key) => app[key] !== fixture[key])
      || manifestFingerprint(app.manifest) !== manifestFingerprint(fixture.manifest)
    )) return false;
    if (!dateOnly(app.lastUsedAt) || app.usageWeek !== DEMO_WEEK
        || elapsedDays(app.lastUsedAt) !== app.lastUsedDaysAgo || (app.lastUsedAt < DEMO_WEEK && app.weeklyUses > 0)
        || (app.parentId === null && app.parentVersion !== null)
        || (app.status === 'archived' ? app.archivedAt !== DEMO_DAY : app.archivedAt !== null)
        || !lineageValid(app, byId) || !validateManifest(app, blocks).ok) return false;
    if (app.status === 'archived' && !archiveEligibility({ ...app, status: 'active' }, { apps: value, blocks }, app.archivedAt).ok) return false;
    if (app.approval !== null && (!validAppApproval(app) || !promotionReadiness(app, blocks).ok)) return false;
    if (app.status === 'promoted') return validAppPromotion(app);
    return app.promotion === null;
  });
  return valid ? value.map(pickApp) : null;
}

function safeReview(review) {
  const { actor, decision, at, subject } = review;
  return { actor, decision, at, subject };
}

function blockEdits(record, baseline) {
  if (!record || record.status === 'in-review') return baseline;
  if (!['approved', 'rejected'].includes(record.status) || record.version !== baseline.version
      || !blockHistoryOk(record.history)) return null;
  const updated = { ...baseline, status: record.status, review: record.review, history: record.history };
  if (!validBlockReview(updated)) return null;
  return {
    ...updated,
    review: safeReview(record.review),
    history: record.history.map(({ version, date, note }) => ({ version, date, note })),
  };
}

function readBlocks(value, baseline, apps) {
  if (!Array.isArray(value) || value.length > 100
      || !value.every((block) => isRecord(block) && hasId(block.id)) || !unique(value)) return null;
  const saved = new Map(value.map((block) => [block.id, block]));
  const baselineMap = new Map(baseline.map((block) => [block.id, block]));
  if (baseline.some(({ id }) => !saved.has(id))) return null;
  const appMap = new Map(apps.map((app) => [app.id, app]));
  const resolved = new Map();
  const resolving = new Set();
  function resolve(id) {
    if (resolved.has(id)) return resolved.get(id);
    if (resolving.has(id)) return null;
    const record = saved.get(id);
    if (!record) return null;
    const canonical = baselineMap.get(id);
    if (canonical) {
      const result = canonical.status === 'in-review' ? blockEdits(record, canonical) : canonical;
      resolved.set(id, result);
      return result;
    }
    const source = appMap.get(record.sourceAppId);
    if (!source || source.version !== record.sourceAppVersion || record.category !== 'Composed'
        || record.version !== '0.1.0' || !hasText(record.name, 120) || !hasText(record.summary, 2_000)
        || !Array.isArray(record.dependencies) || record.dependencies.length < 2 || record.dependencies.length > 40
        || !record.dependencies.every((dependency) => isRecord(dependency) && hasId(dependency.id) && validVersion(dependency.version))
        || manifestFingerprint(record.dependencies) !== manifestFingerprint(source.manifest) || !blockHistoryOk(record.history)) return null;
    resolving.add(id);
    const dependencies = record.dependencies.map(({ id: dependency, version }) => {
      const block = resolve(dependency);
      return block?.status === 'approved' && block.version === version ? block : null;
    });
    resolving.delete(id);
    if (dependencies.some((block) => !block)) return null;
    const derived = composeBlock(dependencies, {
      name: record.name, description: record.summary, owner: PRINCIPALS[DEMO_AUTHOR].name,
      sourceAppId: source.id, sourceAppName: source.name,
    });
    const result = blockEdits(record, {
      ...derived, id, history: record.history.map(({ version, date, note }) => ({ version, date, note })),
      sourceAppVersion: source.version, dependencies: catalogManifest(derived.composedOf, dependencies), review: null,
    });
    resolved.set(id, result);
    return result;
  }
  const blocks = value.map(({ id }) => resolve(id));
  return blocks.every(Boolean) ? blocks : null;
}

function migrateLegacy(legacy, baseline) {
  // Previous tool/quality flags were writable booleans. Replay only typed actions from current snapshots.
  const known = new Map(baseline.apps.map((app) => [app.id, app]));
  const recovered = new Map(known);
  const candidates = legacy.apps.filter(baseAppValid);
  for (const old of candidates) {
    if (known.has(old.id) || old.origin === 'seed' || recovered.has(old.id)) continue;
    const manifest = catalogManifest(old.blockIds, baseline.blocks);
    if (!validateManifest({ ...old, manifest }, baseline.blocks).ok) continue;
    const parent = old.parentId ? known.get(old.parentId) || candidates.find(({ id }) => id === old.parentId) : null;
    if (old.parentId && !parent) continue;
    const anchor = Date.parse(DEMO_DAY);
    const days = count(old.lastUsedDaysAgo) ? old.lastUsedDaysAgo : 0;
    const lastUsedAt = new Date(anchor - days * DAY_MS).toISOString().slice(0, 10);
    recovered.set(old.id, pickApp({
      ...old, manifest, lastUsedAt, lastUsedDaysAgo: days, usageWeek: DEMO_WEEK,
      weeklyUses: lastUsedAt < DEMO_WEEK ? 0 : old.weeklyUses,
      status: 'active', archivedAt: null, parentVersion: parent?.version ?? null,
      approval: null, promotion: null, createdBy: DEMO_AUTHOR,
    }));
  }
  let removed;
  do {
    removed = false;
    for (const app of recovered.values()) {
      if (!known.has(app.id) && !lineageValid(app, recovered)) {
        recovered.delete(app.id);
        removed = true;
      }
    }
  } while (removed);
  const blocks = [...baseline.blocks];
  const ids = new Set(blocks.map(({ id }) => id));
  for (const old of legacy.blocks) {
    if (!isRecord(old) || !hasId(old.id) || ids.has(old.id) || old.category !== 'Composed'
        || !hasText(old.name, 120) || !hasText(old.summary, 2_000) || !Array.isArray(old.composedOf)) continue;
    const source = recovered.get(old.sourceAppId);
    const dependencies = catalogManifest(old.composedOf, baseline.blocks);
    if (!source || dependencies.length < 2
        || manifestFingerprint(dependencies) !== manifestFingerprint(source.manifest)) continue;
    const children = dependencies.map(({ id }) => baseline.blocks.find((block) => block.id === id));
    const composed = composeBlock(children, {
      name: old.name, description: old.summary, owner: PRINCIPALS[DEMO_AUTHOR].name,
      sourceAppId: source.id, sourceAppName: source.name,
    });
    blocks.push({ ...composed, id: old.id, dependencies, sourceAppVersion: source.version, review: null });
    ids.add(old.id);
  }
  return { apps: [...recovered.values()], blocks };
}

function decode(raw, baseline) {
  if (typeof raw !== 'string' || raw.length > MAX_SNAPSHOT) return baseline;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return baseline;
  }
  if (!isRecord(parsed) || ![1, STORAGE_VERSION].includes(parsed.version)
      || !['jobs', 'apps', 'blocks', 'findings', 'logs'].every((key) => Array.isArray(parsed[key]))
      || parsed.apps.length > 100 || parsed.blocks.length > 100) return baseline;
  const shared = {
    ...baseline,
    findings: readFindings(parsed.findings, baseline.findings),
    inspection: readInspection(parsed.inspection),
    scheduleHours: Number.isInteger(parsed.scheduleHours) && parsed.scheduleHours >= 0 && parsed.scheduleHours <= 8
      ? parsed.scheduleHours : baseline.scheduleHours,
  };
  if (parsed.version === 1) return { ...shared, ...migrateLegacy(parsed, baseline) };
  if (!parsed.apps.every(baseAppValid)) return shared;
  const blocks = readBlocks(parsed.blocks, baseline.blocks, parsed.apps);
  const apps = blocks ? readApps(parsed.apps, baseline.apps, blocks) : null;
  return {
    ...shared,
    jobs: readJobs(parsed.jobs, baseline.jobs),
    ...(apps ? { apps, blocks, logs: readLogs(parsed.logs, baseline.logs) } : {}),
  };
}

export function loadState() {
  const baseline = freshState();
  try {
    return decode(globalThis.localStorage?.getItem(STORAGE_KEY), baseline);
  } catch {
    return baseline;
  }
}

function encode({ jobs, findings, blocks, apps, inspection, scheduleHours, logs }) {
  return JSON.stringify({
    version: STORAGE_VERSION,
    jobs: jobs.map(({ id, readinessHistory }) => ({ id, readinessHistory })),
    findings, blocks, apps, inspection, scheduleHours, logs,
  });
}

export function saveState(state) {
  try {
    const snapshot = encode(state);
    if (!globalThis.localStorage || snapshot.length > MAX_SNAPSHOT) return false;
    globalThis.localStorage.setItem(STORAGE_KEY, snapshot);
    return true;
  } catch {
    return false;
  }
}

export function repairStateStorage() {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    const snapshot = encode(decode(raw, freshState()));
    if (snapshot !== raw && storage.getItem(STORAGE_KEY) === raw) storage.setItem(STORAGE_KEY, snapshot);
    return true;
  } catch {
    return false;
  }
}

export function resetStateStorage() {
  let removed = false;
  try {
    globalThis.localStorage?.removeItem(STORAGE_KEY);
    removed = Boolean(globalThis.localStorage);
  } catch {
    // Reset still applies to the current visit.
  }
  try {
    globalThis.sessionStorage?.removeItem('commons.bumped');
  } catch {
    // Recover even when legacy session storage is inaccessible.
  }
  return removed;
}
