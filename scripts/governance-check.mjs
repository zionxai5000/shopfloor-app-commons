import assert from 'node:assert/strict';
import {
  archiveEligibility, archiveRegisteredApp, DEMO_AUTHOR, DEMO_REVIEWER,
  elapsedDays, forkRegisteredApp, promoteRegisteredApp, recordAppUse, registerApp,
  restoreRegisteredApp, reviewApp, reviewBlock, seedGovernance, submitBlock,
  validAppApproval, validAppPromotion, validBlockReview, validateManifest,
} from '../src/governance.js';
import { appTokens, assess, gatePlan, planFromModelJson, usedByCount } from '../src/model.js';

const base = { ...seedGovernance(), logs: [] };
const plan = { ...gatePlan('Stage the kit'), station: 'KS-04' };
const generic = (...blockIds) => ({ station: 'KS-04', runner: 'generic', appName: 'Example', blockIds });
const gate = base.apps.find((app) => app.id === 'app-kit-gate');
const legacyPromoted = base.apps.find((app) => app.id === 'app-kpi');
const validRef = (id, version) => ({ id, version });
const changeBlock = (id, change) => base.blocks.map((block) => block.id === id ? { ...block, ...change } : block);

for (const app of base.apps) assert.equal(validateManifest(app, base.blocks).ok, true, app.id);
assert.equal(validAppPromotion(legacyPromoted), true);
assert.equal(registerApp(base, plan).result.id, gate.id);

for (const candidate of [
  generic('missing'),
  generic('ui-coat'),
  generic('dc-jobs', 'dc-jobs'),
  generic(),
  { ...generic('dc-jobs'), station: 'UNAUTHORIZED' },
  { ...generic('dc-jobs'), runner: 'unknown' },
  { ...generic('dc-jobs'), manifest: [validRef('dc-jobs', '3.8.0')] },
  { ...generic('dc-jobs'), manifest: [validRef('dc-parts', '3.2.0')] },
  { ...plan, blockIds: ['ui-station', 'dc-jobs'] },
]) {
  const failed = registerApp(base, candidate);
  assert.equal(failed.result.ok, false, JSON.stringify(candidate));
  assert.equal(failed.state, base);
}
assert.throws(() => planFromModelJson({ blockIds: ['dc-jobs', 'missing'] }, base.blocks, 'input'));
assert.throws(() => planFromModelJson({ blockIds: ['ui-coat'] }, base.blocks, 'input'));
assert.throws(() => planFromModelJson({ runner: 'station-gate', blockIds: ['dc-jobs'] }, base.blocks, 'input'));
assert.equal(registerApp(base, plan, { actor: 'unknown' }).result.ok, false);

for (const blocks of [
  changeBlock('dc-tools', { status: 'rejected' }),
  changeBlock('dc-tools', { permissions: ['quality:release'] }),
  changeBlock('dc-tools', { isa95: ['L0'] }),
  changeBlock('dc-tools', { owner: '' }),
  changeBlock('dc-tools', { auditTrail: false }),
  changeBlock('dc-tools', { version: '3.0.0' }),
  changeBlock('dc-tools', { dependencies: [validRef('dc-parts', '3.1.0')] }),
  changeBlock('dc-tools', { dependencies: [validRef('dc-missing', '1.0.0')] }),
  changeBlock('dc-tools', { dependencies: [validRef('dc-tools', '2.6.1')] }),
  changeBlock('dc-tools', { dependencies: [validRef('dc-parts', '3.2.0'), validRef('dc-parts', '3.2.0')] }),
  [...base.blocks, base.blocks.find((block) => block.id === 'dc-tools')],
]) {
  assert.equal(validateManifest(gate, blocks).ok, false);
  assert.equal(assess(gate, blocks).inherited.length, 0);
}

const registered = registerApp(base, plan, { reuse: false });
const id = registered.result.id;
assert.ok(id && id !== gate.id);
assert.equal(promoteRegisteredApp(registered.state, id, DEMO_REVIEWER).result.ok, false);
assert.equal(reviewApp(registered.state, id, DEMO_AUTHOR).result.ok, false);
assert.equal(reviewApp(base, 'app-inspect', DEMO_REVIEWER).result.ok, false);
assert.equal(reviewApp(registered.state, id, 'unknown').result.ok, false);
for (const change of [{ owner: '' }, { version: 'latest' }, { history: [] }]) {
  const apps = registered.state.apps.map((app) => app.id === id ? { ...app, ...change } : app);
  assert.equal(reviewApp({ ...registered.state, apps }, id, DEMO_REVIEWER).result.ok, false);
}
const reviewed = reviewApp(registered.state, id, DEMO_REVIEWER);
assert.equal(reviewed.result.ok, true);
assert.equal(validAppApproval(reviewed.result.app), true);
assert.equal(validAppPromotion(reviewed.result.app), false);
assert.equal(promoteRegisteredApp(reviewed.state, id, DEMO_AUTHOR).result.ok, false);
const revised = reviewed.state.apps.map((app) => app.id === id ? { ...app, station: 'KS-06' } : app);
assert.equal(promoteRegisteredApp({ ...reviewed.state, apps: revised }, id, DEMO_REVIEWER).result.ok, false);
assert.equal(promoteRegisteredApp({ ...reviewed.state, blocks: changeBlock('dc-tools', { version: '3.0.0' }) }, id, DEMO_REVIEWER).result.ok, false);
const promoted = promoteRegisteredApp(reviewed.state, id, DEMO_REVIEWER);
assert.equal(promoted.result.app.status, 'promoted');
assert.equal(validAppPromotion(promoted.result.app), true);

const forked = forkRegisteredApp(promoted.state, id, { name: 'Gate fork', owner: 'T. Brooks', station: 'KS-06' });
assert.equal(forked.result.app.parentId, id);
assert.equal(forked.result.app.parentVersion, promoted.result.app.version);
assert.deepEqual(forked.result.app.manifest, promoted.result.app.manifest);
assert.equal(validAppApproval(forked.result.app), false);
assert.equal(promoteRegisteredApp(forked.state, forked.result.id, DEMO_REVIEWER).result.ok, false);

const invalidSource = submitBlock(base, { name: 'Invalid', description: 'Partial manifest', blockIds: ['dc-tools'], sourceAppId: gate.id });
assert.equal(invalidSource.result.ok, false);
const gateContribution = { name: 'Staging blocks', description: 'Reusable staging bundle', blockIds: gate.blockIds, sourceAppId: gate.id };
const submission = submitBlock(base, gateContribution);
const blockId = submission.result.id;
assert.equal(submission.result.block.status, 'in-review');
assert.equal(submission.result.block.sourceAppVersion, gate.version);
assert.equal(reviewBlock(submission.state, blockId, 'approve', DEMO_AUTHOR).result.ok, false);
assert.equal(registerApp(submission.state, generic(blockId)).result.ok, false);
const rejection = reviewBlock(submission.state, blockId, 'reject', DEMO_REVIEWER);
assert.equal(validBlockReview(rejection.result.block), true);
assert.equal(registerApp(rejection.state, generic(blockId)).result.ok, false);
assert.equal(reviewBlock(rejection.state, blockId, 'approve', DEMO_REVIEWER).result.ok, false);
const approved = reviewBlock(submission.state, blockId, 'approve', DEMO_REVIEWER);
assert.equal(approved.result.block.version, submission.result.block.version);
assert.equal(validBlockReview(approved.result.block), true);
const usesComposed = registerApp(approved.state, generic(blockId));
assert.equal(usesComposed.result.ok, true);
assert.ok(validateManifest(usesComposed.result.app, approved.state.blocks).expanded.some((block) => block.id === 'dc-tools'));
assert.equal(usedByCount('dc-tools', usesComposed.state.apps, approved.state.blocks), usedByCount('dc-tools', base.apps, base.blocks) + 1);
assert.deepEqual(appTokens(usesComposed.result.app, approved.state.blocks), { perRun: 0, week: 0 });
assert.equal(registerApp({ ...approved.state, blocks: approved.state.blocks.map((block) =>
  block.id === blockId ? { ...block, review: null } : block) }, generic(blockId)).result.ok, false);

const oldGate = { ...gate, lastUsedAt: '2026-11-08' };
assert.equal(elapsedDays('2026-11-08'), 30);
assert.equal(archiveEligibility(oldGate, base).ok, false, 'active fork prevents archival');
assert.equal(archiveEligibility(oldGate, submission.state).ok, false, 'pending block prevents archival');
const sourceActiveApps = usesComposed.state.apps.filter((app) => app.parentId !== gate.id);
assert.equal(archiveEligibility(oldGate, { ...usesComposed.state, apps: sourceActiveApps }).ok, false, 'active contribution consumer prevents archival');

const pipe = base.apps.find((app) => app.id === 'app-pipe');
assert.equal(archiveEligibility({ ...pipe, lastUsedAt: '2026-11-09' }, base).ok, false, '29 days');
assert.equal(archiveEligibility({ ...pipe, lastUsedAt: '2026-11-08' }, base).ok, true, '30 days');
assert.equal(archiveEligibility({ ...pipe, lastUsedAt: '2026-11-31' }, base).ok, false, 'invalid date');
assert.equal(archiveEligibility({ ...pipe, lastUsedAt: '2026-12-09' }, base).ok, false, 'future date');
assert.equal(archiveEligibility({ ...legacyPromoted, lastUsedAt: '2026-10-01' }, base).ok, false, 'support remains active');
const archived = archiveRegisteredApp(base, pipe.id);
assert.equal(archived.result.app.status, 'archived');
assert.equal(recordAppUse(archived.state, pipe.id).result.ok, false);
assert.equal(reviewApp(archived.state, pipe.id, DEMO_REVIEWER).result.ok, false);
assert.equal(forkRegisteredApp(archived.state, pipe.id, { name: 'Invalid', owner: 'T. Brooks', station: 'KS-06' }).result.ok, false);
assert.equal(restoreRegisteredApp(archived.state, pipe.id).result.app.status, 'active');
const opened = recordAppUse(base, pipe.id);
assert.equal(opened.result.app.weeklyUses, 1);
assert.equal(archiveEligibility(opened.result.app, opened.state).ok, false);
console.log('Governance checks passed for manifests, authorization, approval, lineage, archive, and modeled usage');
