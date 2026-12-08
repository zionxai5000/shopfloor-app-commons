export const DEMO_AS_OF = '2026-10-05';
export const REPLACEMENT_TOOL_ID = 'DR-208';
export const READINESS_DIMENSIONS = Object.freeze({
  order: 'Work order and operation',
  station: 'Station',
  tool: 'Tool and calibration',
  parts: 'Material and parts',
  drawing: 'Engineering revision',
  mechanic: 'Person and qualification',
  predecessor: 'Predecessor operations',
  hold: 'Quality and safety holds',
});

const MAX_AGE_DAYS = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
const EXPIRY_DATE = '2026-12-31';
const REPLACEMENTS = {
  'WO-4412': { id: REPLACEMENT_TOOL_ID, name: 'Drill DR-208', type: 'Drill', stationId: 'KS-04' },
  'WO-4430': { id: 'TW-22', name: 'Torque wrench TW-22', type: 'Torque wrench', stationId: 'KS-04' },
  'WO-4601': { id: 'DR-221', name: 'Drill DR-221', type: 'Drill', stationId: 'KS-06' },
};

function isoDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value) ? time : NaN;
}

const hasText = (value) => typeof value === 'string' && value.trim().length > 0;
const positiveQuantity = (value) => Number.isSafeInteger(value) && value > 0;
const uniqueIds = (ids) => Array.isArray(ids) && Array.from(ids).every(hasText) && new Set(ids).size === ids.length;
const matches = (value, expected) => hasText(expected) && value === expected;

function evidenceProblem(record, asOf) {
  if (!record || typeof record !== 'object') return 'Required source record is missing.';
  const observed = isoDay(record.observedOn);
  if (!Number.isFinite(observed)) return 'Source record date is missing or invalid.';
  if (observed > asOf) return 'Source record is dated after the assessment.';
  if (asOf - observed > MAX_AGE_DAYS * DAY_MS) return 'Source record is stale.';
  return null;
}

function checkValidity(start, validThrough, scheduled, asOf) {
  const from = isoDay(start);
  const through = isoDay(validThrough);
  if (!Number.isFinite(from) || !Number.isFinite(through) || !Number.isFinite(scheduled) || from > through) return 'invalid';
  if (from > scheduled || from > asOf) return 'future';
  return through < Math.max(scheduled, asOf) ? 'expired' : 'current';
}

export function evaluateReadiness(job, { asOf = DEMO_AS_OF, dimensions = Object.keys(READINESS_DIMENSIONS) } = {}) {
  const assessment = isoDay(asOf);
  const requirements = job?.requirements;
  const evidence = job?.evidence;
  const operation = evidence?.operation;
  const scheduled = isoDay(operation?.scheduledOn);
  const checks = [];

  function check(dim, records, validate) {
    const isConfigured = Array.isArray(dimensions) && dimensions.includes(dim);
    const reason = !Number.isFinite(assessment) ? 'Assessment date is invalid.' :
      !isConfigured ? 'A required source connector is missing from this composition.' :
      records.map((record) => evidenceProblem(record, assessment)).find(Boolean) || validate();
    checks.push({ dim, label: READINESS_DIMENSIONS[dim], ok: !reason, reason: reason || '' });
  }

  check('order', [evidence?.order, operation], () => {
    if (!matches(evidence.order.id, job.id) || !matches(operation.orderId, job.id) ||
        !matches(operation.id, requirements?.operationId) || !matches(operation.stationId, job.station)) {
      return 'Work order, operation and station references disagree.';
    }
    if (evidence.order.status !== 'planned' || operation.status !== 'scheduled') return 'Work order or operation is outside the scheduled workflow.';
    return Number.isFinite(scheduled) && scheduled >= assessment ? null : 'Operation schedule date is invalid or past due.';
  });

  check('station', [evidence?.station], () =>
    matches(evidence.station.id, job.station) && evidence.station.available === true ? null : 'Assigned station is unavailable or does not match the operation.');

  check('tool', [evidence?.tool], () => {
    const tool = evidence.tool;
    const required = requirements?.tool;
    if (!uniqueIds(required?.approvedIds) || !required.approvedIds.includes(tool.id) ||
        !matches(tool.type, required.type) || !matches(tool.stationId, job.station)) {
      return 'Tool identity, type or station does not match the approved assignment.';
    }
    const name = hasText(tool.name) ? tool.name : tool.id;
    if (tool.available !== true) return `${name} unavailable`;
    const calibration = checkValidity(tool.calibratedOn, tool.validThrough, scheduled, assessment);
    if (!hasText(tool.calibrationId) || calibration === 'invalid') return `${name} calibration evidence missing or invalid`;
    if (calibration === 'future') return `${name} calibration is dated in the future`;
    return calibration === 'expired' ? `${name} calibration expired` : null;
  });

  check('parts', [evidence?.parts], () => {
    const required = requirements?.materials;
    const { operationId, lines } = evidence.parts;
    if (!matches(operationId, requirements?.operationId) || !Array.isArray(required) || !required.length ||
        !Array.isArray(lines) || lines.length !== required.length || !uniqueIds(required.map((line) => line?.id)) ||
        !uniqueIds(lines.map((line) => line?.id))) return 'Material requirements or kit records are missing or conflicting.';
    for (const line of required) {
      if (!positiveQuantity(line.quantity)) return 'Required material quantity is invalid.';
      const stock = lines.find(({ id }) => id === line.id);
      if (!stock || !Number.isSafeInteger(stock.kitted) || stock.kitted < 0) return `${line.name || line.id} kit quantity missing or invalid`;
      if (!matches(stock.unit, line.unit) || !hasText(stock.lot)) return `${line.name || line.id} unit or lot evidence missing or conflicting`;
      if (stock.kitted < line.quantity) return `${line.name || line.id} short in kit (${stock.kitted}/${line.quantity})`;
    }
    return null;
  });

  check('drawing', [evidence?.drawing], () => {
    const drawing = evidence.drawing;
    if (!matches(drawing.id, requirements?.drawing?.id) || !matches(drawing.stationId, job.station) ||
        drawing.released !== true || !matches(drawing.revision, requirements.drawing.revision)) {
      return `${requirements?.drawing?.id || 'Engineering document'} released revision ${requirements?.drawing?.revision || 'unknown'} is unconfirmed or conflicts with station copy.`;
    }
    return null;
  });

  check('mechanic', [evidence?.mechanic], () => {
    const person = evidence.mechanic;
    if (!hasText(person.id) || !hasText(person.name) || person.available !== true ||
        !matches(person.stationId, job.station) || !matches(person.operationId, requirements?.operationId)) {
      return 'A person available for this operation and station is unconfirmed.';
    }
    if (!matches(person.qualification, requirements?.qualification) || !hasText(person.qualificationId)) {
      return 'The assigned person lacks the required qualification evidence.';
    }
    const qualification = checkValidity(person.qualifiedOn, person.validThrough, scheduled, assessment);
    return qualification === 'current' ? null : `${person.name} qualification is ${qualification}.`;
  });

  check('predecessor', [evidence?.predecessor], () => {
    const expected = requirements?.predecessorIds;
    const { operationId, complete, operations } = evidence.predecessor;
    if (!matches(operationId, requirements?.operationId) || complete !== true || !uniqueIds(expected) ||
        !Array.isArray(operations) || !uniqueIds(operations.map((item) => item?.id)) ||
        expected.length !== operations.length) return 'Predecessor records are incomplete or conflicting.';
    for (const id of expected) {
      const predecessor = operations.find((item) => item.id === id);
      if (predecessor?.status !== 'complete' || !matches(predecessor.orderId, job.id)) return `Predecessor ${id} is unconfirmed or incomplete.`;
    }
    return null;
  });

  check('hold', [evidence?.hold], () => {
    const { operationId, orderId, complete, holds } = evidence.hold;
    if (!matches(orderId, job.id) || !matches(operationId, requirements?.operationId) ||
        complete !== true || !Array.isArray(holds) || !uniqueIds(holds.map((item) => item?.id))) {
      return 'Quality and safety hold evidence is missing or conflicting.';
    }
    for (const hold of holds) {
      if (!['quality', 'safety'].includes(hold.kind)) return 'A mandatory hold has an unknown authority.';
      if (hold.status !== 'closed' || hold.authority !== hold.kind || !hasText(hold.dispositionId)) {
        return `${hold.kind === 'quality' ? 'Quality' : 'Safety'} hold ${hold.id} requires authorized disposition.`;
      }
    }
    return null;
  });

  const gaps = checks.filter(({ ok }) => !ok);
  return { ready: gaps.length === 0, gaps, records: checks, formalRelease: 'external' };
}

export function seedReadinessRecords(id, station, flags, detail) {
  const observedOn = DEMO_AS_OF;
  const operationId = `${id}/OP-20`;
  const predecessorId = `${id}/OP-10`;
  const revision = detail.drawing.ok.match(/\brev ([A-Z0-9]+)/i)?.[1] || 'A';
  const currentRevision = detail.drawing.bad.match(/station is rev ([A-Z0-9]+)/i)?.[1] || '';
  const qualification = detail.mechanic.ok.split(', ')[1] || 'structural fit-up';
  const toolId = detail.tool.name.split(' ').at(-1);
  const requirements = {
    operationId,
    tool: {
      type: detail.tool.name.slice(0, -(toolId.length + 1)),
      approvedIds: REPLACEMENTS[id] ? [toolId, REPLACEMENTS[id].id] : [toolId],
    },
    materials: [
      { id: `${id}/KIT-01`, name: detail.parts.name, quantity: 12, unit: 'each' },
      ...(id === 'WO-4412' ? [{ id: 'WO-4412/KIT-02', name: 'Splice plate', quantity: 2, unit: 'each' }] : []),
    ],
    drawing: { id: detail.drawing.name, revision },
    qualification,
    predecessorIds: [predecessorId],
  };
  const person = detail.mechanic.name;
  return {
    requirements,
    evidence: {
      order: { id, status: 'planned', observedOn },
      operation: { id: operationId, orderId: id, stationId: station, status: 'scheduled', scheduledOn: observedOn, shift: 'Day shift', observedOn },
      station: { id: station, available: true, observedOn },
      tool: {
        id: toolId, name: detail.tool.name, type: requirements.tool.type, stationId: station, available: true,
        calibratedOn: '2026-08-01', validThrough: flags[0] ? EXPIRY_DATE : '2026-10-04', calibrationId: `CAL-${toolId}`, observedOn,
      },
      parts: {
        operationId,
        lines: requirements.materials.map((item) => ({
          id: item.id, kitted: flags[1] ? item.quantity : 8, unit: item.unit, lot: `LOT-${item.id}`,
        })),
        observedOn,
      },
      drawing: { id: requirements.drawing.id, stationId: station, revision: flags[2] ? revision : currentRevision, released: Boolean(flags[2] || currentRevision), observedOn },
      mechanic: {
        id: flags[3] ? person.replace(/[^a-z]/gi, '').toLowerCase() : null,
        name: flags[3] ? person : null, stationId: station, operationId, available: Boolean(flags[3]),
        qualification, qualificationId: flags[3] ? `QUAL-${person}` : null,
        qualifiedOn: '2026-09-01', validThrough: EXPIRY_DATE, observedOn,
      },
      predecessor: { operationId, operations: [{ id: predecessorId, orderId: id, status: 'complete' }], complete: true, observedOn },
      hold: {
        orderId: id,
        operationId,
        complete: true,
        holds: id === 'WO-4444' ? [{ id: 'QH-52', kind: 'quality', status: 'open' }] : [],
        observedOn,
      },
    },
    readinessHistory: [],
  };
}

const ACTORS = {
  'replace-tool': 'tool-crib',
  'replenish-material': 'materials-steward',
  'confirm-revision': 'engineering-control',
  'assign-qualified-person': 'station-supervisor',
};

export function readinessActions(job) {
  if (!job?.evidence || !job.requirements) return [];
  const gaps = new Set(evaluateReadiness(job).gaps.map(({ dim }) => dim));
  const replacement = REPLACEMENTS[job.id];
  const actions = [
    gaps.has('tool') && replacement && job.evidence.tool?.id === job.requirements.tool?.approvedIds?.[0] && {
      dim: 'tool', type: 'replace-tool', actor: ACTORS['replace-tool'], toolId: replacement.id,
      label: `Tool crib assigns ${replacement.id}`,
    },
    gaps.has('parts') && { dim: 'parts', type: 'replenish-material', actor: ACTORS['replenish-material'], label: 'Materials steward confirms complete kit' },
    gaps.has('drawing') && { dim: 'drawing', type: 'confirm-revision', actor: ACTORS['confirm-revision'], label: 'Engineering control confirms released revision' },
    gaps.has('mechanic') && job.id === 'WO-4427' && {
      dim: 'mechanic', type: 'assign-qualified-person', actor: ACTORS['assign-qualified-person'], label: 'Shift supervisor assigns qualified mechanic',
    },
  ];
  return actions.filter(Boolean);
}

export function applyReadinessAction(job, action) {
  const available = readinessActions(job).find((item) =>
    item.type === action?.type && item.actor === action.actor && item.toolId === action.toolId);
  if (!available) return { ok: false, message: 'This synthetic action is unavailable or requires a different authority.', job };
  const { dim, type, actor, toolId } = available;
  const before = job.evidence[dim];
  let record;
  if (type === 'replace-tool') {
    const replacement = REPLACEMENTS[job.id];
    record = { ...replacement, available: true, calibratedOn: '2026-09-28', validThrough: EXPIRY_DATE, calibrationId: `CAL-${toolId}`, observedOn: DEMO_AS_OF };
  } else if (type === 'replenish-material' && Array.isArray(before?.lines)) {
    record = {
      ...before,
      lines: before.lines.map((line) => {
        const required = job.requirements.materials.find((item) => item.id === line?.id);
        return required && matches(line?.unit, required.unit) && hasText(line?.lot) ? { ...line, kitted: required.quantity } : line;
      }),
      observedOn: DEMO_AS_OF,
    };
  } else if (type === 'confirm-revision' && matches(before?.id, job.requirements.drawing?.id)) {
    record = { ...before, revision: job.requirements.drawing.revision, released: true, observedOn: DEMO_AS_OF };
  } else if (type === 'assign-qualified-person') {
    record = {
      ...before, id: 'tb-204', name: 'T. Brooks', available: true, stationId: 'KS-04', operationId: 'WO-4427/OP-20',
      qualification: 'structural fit-up', qualificationId: 'QUAL-TB-204', qualifiedOn: '2026-09-01', validThrough: EXPIRY_DATE, observedOn: DEMO_AS_OF,
    };
  }
  if (!record) return { ok: false, message: 'Required source evidence is missing.', job };
  const updated = { ...job, evidence: { ...job.evidence, [dim]: record } };
  if (evaluateReadiness(updated).gaps.some((gap) => gap.dim === dim)) {
    return { ok: false, message: 'The new evidence did not satisfy the selected check.', job };
  }
  const history = { type, actor, ...(toolId ? { toolId } : {}) };
  const message = type === 'replace-tool'
    ? `Synthetic tool crib reassigned ${job.id} from ${before.id} to ${toolId}, certificate ${record.calibrationId}.`
    : `Synthetic workflow for ${job.id}: ${available.label}.`;
  return { ok: true, message, job: { ...updated, readinessHistory: [...(job.readinessHistory || []), history] } };
}

export function replayReadinessActions(seed, history) {
  if (!Array.isArray(history) || history.length > Object.keys(ACTORS).length) return seed;
  let job = seed;
  for (const action of history) {
    const result = applyReadinessAction(job, action);
    if (!result.ok) return seed;
    job = result.job;
  }
  return job;
}
