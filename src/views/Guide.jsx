import { useState } from 'react';
import { useDemo } from '../demo-context.jsx';
import { analyzeBoard, EXAMPLE_PROMPT, GATE_BLOCKS, gateDimensions, matchIntent, seedJobs } from '../model.js';
import { evaluateReadiness } from '../readiness.js';
import { validateManifest } from '../manifest.js';

const JOB = 'WO-4412';
const STATION = 'KS-04';
const comparisonDimensions = gateDimensions(GATE_BLOCKS);
const baseline = analyzeBoard(seedJobs().filter((job) => job.station === STATION), comparisonDimensions);

export const GUIDE_STEPS = [
  {
    node: 'people', time: '0:00–0:30', title: 'The manufacturing problem',
    notes: 'A mechanic can reach the station before anyone has reconciled the kit, tool and work instruction. Give floor teams a supported way to close that gap.',
  },
  {
    node: 'paved-road', time: '0:30–1:00', title: 'Follow the architecture',
    notes: 'Trace the request through composition, validation, execution and monitoring. The shared paved road and semantic layer connect those decisions to enterprise policy and authoritative records.',
  },
  {
    node: 'compose', time: '1:00–1:40', title: 'Compose the readiness gate',
    notes: 'The floor lead can reuse approved data and interface blocks. Approvals cover the pinned blocks and their scopes. The resulting application still needs its own review.',
  },
  {
    node: 'execution', time: '1:40–2:20', title: 'Find the readiness exception',
    notes: 'The schedule calls for a frame splice at KS-04. Show the expired calibration and the other evidence the gate checks before calling an operation ready.',
  },
  {
    node: 'execution', time: '2:20–3:00', title: 'Replace the expired drill',
    notes: 'Act as the simulated tool crib. Assign a compatible calibrated drill and let the gate recalculate. The manufacturing release stays with the authorized enterprise process.',
  },
  {
    node: 'registry', time: '3:00–3:35', title: 'Register and promote',
    notes: 'Register the pinned manifest, record an independent simulated IT review, then promote the supported version. A fork carries lineage and needs fresh review.',
  },
  {
    node: 'monitoring', time: '3:35–4:00', title: 'Governance and operational value',
    notes: 'Track which evidence blocked work, how long it stayed open and who resolved it. Validate those measures with observed production events before estimating savings.',
  },
];

export function Guide({ step, headingRef, onStep, onExit }) {
  const demo = useDemo();
  const [notes, setNotes] = useState(false);
  const [plan, setPlan] = useState(null);
  const [regId, setRegId] = useState(null);
  const [message, setMessage] = useState(null);
  const current = GUIDE_STEPS[step];
  const job = demo.state.jobs.find((item) => item.id === JOB);
  const app = demo.state.apps.find((item) => item.id === regId);
  const gate = job && plan ? evaluateReadiness(job, { dimensions: gateDimensions(plan.blockIds) }) : null;
  const predecessor = gate?.records.find((record) => record.dim === 'predecessor');
  const holds = gate?.records.find((record) => record.dim === 'hold');

  function changeStep(index) {
    setMessage(null);
    onStep(index);
  }

  function reset() {
    demo.reset();
    setPlan(null);
    setRegId(null);
    setNotes(false);
    changeStep(0);
    headingRef.current?.focus();
  }

  function report(result, success) {
    setMessage({
      ok: result.ok,
      text: result.ok ? success : result.message || result.errors?.join(' ') || 'The policy denied this action.',
    });
  }

  function compose() {
    const draft = { ...matchIntent(EXAMPLE_PROMPT), station: STATION };
    const result = validateManifest(draft, demo.state.blocks, { allowUnpinned: true });
    if (result.ok) setPlan({ ...draft, manifest: result.manifest });
    report(result, 'Manifest validated for this synthetic station scope.');
  }

  function assignDrill() {
    const result = demo.applyReadinessAction(JOB, { type: 'replace-tool', actor: 'tool-crib', toolId: 'DR-208' });
    report(result, 'Synthetic tool crib assignment recorded. Readiness recalculated from the replacement record.');
  }

  function register() {
    const result = demo.registerApp({ ...plan, appName: 'KS-04 Kit Readiness', station: STATION }, { reuse: false });
    if (result.ok) setRegId(result.id);
    report(result, 'Manifest registered with owner, station and pinned block versions.');
  }

  const canContinue = (step !== 2 || plan) && (step !== 4 || gate?.ready) &&
    (step !== 5 || app?.status === 'promoted');

  return (
    <section className="guide-panel" aria-labelledby="guide-step-title" data-testid="guide-step">
      <div className="guide-progress-head">
        <p className="commons-overline">STEP {step + 1} OF {GUIDE_STEPS.length}</p>
        <span>{current.time}</span>
      </div>
      <ol className="guide-progress" aria-label="Walkthrough progress">
        {GUIDE_STEPS.map((item, index) => (
          <li key={item.title} aria-current={index === step ? 'step' : undefined}
            className={index <= step ? 'filled' : ''}><span className="sr">{item.title}</span></li>
        ))}
      </ol>
      <h2 id="guide-step-title" ref={headingRef} tabIndex={-1}>{current.title}</h2>
      <div className="guide-controls">
        <button type="button" className="commons-button" disabled={step === 0} onClick={() => changeStep(step - 1)}>Previous</button>
        {step < GUIDE_STEPS.length - 1 ? (
          <button type="button" className="commons-button primary" disabled={!canContinue} onClick={() => changeStep(step + 1)}>Next</button>
        ) : <button type="button" className="commons-button primary" onClick={onExit}>Finish demo</button>}
      </div>


      {step === 0 && (
        <>
          <p>Discovering a missing tool or part at the point of work interrupts the shift and sends people looking for answers.</p>
          <dl className="guide-record">
            <div><dt>Work order</dt><dd>WO-4412 · Frame splice kit</dd></div>
            <div><dt>Station</dt><dd>KS-04 · Structural</dd></div>
            <div><dt>Local question</dt><dd>Can the scheduled operation start?</dd></div>
          </dl>
        </>
      )}

      {step === 1 && (
        <>
          <p>Floor teams compose apps from approved blocks. The Commons checks the manifest and captures operating evidence through the same architecture.</p>
          <p>ArsenalOS and Forge sit on the proposed enterprise boundary. Existing systems retain authority over execution, maintenance and quality records.</p>
        </>
      )}

      {step === 2 && (
        <>
          <blockquote>Which jobs at my station are missing parts or tools?</blockquote>
          {!plan ? (
            <button type="button" className="commons-button primary" data-testid="compose-guide" onClick={compose}>Compose from approved blocks</button>
          ) : (
            <ul className="guide-blocks" aria-label="Selected catalog blocks">
              {plan.manifest.map(({ id, version }) => {
                const block = demo.state.blocks.find((item) => item.id === id);
                return <li key={id}><strong>{block?.name || id}</strong><span>v{version}</span></li>;
              })}
            </ul>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <ReadinessSummary gate={gate} />
          <ul className="guide-evidence" aria-label="Readiness evidence">
            <li><strong>Work and station</strong><span>{job?.evidence?.operation?.id} · {job?.evidence?.operation?.stationId} · {job?.evidence?.operation?.scheduledOn}</span></li>
            <li><strong>People and qualifications</strong><span>{job?.evidence?.mechanic?.name} · {job?.evidence?.mechanic?.qualification}</span></li>
            <li><strong>Tools and calibration</strong>
              <span>{gate?.gaps.find((gap) => gap.dim === 'tool')?.reason || job?.evidence?.tool?.name}
                {job?.evidence?.tool?.validThrough && ` · valid through ${job.evidence.tool.validThrough}`}</span>
            </li>
            <li><strong>Materials and parts</strong><span>{job?.requirements?.materials.map((line) => {
              const stock = job.evidence?.parts?.lines?.find((item) => item.id === line.id);
              return `${line.name} ${stock?.kitted ?? 'unknown'}/${line.quantity}`;
            }).join(' · ')}</span></li>
            <li><strong>Engineering revision</strong><span>{job?.evidence?.drawing?.id} · revision {job?.evidence?.drawing?.revision}</span></li>
            <li><strong>Predecessor and quality</strong>
              <span>{predecessor?.ok ? `${job.evidence.predecessor.operations[0].id} complete` : predecessor?.reason}</span>
              <span>{holds?.ok ? 'No open quality or safety holds' : holds?.reason}</span>
            </li>
          </ul>
        </>
      )}

      {step === 4 && (
        <>
          <ReadinessSummary gate={gate} />
          {gate?.ready ? (
            <>
              <p className="guide-annotation">Synthetic tool crib · DR-208 assigned</p>
              <StationComparison jobs={demo.state.jobs} />
            </>
          ) : (
            <>
              <p className="guide-annotation">Synthetic scenario control · Tool crib</p>
              <p>Assign a compatible drill with current calibration. The gate rechecks all required evidence.</p>
              <button type="button" className="commons-button primary" data-testid="resolve-guide-tool"
                onClick={assignDrill}>Assign calibrated drill DR-208</button>
            </>
          )}
        </>
      )}

      {step === 5 && (
        <>
          <p className="guide-annotation">Synthetic governance controls</p>
          <div className="guide-approval">
            <button type="button" className="commons-button" data-testid="register-guide"
              onClick={register} disabled={!plan || !!app}>Register application</button>
            <button type="button" className="commons-button" disabled={!app || app.status === 'promoted'}
              onClick={() => report(demo.reviewApp(regId), 'Independent simulated IT approval recorded for this version.')}>Record simulated IT approval</button>
            <button type="button" className="commons-button primary" data-testid="promote-guide"
              disabled={!app || app.status === 'promoted'}
              onClick={() => report(demo.promoteApp(regId), 'Supported version promoted in the synthetic registry.')}>Promote to supported</button>
          </div>
          {app && <p className="guide-annotation">{app.name} · v{app.version} · {app.status === 'promoted' ? 'Promoted' : 'Registered'}</p>}
        </>
      )}

      {step === 6 && (
        <>
          <p>One synthetic calibration exception went from detected to resolved. The review and promotion are visible in the same registry.</p>
          <dl className="guide-record">
            <div><dt>Lean measurement</dt><dd>Capture exception open and resolution times. Compare queue time and first-pass result with a comparable baseline.</dd></div>
            <div><dt>Production boundary</dt><dd>Enforce identity, policy and audit in a server-side runtime. Integrate through approved connectors and authoritative systems.</dd></div>
          </dl>
        </>
      )}

      <div role="status" className={message ? `guide-message ${message.ok ? 'success' : 'error'}` : ''}>{message?.text}</div>
      <button type="button" className="commons-button quiet guide-notes-toggle" aria-expanded={notes} aria-controls="presenter-notes"
        onClick={() => setNotes(!notes)}>Walkthrough notes <span aria-hidden="true">{notes ? '−' : '+'}</span></button>
      <p className="guide-notes" id="presenter-notes" hidden={!notes}>{current.notes}</p>
      <div className="guide-utilities">
        <button type="button" className="commons-button quiet" onClick={reset} title="Restore synthetic records and return to step one">Reset walkthrough</button>
        <button type="button" className="commons-button quiet" onClick={onExit}>Return to architecture</button>
      </div>
    </section>
  );
}

function ReadinessSummary({ gate }) {
  return (
    <div className={`guide-readiness ${gate?.ready ? 'is-ready' : 'is-held'}`} role="status">
      <strong>{gate?.ready ? 'Operationally ready' : 'Readiness blocked'}</strong>
      <span>{gate?.ready ? 'Required synthetic evidence validated.' : 'Review the tool and operation evidence for WO-4412.'}</span>
      <span>Formal manufacturing release remains a separate decision.</span>
    </div>
  );
}

function StationComparison({ jobs }) {
  const current = analyzeBoard(jobs.filter((job) => job.station === STATION), comparisonDimensions);
  return (
    <dl className="guide-record" aria-label="Synthetic station comparison">
      <div><dt>Operationally ready · synthetic snapshot</dt>
        <dd>{baseline.readyCount}/{baseline.rows.length} → {current.readyCount}/{current.rows.length} operations</dd></div>
      <div><dt>Modeled discovery workload</dt>
        <dd>{baseline.idleMinutes} → {current.idleMinutes} min</dd></div>
      <div><dt>Model assumption</dt><dd>Sum of fixed weights for failed checks across the station.</dd></div>
    </dl>
  );
}
