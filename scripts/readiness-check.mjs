import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeBoard, gateDimensions, GATE_BLOCKS, seedJobs, shiftNote } from '../src/model.js';
import {
  applyReadinessAction, DEMO_AS_OF, evaluateReadiness, READINESS_DIMENSIONS, REPLACEMENT_TOOL_ID, replayReadinessActions,
} from '../src/readiness.js';

const jobs = seedJobs();
const flagship = jobs.find((job) => job.id === 'WO-4412');
const ready = jobs.find((job) => job.id === 'WO-4436');
const replace = { type: 'replace-tool', actor: 'tool-crib', toolId: REPLACEMENT_TOOL_ID };

function change(record, updates, job = ready) {
  return { ...job, evidence: { ...job.evidence, [record]: { ...job.evidence[record], ...updates } } };
}

function assertBlocked(job, dim, options) {
  const assessment = evaluateReadiness(job, options);
  assert.equal(assessment.ready, false);
  assert.equal(assessment.formalRelease, 'external');
  assert.ok(assessment.gaps.some((gap) => gap.dim === dim));
}

test('known-good scheduled work passes every check; formal release is external', () => {
  const assessment = evaluateReadiness(ready);
  assert.equal(assessment.ready, true);
  assert.equal(assessment.formalRelease, 'external');
  assert.equal(assessment.records.length, Object.keys(READINESS_DIMENSIONS).length);
  assert.equal(assessment.gaps.length, 0);
});

test('flagship drill blocks the scheduled operation and replacement keeps the evidence trail', () => {
  const prior = evaluateReadiness(flagship);
  assert.deepEqual(prior.gaps.map(({ reason }) => reason), ['Drill DR-114 calibration expired']);
  const result = applyReadinessAction(flagship, replace);
  assert.equal(result.ok, true);
  assert.equal(result.job.evidence.tool.id, REPLACEMENT_TOOL_ID);
  assert.equal(result.job.evidence.tool.calibrationId, 'CAL-DR-208');
  assert.equal(result.job.evidence.order, flagship.evidence.order);
  assert.equal(result.job.evidence.hold, flagship.evidence.hold);
  assert.deepEqual(result.job.readinessHistory, [replace]);
  assert.equal(evaluateReadiness(result.job).ready, true);
  assert.equal(evaluateReadiness(flagship).ready, false);
  assert.deepEqual(replayReadinessActions(flagship, [replace]), result.job);
});

test('unauthorized actor, unapproved substitute, bypass action and repeat are denied', () => {
  for (const action of [
    { ...replace, actor: 'ai' },
    { ...replace, actor: 'floor-lead' },
    { ...replace, toolId: 'TW-22' },
    { ...replace, type: 'override' },
    { ...replace, type: 'clear-hold', actor: 'quality' },
  ]) {
    const result = applyReadinessAction(flagship, action);
    assert.equal(result.ok, false);
    assert.equal(result.job, flagship);
  }
  const once = applyReadinessAction(flagship, replace).job;
  assert.equal(applyReadinessAction(once, replace).ok, false);
  assert.equal(replayReadinessActions(flagship, [replace, { ...replace, actor: 'ai' }]), flagship);
});

test('missing required connectors and empty selections cannot bypass a gate', () => {
  assertBlocked(ready, 'tool', { dimensions: gateDimensions(GATE_BLOCKS.filter((id) => id !== 'dc-tools')) });
  assertBlocked(ready, 'hold', { dimensions: gateDimensions(GATE_BLOCKS.filter((id) => id !== 'dc-jobs')) });
  assert.equal(evaluateReadiness(ready, { dimensions: [] }).gaps.length, 8);
  assert.equal(analyzeBoard([ready]).readyCount, 0);
});

for (const key of ['order', 'operation', 'station', 'tool', 'parts', 'drawing', 'mechanic', 'predecessor', 'hold']) {
  test(`missing/stale/future/invalid ${key} evidence blocks readiness`, () => {
    const dim = key === 'operation' ? 'order' : key;
    const without = { ...ready, evidence: { ...ready.evidence } };
    delete without.evidence[key];
    assertBlocked(without, dim);
    for (const observedOn of ['2026-10-03', '2026-10-06', '2026-02-30', '2026-1-1', null]) {
      assertBlocked(change(key, { observedOn }), dim);
    }
  });
}

test('calendar validation rejects invalid, expired, and future credentials', () => {
  for (const validThrough of ['2026-09-31', '2026-10-04', '2026-10-05T23:59:59Z', '2026-1-5', null]) {
    assertBlocked(change('tool', { validThrough }), 'tool');
    assertBlocked(change('mechanic', { validThrough }), 'mechanic');
  }
  assertBlocked(change('tool', { calibratedOn: '2026-10-06' }), 'tool');
  assertBlocked(change('mechanic', { qualifiedOn: '2026-10-06' }), 'mechanic');
  assertBlocked(change('tool', { calibratedOn: '2027-01-01' }), 'tool');
  assertBlocked(change('operation', { scheduledOn: '2026-12-32' }), 'order');
  assertBlocked(change('operation', { scheduledOn: '2026-10-04' }), 'order');
  assertBlocked(change('operation', { scheduledOn: '2027-01-02' }), 'tool');
  assertBlocked(change('operation', { scheduledOn: '2027-01-02' }), 'mechanic');
  assertBlocked(ready, 'order', { asOf: '2025-02-29' });
  assert.equal(evaluateReadiness(change('tool', { validThrough: DEMO_AS_OF })).ready, true);
  assert.equal(evaluateReadiness(change('mechanic', { validThrough: DEMO_AS_OF })).ready, true);
  assert.equal(evaluateReadiness(change('tool', { observedOn: '2026-10-04' })).ready, true);
});

const conflictingRecords = [
  ['wrong work order', 'order', { id: 'WO-OTHER' }],
  ['wrong operation', 'operation', { id: 'WO-OTHER/OP-20' }, 'order'],
  ['wrong operation station', 'operation', { stationId: 'KS-06' }, 'order'],
  ['unscheduled operation', 'operation', { status: 'cancelled' }, 'order'],
  ['unavailable station', 'station', { available: false }],
  ['wrong station', 'station', { id: 'KS-06' }],
  ['unavailable tool', 'tool', { available: false }],
  ['wrong tool type', 'tool', { type: 'Saw' }],
  ['unapproved tool', 'tool', { id: 'DR-999' }],
  ['tool in another station', 'tool', { stationId: 'KS-06' }],
  ['calibration without a certificate', 'tool', { calibrationId: '' }],
  ['missing required material', 'parts', { lines: [] }],
  ['wrong kit operation', 'parts', { operationId: 'WO-OTHER/OP-20' }],
  ['wrong engineering revision', 'drawing', { revision: 'X' }],
  ['engineering revision is a draft', 'drawing', { released: false }],
  ['mechanic unassigned', 'mechanic', { id: '' }],
  ['mechanic unavailable', 'mechanic', { available: false }],
  ['mechanic not scoped to operation', 'mechanic', { operationId: 'WO-OTHER/OP-20' }],
  ['wrong qualification', 'mechanic', { qualification: 'welding' }],
  ['missing qualification certificate', 'mechanic', { qualificationId: '' }],
  ['predecessor response incomplete', 'predecessor', { complete: false }],
  ['predecessor absent', 'predecessor', { operations: [] }],
  ['hold response incomplete', 'hold', { complete: false }],
  ['hold belongs to another work order', 'hold', { orderId: 'WO-OTHER' }],
];

for (const [label, record, updates, dim = record] of conflictingRecords) {
  test(label, () => assertBlocked(change(record, updates), dim));
}

test('missing, short, invalid and conflicting material quantities cannot pass', () => {
  const line = ready.evidence.parts.lines[0];
  for (const lines of [
    [null],
    [line, { ...line, kitted: 0 }],
    [line, { ...line, id: 'UNKNOWN' }],
    [{ ...line, kitted: -1 }],
    [{ ...line, kitted: 1 }],
    [{ ...line, kitted: '12' }],
    [{ ...line, kitted: 12.5 }],
    [{ ...line, unit: 'pallet' }],
    [{ ...line, lot: '' }],
  ]) {
    assertBlocked(change('parts', { lines }), 'parts');
  }
});

test('incomplete, duplicate, and mismatched predecessor records hold the job', () => {
  const entry = ready.evidence.predecessor.operations[0];
  for (const operations of [[entry, entry], [{ ...entry, status: 'planned' }], [{ ...entry, orderId: 'WO-OTHER' }]]) {
    assertBlocked(change('predecessor', { operations }), 'predecessor');
  }
});

test('open holds and unsupported dispositions cannot be cleared by any readiness action', () => {
  const held = jobs.find((job) => job.id === 'WO-4444');
  const result = applyReadinessAction(held, { type: 'replenish-material', actor: 'materials-steward' });
  assert.equal(result.ok, true);
  assert.deepEqual(evaluateReadiness(result.job).gaps.map(({ dim }) => dim), ['hold']);
  assert.equal(result.job.evidence.hold, held.evidence.hold);
  for (const kind of ['quality', 'safety']) {
    const hold = { id: 'H-1', kind, status: 'closed', authority: 'ai', dispositionId: 'DISP-1' };
    assertBlocked(change('hold', { holds: [hold] }), 'hold');
    assertBlocked(change('hold', { holds: [{ ...hold, authority: kind, dispositionId: '' }] }), 'hold');
    assertBlocked(change('hold', { holds: [hold, hold] }), 'hold');
    assert.equal(evaluateReadiness(change('hold', { holds: [{ ...hold, authority: kind }] })).ready, true);
  }
});

test('station snapshot and shift note use the same evidence and estimate assumptions', () => {
  const ksJobs = jobs.filter(({ station }) => station === 'KS-04');
  const dimensions = gateDimensions(GATE_BLOCKS);
  const initial = analyzeBoard(ksJobs, dimensions);
  assert.equal(initial.rows.length, 12);
  assert.equal(initial.heldCount, 7);
  assert.equal(initial.readyCount, 5);
  assert.equal(initial.idleMinutes, 201);
  assert.equal(initial.waitMinutes, 126);
  assert.match(shiftNote([], ksJobs), /7 jobs/);
  const updated = ksJobs.map((job) => job.id === flagship.id ? applyReadinessAction(job, replace).job : job);
  const next = analyzeBoard(updated, dimensions);
  assert.equal(next.heldCount, 6);
  assert.equal(next.readyCount, 6);
  assert.equal(next.idleMinutes, 179);
  assert.equal(next.waitMinutes, 108);
  assert.match(shiftNote([], updated), /6 jobs/);
});
