import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IDLE_MINUTES,
  INSPECTION,
  SCHEDULE,
  WAIT_PER_HELD,
  WORK_INSTRUCTIONS,
  analyzeBoard,
  answerQuestion,
  assess,
  classifyDefect,
  feedsFor,
  gateDimensions,
  shiftNote,
  stationById,
} from '../model.js';
import { validateManifest } from '../manifest.js';
import { DEMO_AS_OF, readinessActions } from '../readiness.js';
import { useDemo } from '../demo-context.jsx';
import { InheritPanel, Modal } from '../ui.jsx';

export function Runner({ appId, onMissing }) {
  const demo = useDemo();
  const app = demo.state.apps.find((item) => item.id === appId);

  const validation = app ? validateManifest(app, demo.state.blocks) : null;
  const runnable = ['active', 'promoted'].includes(app?.status) && validation?.ok;
  const opened = useRef(null);
  useEffect(() => {
    if (runnable && opened.current !== app.id) {
      opened.current = app.id;
      demo.touchApp(app.id);
    }
  }, [app, demo, runnable]);

  if (app?.status === 'archived') {
    return (
      <section className="page">
        <h1>Archived application</h1>
        <p>The registry retains the manifest and history. Execution is disabled.</p>
        <button type="button" className="btn" onClick={onMissing}>Back to the registry</button>
      </section>
    );
  }

  if (!app) {
    return (
      <div className="page">
        <h1>That app is not on the road.</h1>
        <button type="button" className="btn" onClick={onMissing}>Back to the registry</button>
      </div>
    );
  }

  if (!runnable) {
    return (
      <section className="page">
        <h1>Application cannot run</h1>
        <ul>{(validation.errors.length ? validation.errors : ['This application is unavailable for execution.']).map((error) => <li key={error}>{error}</li>)}</ul>
        <button type="button" className="btn" onClick={onMissing}>Back to the registry</button>
      </section>
    );
  }

  const runtimeBlockIds = validation.expanded.map(({ id }) => id);
  return (
    <div className="page">
      <AppHead app={app} />
      {app.runner === 'station-gate' && <StationBoard app={app} runtimeBlockIds={runtimeBlockIds} />}
      {app.runner === 'gemba' && <Gemba app={app} />}
      {app.runner === 'generic' && <Generic app={app} runtimeBlockIds={runtimeBlockIds} />}
    </div>
  );
}

function AppHead({ app }) {
  const { persona } = useDemo();
  const station = stationById(app.station);
  return (
    <header className="page-head">
      <p className="kicker">{app.runner === 'station-gate' ? 'Station board' : app.runner === 'gemba' ? 'Gemba log' : 'Floor app'} · v{app.version}</p>
      <h1>{app.name}</h1>
      <p className="lede">
        {app.summary} Home station {station.id} {station.name}. Synthetic badge {persona.name} · {persona.badge}.
      </p>
      <p className="quiet">Lean signal: {app.lean}. {app.leanNote}</p>
    </header>
  );
}

function StationBoard({ app, runtimeBlockIds }) {
  const { state, applyReadinessAction } = useDemo();
  const [filter, setFilter] = useState('all');
  const [notice, setNotice] = useState('');
  const jobs = state.jobs.filter((job) => job.station === app.station);
  const board = analyzeBoard(jobs, gateDimensions(runtimeBlockIds));
  const visible = board.rows.filter((row) => filter === 'all' || (filter === 'ready' ? row.ready : !row.ready));
  const feeds = feedsFor(jobs);

  function resolve(jobId, action) {
    const result = applyReadinessAction(jobId, action);
    setNotice(result?.message || 'The synthetic action could not be applied.');
  }

  return (
    <div>
      <p className="estimate">
        Synthetic snapshot · {DEMO_AS_OF}. This board assesses operational readiness. Formal manufacturing release remains with the authorized manufacturing and quality workflow.
      </p>
      <div className="metrics" data-tour="board">
        <article data-testid="metric-flow">
          <span>Operationally ready</span>
          <strong>{board.readyCount}/{board.rows.length}</strong>
          <em>Snapshot count</em>
        </article>
        <article>
          <span>Blocked operations</span>
          <strong>{board.heldCount}</strong>
          <em>At least one required check failed</em>
        </article>
        <article data-testid="metric-idle">
          <span>Discovery workload</span>
          <strong>{board.idleMinutes} min</strong>
          <em>Illustrative modeled input</em>
        </article>
        <article data-testid="metric-wait">
          <span>Assumed queue burden</span>
          <strong>{board.waitMinutes} min</strong>
          <em>{board.heldCount} blocked × {WAIT_PER_HELD} min</em>
        </article>
      </div>
      <details className="math">
        <summary>Model assumptions</summary>
        <p>Discovery workload adds fixture weights for failed checks in the snapshot. Queue burden assigns each blocked operation a fixed delay. Overlapping delays, avoided time, measured throughput, and first-pass yield are outside these estimates.</p>
        <ul>
          {Object.entries(IDLE_MINUTES).map(([dim, minutes]) => (
            <li key={dim}>{board.byDim[dim].count} × {board.byDim[dim].label.toLowerCase()} × {minutes} min = {board.byDim[dim].minutes} min</li>
          ))}
        </ul>
      </details>
      <div className="toolbar">
        {['all', 'held', 'ready'].map((key) => (
          <button key={key} type="button" className={`btn small ${filter === key ? 'primary' : 'ghost'}`} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {key === 'all' ? `All ${board.rows.length}` : key === 'held' ? `Blocked ${board.heldCount}` : `Ready ${board.readyCount}`}
          </button>
        ))}
      </div>
      {notice && <p className="note" role="status">{notice}</p>}
      {visible.length === 0 && <p className="rail-empty">{board.rows.length ? 'No operations match this filter.' : `No example jobs are staged at ${app.station}.`}</p>}
      <div className="jobs">
        {visible.map((row) => {
          const actions = readinessActions(row);
          return (
            <article key={row.id} className={`job ${row.ready ? 'ready' : 'held'}`} data-testid={`job-${row.id}`}>
              <header>
                <div>
                  <span className="mono">{row.evidence?.operation?.id || row.id} · {row.station}</span>
                  <h2>{row.title}</h2>
                </div>
                <span className={`badge ${row.ready ? 'ready' : 'held'}`}>{row.ready ? 'Operationally ready' : 'Blocked'}</span>
              </header>
              {!row.ready && <ul className="reasons">{row.gaps.map((gap) => <li key={gap.dim}>{gap.reason}</li>)}</ul>}
              <details className="math">
                <summary>Readiness checks</summary>
                <ul>
                  {row.records.map((record) => <li key={record.dim}>{record.label} · {record.ok ? 'Confirmed' : record.reason}</li>)}
                </ul>
              </details>
              {actions.length > 0 && (
                <div className="toolbar" aria-label={`Synthetic scenario controls for ${row.id}`}>
                  {actions.map((action) => (
                    <button key={action.type} type="button" className="btn small" data-testid={`resolve-${row.id}-${action.dim}`} onClick={() => resolve(row.id, action)}>
                      Simulate {action.label}
                    </button>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
      <details className="math">
        <summary>Tool, material, engineering and people records</summary>
        <div className="onto">
          <MiniFeed title="Tools" rows={feeds.tools} />
          <MiniFeed title="Parts" rows={feeds.parts} />
          <MiniFeed title="Drawings" rows={feeds.drawings} />
          <MiniFeed title="Mechanics" rows={feeds.mechanics} />
        </div>
      </details>
      <PublishBar app={app} />
    </div>
  );
}

function MiniFeed({ title, rows }) {
  return (
    <article className="feed">
      <h3>{title}</h3>
      <ul>
        {rows.map((row) => <li key={row.job} className={row.ok ? '' : 'bad'}>{row.text}</li>)}
      </ul>
    </article>
  );
}

function Gemba({ app }) {
  const { state, addFinding, setFindingStatus } = useDemo();
  const [showAll, setShowAll] = useState(false);
  const [form, setForm] = useState({ text: '', station: app.station, severity: 'Flow', owner: '', due: '' });
  const [error, setError] = useState('');
  const findings = state.findings.filter((finding) => showAll || finding.station === app.station);
  const open = findings.filter((finding) => finding.status === 'open');
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const overdue = open.filter((finding) => finding.due < today).length;
  const quality = open.filter((finding) => finding.severity === 'Quality').length;
  const note = useMemo(() => shiftNote(state.findings, state.jobs, app.station), [state.findings, state.jobs, app.station]);

  function submit(event) {
    event.preventDefault();
    if (!form.text.trim() || !form.owner.trim() || !form.due) {
      setError('A finding needs what you saw, an owner, and a due date.');
      return;
    }
    if (!addFinding({ ...form, text: form.text.trim(), owner: form.owner.trim() })) {
      setError('Enter a valid station, severity and due date.');
      return;
    }
    setForm({ ...form, text: '', owner: '', due: '' });
    setError('');
  }

  return (
    <div data-tour="board">
      <div className="metrics">
        <article><span>Open findings</span><strong>{open.length}</strong><em>Station backlog</em></article>
        <article><span>Overdue findings</span><strong>{overdue}</strong><em>Past the due date</em></article>
        <article><span>Open quality findings</span><strong>{quality}</strong><em>Station backlog</em></article>
      </div>
      <div className="split-app">
        <form className="card" onSubmit={submit}>
          <h2>New backlog item</h2>
          <label className="field">What you saw
            <textarea rows={3} value={form.text} onChange={(event) => setForm({ ...form, text: event.target.value })} />
          </label>
          <div className="form-grid">
            <label className="field">Station
              <select value={form.station} onChange={(event) => setForm({ ...form, station: event.target.value })}>
                {['KS-04', 'KS-06', 'HB-02', 'PS-12', 'OB-01', 'WB-02'].map((id) => <option key={id}>{id}</option>)}
              </select>
            </label>
            <label className="field">Severity
              <select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value })}>
                <option>Safety</option>
                <option>Quality</option>
                <option>Flow</option>
              </select>
            </label>
            <label className="field">Owner
              <input value={form.owner} onChange={(event) => setForm({ ...form, owner: event.target.value })} placeholder="Name" />
            </label>
            <label className="field">Due date
              <input type="date" value={form.due} onChange={(event) => setForm({ ...form, due: event.target.value })} />
            </label>
          </div>
          {error && <p className="notice">{error}</p>}
          <button type="submit" className="btn primary" data-testid="add-finding">Add to the backlog</button>
        </form>
        <div className="card">
          <div className="toolbar">
            <h2>Findings</h2>
            <button type="button" className="btn ghost small" onClick={() => setShowAll((value) => !value)}>
              {showAll ? 'This station' : 'All stations'}
            </button>
          </div>
          {findings.length === 0 && <p className="quiet">No findings at this station yet. Add one, or show all stations.</p>}
          <ul className="findings">
            {findings.map((finding) => (
              <li key={finding.id} className={finding.status === 'done' ? 'done' : ''}>
                <div>
                  <span className={`badge ${finding.severity === 'Safety' ? 'held' : 'review'}`}>{finding.severity}</span>
                  <span className="mono">{finding.station}</span>
                  <p>{finding.text}</p>
                  <p className="quiet">Owner {finding.owner} · due {finding.due}</p>
                </div>
                <button type="button" className="btn small ghost" onClick={() => setFindingStatus(finding.id, finding.status === 'open' ? 'done' : 'open')}>
                  {finding.status === 'open' ? 'Mark done' : 'Reopen'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <section className="card">
        <h2>Shift note</h2>
        <p>The shift-report writer assembled this from the records. It did not call a live model. Illustrative example, not a measured handover.</p>
        <p className="note" data-testid="shift-note">{note}</p>
      </section>
      <PublishBar app={app} />
    </div>
  );
}

function Generic({ app, runtimeBlockIds }) {
  const { state } = useDemo();
  return (
    <div className="generic" data-tour="board">
      {runtimeBlockIds.map((id) => <BlockPanel key={id} id={id} app={app} state={state} />)}
      <PublishBar app={app} />
    </div>
  );
}

function BlockPanel({ id, app, state }) {
  const block = state.blocks.find((item) => item.id === id);
  if (!block) return null;
  return (
    <section className="card">
      <p className="mono-label">{block.category}</p>
      <h2>{block.name}</h2>
      <PanelBody id={id} app={app} state={state} />
    </section>
  );
}

function PanelBody({ id, app, state }) {
  const demo = useDemo();
  if (id === 'ui-kpi' || id === 'dc-jobs') {
    const jobs = state.jobs.filter((job) => job.station === app.station);
    if (id === 'ui-kpi') {
      return (
        <div className="metrics compact">
          <article><span>Synthetic operations</span><strong>{jobs.length}</strong><em>Scheduled at {app.station}</em></article>
          <article><span>Registered runs</span><strong>{app.weeklyUses}</strong><em>Fixture value and local activity</em></article>
        </div>
      );
    }
    return jobs.length ? (
      <ul className="plain">
        {jobs.map((job) => <li key={job.id}><span className="mono">{job.id}</span> {job.title}</li>)}
      </ul>
    ) : <p className="quiet">No example jobs at {app.station}.</p>;
  }
  if (id === 'dc-parts' || id === 'dc-tools' || id === 'dc-drawings' || id === 'dc-quals') {
    const jobs = state.jobs.filter((job) => job.station === app.station);
    if (!jobs.length) return <p className="quiet">No example source records at {app.station}.</p>;
    const feeds = feedsFor(jobs);
    const rows = id === 'dc-parts' ? feeds.parts : id === 'dc-tools' ? feeds.tools : id === 'dc-drawings' ? feeds.drawings : feeds.mechanics;
    return <ul className="plain">{rows.map((row) => <li key={row.job} className={row.ok ? '' : 'bad'}>{row.job}: {row.text}</li>)}</ul>;
  }
  if (id === 'ui-inspect') return <InspectForm />;
  if (id === 'ai-defect') return <DefectBox />;
  if (id === 'ai-qa') return <QuestionBox />;
  if (id === 'ai-schedule') return <ScheduleBox />;
  if (id === 'ai-shift' || id === 'ui-handover') {
    return <p className="note">{shiftNote(state.findings, state.jobs, app.station)}</p>;
  }
  if (id === 'ui-gemba') {
    const open = state.findings.filter((finding) => finding.status === 'open').length;
    return <p>{open} open findings in the shared log. Open the Gemba app to add one.</p>;
  }
  if (id === 'ui-station' || id === 'ui-exception') {
    return <p>This template is the station list. In the readiness-gate app it is the full board.</p>;
  }
  return <p>{demo.state.blocks.find((block) => block.id === id)?.summary}</p>;
}

function InspectForm() {
  const { state, setInspection } = useDemo();
  const done = INSPECTION.filter((item) => state.inspection[item.id]).length;
  return (
    <div>
      <p className="quiet">Checklist completion: {done} of {INSPECTION.length} shift checks. Stored in this browser.</p>
      <ul className="checks">
        {INSPECTION.map((item) => (
          <li key={item.id}>
            <label>
              <input type="checkbox" checked={Boolean(state.inspection[item.id])} onChange={(event) => setInspection(item.id, event.target.checked)} />
              {item.label}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DefectBox() {
  const [text, setText] = useState('Porosity along the toe of the fillet');
  const [result, setResult] = useState(null);
  return (
    <div>
      <p className="quiet">Example rules, not a live model. No match is left unclassified on purpose.</p>
      <label className="field">Description
        <textarea rows={2} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <button type="button" className="btn small" onClick={() => setResult(classifyDefect(text))}>Classify</button>
      {result && (
        <p className="note" data-testid="defect-result"><strong>{result.title}.</strong> {result.note} <span className="quiet">({result.confidence})</span></p>
      )}
    </div>
  );
}

function QuestionBox() {
  const [wi, setWi] = useState(WORK_INSTRUCTIONS[0].id);
  const [question, setQuestion] = useState('What if the drill calibration is expired?');
  const [result, setResult] = useState(null);
  return (
    <div>
      <p className="quiet">Answers only from the selected work instruction. Example corpus, not a live model.</p>
      <label className="field">Instruction
        <select value={wi} onChange={(event) => setWi(event.target.value)}>
          {WORK_INSTRUCTIONS.map((item) => <option key={item.id} value={item.id}>{item.id} rev {item.rev} · {item.title}</option>)}
        </select>
      </label>
      <label className="field">Question
        <input value={question} onChange={(event) => setQuestion(event.target.value)} />
      </label>
      <button type="button" className="btn small" onClick={() => setResult(answerQuestion(question, wi))}>Ask</button>
      {result && <p className="note"><span className="mono">{result.wi.id} rev {result.wi.rev}.</span> {result.text}</p>}
    </div>
  );
}

function ScheduleBox() {
  const { state, setScheduleHours } = useDemo();
  return (
    <div>
      <label className="field">Crane delay, hours: {state.scheduleHours}
        <input type="range" min="0" max="8" value={state.scheduleHours} onChange={(event) => setScheduleHours(Number(event.target.value))} />
      </label>
      <ul className="plain">
        {SCHEDULE.map((job) => {
          const slips = state.scheduleHours > job.slack;
          return <li key={job.id} className={slips ? 'bad' : ''}>{job.id} {job.title} · slack {job.slack}h · {slips ? 'Slips past the example shift window' : 'Still inside the window'}</li>;
        })}
      </ul>
      <p className="quiet">Illustrative slack. The slider does not write the plan.</p>
    </div>
  );
}

function PublishBar({ app }) {
  const { state, submitBlock } = useDemo();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`${app.name} pattern`);
  const [about, setAbout] = useState(app.summary);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const report = useMemo(() => assess(app, state.blocks), [app, state.blocks]);

  function submit(event) {
    event.preventDefault();
    if (app.blockIds.length < 2) {
      setError('Combine at least two blocks before publishing.');
      return;
    }
    if (!name.trim() || !about.trim()) {
      setError('Name the block and say what it does.');
      return;
    }
    const result = submitBlock({ name: name.trim(), description: about.trim(), blockIds: app.blockIds, sourceAppId: app.id });
    if (!result.ok) {
      setError(result.errors.join(' '));
      return;
    }
    setDone(`“${name.trim()}” was submitted for synthetic IT review.`);
    setOpen(false);
  }

  return (
    <section className="card publish-card">
      <h2>Standards on this app</h2>
      <InheritPanel report={report} />
      <div className="row-actions">
        <button type="button" className="btn" onClick={() => { setError(''); setOpen(true); }}>Publish as block</button>
      </div>
      {done && <p className="notice" role="status">{done}</p>}
      {open && (
        <Modal
          title="Publish as a block"
          onClose={() => setOpen(false)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" form="runner-publish" className="btn primary">Send to review</button>
            </>
          )}
        >
          <form id="runner-publish" onSubmit={submit}>
            <p>Owner will be Casey Lin. The block stays in review until IT approves it.</p>
            <label className="field">Name<input value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field">What it does<textarea rows={3} value={about} onChange={(event) => setAbout(event.target.value)} /></label>
            {error && <p className="notice">{error}</p>}
          </form>
        </Modal>
      )}
    </section>
  );
}
