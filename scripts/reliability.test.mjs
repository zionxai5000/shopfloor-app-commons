import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { loadLlmConfig, pickBlocks } from '../src/ai.js';
import {
  DEMO_REVIEWER,
  archiveRegisteredApp,
  promoteRegisteredApp,
  registerApp,
  reviewApp,
  reviewBlock,
  submitBlock,
  validAppPromotion,
} from '../src/governance.js';
import { manifestFingerprint } from '../src/manifest.js';
import { EXAMPLE_PROMPT, matchIntent, promotionReadiness } from '../src/model.js';
import { applyReadinessAction, evaluateReadiness, readinessActions } from '../src/readiness.js';
import { STORAGE_KEY, freshState, loadState, repairStateStorage, resetStateStorage, saveState } from '../src/storage.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

beforeEach(() => {
  globalThis.localStorage = memoryStorage();
  globalThis.sessionStorage = memoryStorage();
});

const flagship = (state) => state.jobs.find((job) => job.id === 'WO-4412');
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
const write = (state) => localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
const gatePlan = () => ({ ...matchIntent(EXAMPLE_PROMPT), station: 'KS-04' });

function promoteGate(state) {
  const added = registerApp(state, gatePlan(), { reuse: false });
  assert.equal(added.result.ok, true);
  const id = added.result.id;
  const reviewed = reviewApp(added.state, id, DEMO_REVIEWER);
  assert.equal(reviewed.result.ok, true);
  const promoted = promoteRegisteredApp(reviewed.state, id, DEMO_REVIEWER);
  assert.equal(promoted.result.ok, true);
  return { id, state: promoted.state };
}

test('recovers malformed, incomplete and unknown-version snapshots', () => {
  for (const raw of ['{', '{"version":2,"jobs":[],"blocks":[]}', '{"version":42}', 'null']) {
    localStorage.setItem(STORAGE_KEY, raw);
    const loaded = loadState();
    assert.equal(loaded.version, 2);
    assert.ok(loaded.apps.find((app) => app.id === 'app-kit-gate'));
    assert.equal(evaluateReadiness(flagship(loaded)).ready, false);
    assert.equal(repairStateStorage(), true);
    assert.equal(stored().version, 2);
    assert.equal(stored().apps.length, loaded.apps.length);
  }
});

test('unavailable storage and quota failures leave the in-memory demo usable', () => {
  globalThis.localStorage = {
    getItem() { throw new Error('Storage access denied'); },
    setItem() { throw new Error('Quota exceeded'); },
    removeItem() { throw new Error('Storage access denied'); },
  };
  const state = loadState();
  assert.ok(state.jobs.length);
  assert.equal(saveState(state), false);
  assert.equal(resetStateStorage(), false);
});

test('round-trips readiness action evidence, review, promotion, archival and composed review', () => {
  const promoted = promoteGate(freshState());
  const source = promoted.state.apps.find((app) => app.id === 'app-kit-gate');
  const submitted = submitBlock(promoted.state, {
    name: 'Gate pattern',
    description: 'Synthetic readiness controls',
    sourceAppId: source.id,
    blockIds: source.blockIds,
  });
  assert.equal(submitted.result.ok, true);
  const approved = reviewBlock(submitted.state, submitted.result.id, 'approve', DEMO_REVIEWER);
  assert.equal(approved.result.ok, true);
  const archived = archiveRegisteredApp(approved.state, 'app-weld');
  assert.equal(archived.result.ok, true);
  const job = flagship(archived.state);
  const resolved = applyReadinessAction(job, readinessActions(job)[0]);
  assert.equal(resolved.ok, true);
  const expected = {
    ...archived.state,
    jobs: archived.state.jobs.map((candidate) => candidate.id === job.id ? resolved.job : candidate),
    inspection: { cal: true },
    scheduleHours: 5,
  };
  assert.equal(saveState(expected), true);
  assert.deepEqual(Object.keys(stored().jobs[0]).sort(), ['id', 'readinessHistory']);
  const loaded = loadState();
  assert.equal(evaluateReadiness(flagship(loaded)).ready, true);
  assert.deepEqual(loaded.apps.find((app) => app.id === promoted.id), expected.apps.find((app) => app.id === promoted.id));
  assert.equal(loaded.apps.find((app) => app.id === 'app-weld').status, 'archived');
  assert.equal(loaded.blocks.find((block) => block.id === submitted.result.id).status, 'approved');
  assert.deepEqual(loaded.inspection, { cal: true });
  assert.equal(loaded.scheduleHours, 5);
});

test('raw typed evidence, invalid workflow history, malformed approval, and early archive fail closed', () => {
  const elevated = promoteGate(freshState());
  assert.equal(saveState(elevated.state), true);
  const original = stored();
  const tampered = structuredClone(original);
  const job = flagship(tampered);
  const validAction = readinessActions(flagship(elevated.state))[0];
  job.readinessHistory = [{ ...validAction, actor: 'live-ai' }];
  job.evidence = { tool: { id: 'DR-208', available: true, validThrough: '2040-10-01' } };
  const app = tampered.apps.find((candidate) => candidate.id === elevated.id);
  app.approval = { ...app.approval, subject: 'a different manifest' };
  write(tampered);
  assert.equal(evaluateReadiness(flagship(loadState())).ready, false);
  assert.equal(loadState().apps.some(({ id }) => id === elevated.id), false);

  const archived = structuredClone(original);
  const gate = archived.apps.find((candidate) => candidate.id === 'app-kit-gate');
  gate.status = 'archived';
  gate.archivedAt = gate.lastUsedAt;
  write(archived);
  assert.equal(loadState().apps.find((candidate) => candidate.id === gate.id).status, 'active');
});

test('matching synthetic evidence cannot hydrate a promotion with open applicable gaps', () => {
  const state = freshState();
  const application = state.apps.find((app) => app.id === 'app-weld');
  const request = {
    appName: 'Local scratchpad',
    station: application.station,
    runner: application.runner,
    blockIds: application.blockIds,
  };
  const registered = registerApp(state, request, { reuse: false });
  assert.equal(registered.result.ok, true);
  const app = registered.result.app;
  app.status = 'promoted';
  const subject = JSON.stringify([
    app.id, app.name, app.owner, app.station, app.team, app.runner, app.version,
    app.createdBy, app.parentId, app.parentVersion, manifestFingerprint(app.manifest),
  ]);
  app.approval = app.promotion = { actor: DEMO_REVIEWER, at: '2026-12-08T06:30:00Z', subject };
  assert.equal(validAppPromotion(app), true);
  assert.equal(promotionReadiness(app, state.blocks).ok, false);
  assert.equal(saveState(registered.state), true);
  assert.equal(loadState().apps.some(({ id }) => id === app.id), false);
});

test('migration preserves safe findings and apps while dropping legacy safety flags and simulated approvals', () => {
  const promoted = promoteGate(freshState());
  const source = promoted.state.apps.find((app) => app.id === promoted.id);
  const submitted = submitBlock(promoted.state, {
    name: 'Legacy kit workflow',
    description: 'Recovered with independent review required',
    sourceAppId: source.id,
    blockIds: source.blockIds,
  });
  assert.equal(submitted.result.ok, true);

  const legacy = submitted.state;
  legacy.version = 1;
  legacy.scheduleHours = 6;
  legacy.inspection = { cal: true, unknown: true, kit: 'not-a-boolean' };
  legacy.findings[0] = { ...legacy.findings[0], status: 'done' };
  flagship(legacy).checks = { tool: true, parts: true, drawing: true, mechanic: true };
  legacy.blocks.find(({ id }) => id === submitted.result.id).status = 'approved';
  write(legacy);

  const loaded = loadState();
  assert.equal(loaded.version, 2);
  assert.equal(loaded.scheduleHours, 6);
  assert.deepEqual(loaded.inspection, { cal: true });
  assert.equal(loaded.findings[0].status, 'done');
  assert.equal(evaluateReadiness(flagship(loaded)).ready, false);
  const recovered = loaded.apps.find(({ id }) => id === promoted.id);
  assert.equal(recovered.status, 'active');
  assert.equal(recovered.approval, null);
  assert.equal(loaded.blocks.find(({ id }) => id === submitted.result.id).status, 'in-review');
  assert.ok(saveState(loaded));
  assert.ok(loadState().apps.some(({ id }) => id === recovered.id));
});

test('reset removes only demo keys and scrubs old AI credentials without relying on session storage', () => {
  const state = freshState();
  state.scheduleHours = 7;
  saveState(state);
  localStorage.setItem('other.feature', 'keep');
  sessionStorage.setItem('commons.bumped', 'malformed');
  sessionStorage.setItem('commons.llm.v1', JSON.stringify({ apiKey: 'synthetic-test-secret' }));
  assert.equal(loadLlmConfig().apiKey, '');
  assert.equal(sessionStorage.getItem('commons.llm.v1'), null);
  assert.equal(resetStateStorage(), true);
  assert.equal(repairStateStorage(), true);
  assert.equal(localStorage.getItem(STORAGE_KEY), null);
  assert.equal(sessionStorage.getItem('commons.bumped'), null);
  assert.equal(localStorage.getItem('other.feature'), 'keep');
  assert.equal(loadState().scheduleHours, 3);
});

function request(overrides = {}) {
  return {
    ...loadLlmConfig(),
    optIn: true,
    apiKey: 'synthetic-test-key',
    prompt: 'Show synthetic station examples',
    catalog: freshState().blocks,
    ...overrides,
  };
}

const suggestion = (overrides = {}) => ({
  appName: 'Synthetic examples',
  runner: 'generic',
  blockIds: ['dc-jobs', 'dc-tools', 'ui-kpi'],
  reasons: [{ id: 'dc-jobs', why: 'Reads the synthetic scheduled operations.' }],
  ...overrides,
});
const jsonResponse = (value) => new Response(JSON.stringify({
  choices: [{ message: { content: JSON.stringify(value) } }],
}), { headers: { 'content-type': 'application/json' } });

test('live AI requires opt-in and an exact allowlisted HTTPS endpoint before sending a key', async () => {
  let requests = 0;
  const fetcher = () => { requests += 1; };
  await assert.rejects(pickBlocks(request({ optIn: false }), { fetcher }), /Enable Live AI/);
  await assert.rejects(pickBlocks(request({ prompt: 'Accidental synthetic-test-key paste' }), { fetcher }), /no credentials/);
  for (const baseUrl of [
    'http://api.openai.com/v1', 'https://api.openai.com.example/v1',
    'https://api.openai.com/v1?query=1', 'https://api.openai.com/v1/other',
    'https://person@api.openai.com/v1', 'https://api.openai.com/v1#fragment',
  ]) {
    await assert.rejects(pickBlocks(request({ baseUrl }), { fetcher }), /approved demo endpoint/);
  }
  assert.equal(requests, 0);
});

test('live requests strip credentials from storage and restrict catalog and output', async () => {
  const plan = await pickBlocks(request(), {
    fetcher: async (url, options) => {
      assert.equal(url, 'https://api.openai.com/v1/chat/completions');
      assert.equal(options.redirect, 'error');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.ok(!options.body.includes('ui-coat'));
      assert.ok(!options.body.includes('synthetic-test-key'));
      return jsonResponse(suggestion());
    },
  });
  assert.equal(plan.source, 'model');
  assert.deepEqual(plan.blockIds, suggestion().blockIds);
  assert.equal(sessionStorage.getItem('commons.llm.v1'), null);
  assert.equal(localStorage.getItem(STORAGE_KEY), null);
});

test('live AI refuses unapproved, unknown, duplicate, malformed and oversized suggestions', async () => {
  for (const value of [
    suggestion({ blockIds: ['dc-jobs', 'dc-tools', 'ui-coat'] }),
    suggestion({ blockIds: ['dc-jobs', 'dc-tools', 'unknown-block'] }),
    suggestion({ blockIds: ['dc-jobs', 'dc-tools', 'dc-tools'] }),
    suggestion({ reasons: false }),
    suggestion({ appName: 'x'.repeat(70_000) }),
    suggestion({ appName: 'A response echoing synthetic-test-key' }),
    suggestion({ runner: 'gemba' }),
  ]) {
    await assert.rejects(pickBlocks(request(), { fetcher: async () => jsonResponse(value) }), /invalid suggestion/);
  }
});

test('live request errors redact transport details and enforce a timeout', async () => {
  await assert.rejects(pickBlocks(request(), {
    fetcher: async () => { throw new Error('contains-synthetic-key'); },
  }), (error) => error.message === 'The live model could not be reached.');
  await assert.rejects(pickBlocks(request(), {
    timeoutMs: 10,
    fetcher: (_url, { signal }) => new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 500);
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(signal.reason);
      }, { once: true });
    }),
  }), /timed out/);
});
