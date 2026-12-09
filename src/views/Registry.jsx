import { useMemo, useState } from 'react';
import { STATIONS, leanValue, promotionReadiness } from '../model.js';
import { archiveEligibility, validAppApproval, validateManifest } from '../governance.js';
import { useDemo } from '../demo-context.jsx';
import { Modal } from '../ui.jsx';
import { isReusableApp } from '../capabilities.js';
import { CapabilityMap } from './CapabilityMap.jsx';

export function Registry({ onOpen, showCapabilityMap = false, capabilityId }) {
  const { state, forkAppResult, reviewApp, promoteApp, archiveApp, restoreApp, persona } = useDemo();
  const [forkFor, setForkFor] = useState(null);
  const [promoteFor, setPromoteFor] = useState(null);
  const [archiveFor, setArchiveFor] = useState(null);
  const [forkForm, setForkForm] = useState({ name: '', owner: persona.name, station: 'KS-06' });
  const [forkError, setForkError] = useState('');
  const [notice, setNotice] = useState('');

  const forest = useMemo(() => {
    const byParent = new Map();
    state.apps.forEach((app) => {
      const key = app.parentId || 'root';
      byParent.set(key, [...(byParent.get(key) || []), app]);
    });
    const roots = state.apps.filter((app) => !app.parentId || !state.apps.some((parent) => parent.id === app.parentId));
    return { roots, byParent };
  }, [state.apps]);

  function openFork(app) {
    const other = STATIONS.find((station) => station.id !== app.station) || STATIONS[0];
    setForkForm({ name: `${app.name} · ${other.id}`, owner: persona.name, station: other.id });
    setForkError('');
    setForkFor(app);
  }

  function submitFork(event) {
    event.preventDefault();
    if (!forkForm.owner.trim() || !forkForm.name.trim()) {
      setForkError('A fork needs a name and an owner.');
      return;
    }
    const result = forkAppResult(forkFor.id, { name: forkForm.name.trim(), owner: forkForm.owner.trim(), station: forkForm.station });
    if (!result.ok) {
      setForkError(result.errors.join(' '));
      return;
    }
    setForkFor(null);
    onOpen(result.id);
  }

  const selected = promoteFor && state.apps.find((app) => app.id === promoteFor.id);
  const readiness = selected ? promotionReadiness(selected, state.blocks) : null;
  const reviewed = validAppApproval(selected);
  const archive = archiveFor ? archiveEligibility(archiveFor, state) : null;

  return (
    <div className="page">
      <header className="page-head">
        <p className="kicker">App registry</p>
        <h1>{showCapabilityMap ? 'Capability Map' : 'What gets used is visible. What sits idle is flagged.'}</h1>
        <p className="lede">
          {showCapabilityMap
            ? 'Explore manufacturing capabilities to find approved blocks and apps other stations can reuse.'
            : 'Each version records its owner, station, block versions and lineage. Synthetic IT review binds to the exact app manifest and station. After 30 days of inactivity, active apps without dependencies can be archived.'}
        </p>
        {notice && <p className="notice" role="status">{notice}</p>}
      </header>
      <nav className="registry-views" aria-label="Registry views">
        <a href="#/registry" aria-current={!showCapabilityMap ? 'page' : undefined}>Applications</a>
        <a href="#/registry/capabilities" aria-current={showCapabilityMap ? 'page' : undefined}>Capability Map</a>
      </nav>
      {showCapabilityMap ? (
        <CapabilityMap state={state} capabilityId={capabilityId} onOpen={onOpen} onFork={openFork} />
      ) : (
        <>
          <div className="table-wrap" data-tour="registry">
            <table className="table">
              <thead>
                <tr>
                  <th>App</th>
                  <th>Owner</th>
                  <th>Station</th>
                  <th>Example users</th>
                  <th>Weekly opens</th>
                  <th>Synthetic indicator</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {state.apps.map((app) => {
                  const retirement = archiveEligibility(app, state);
                  const available = isReusableApp(app, validateManifest(app, state.blocks));
                  return (
                    <tr key={app.id} className={app.status === 'archived' ? 'muted-row' : ''}>
                      <td>
                        {available
                          ? <button type="button" className="linkish" onClick={() => onOpen(app.id)}>{app.name}</button>
                          : <strong>{app.name}</strong>}
                        <div className="quiet">v{app.version}{app.parentId ? ' · fork' : ''}</div>
                      </td>
                      <td>{app.owner}</td>
                      <td className="mono">{app.station}</td>
                      <td>{app.users}</td>
                      <td>{app.weeklyUses}</td>
                      <td>
                        <strong>{app.lean}</strong>
                        <div>{leanValue(app, state)}</div>
                        <div className="quiet">{app.leanNote}</div>
                      </td>
                      <td>
                        <span className={`badge ${app.status === 'promoted' ? 'promoted' : app.status === 'archived' ? 'archived' : 'ready'}`}>{app.status}</span>
                        {retirement.ok && <div className="stale">Unused {retirement.age} days. Eligible for archive.</div>}
                      </td>
                      <td>
                        <div className="row-actions">
                        <button type="button" className="btn small ghost" disabled={!available} data-testid={`fork-${app.id}`} onClick={() => openFork(app)}>Fork</button>
                        {app.status !== 'archived' && app.status !== 'promoted' && (
                          <button type="button" className="btn small" data-testid={`promote-${app.id}`} onClick={() => { setNotice(''); setPromoteFor(app); }}>Review promotion</button>
                        )}
                        {app.status !== 'archived' ? (
                          <button type="button" className="btn small ghost" data-testid={`archive-${app.id}`} onClick={() => setArchiveFor(app)}>Archive</button>
                        ) : (
                          <button type="button" className="btn small ghost" onClick={() => {
                            const result = restoreApp(app.id);
                            setNotice(result?.ok ? 'App restored for station reevaluation.' : result?.errors?.join(' ') || 'Restore was blocked.');
                          }}>Restore</button>
                        )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="quiet">Example usage and readiness signals are based on synthetic data.</p>

          <section className="lineage">
            <h2>Lineage</h2>
            <p className="quiet">Forks stay attached to the app they came from. A published block is a contribution from the app that submitted it.</p>
            <ul className="tree">
              {forest.roots.map((app) => (
                <LineNode key={app.id} app={app} byParent={forest.byParent} blocks={state.blocks} />
              ))}
            </ul>
          </section>
        </>
      )}

      {forkFor && (
        <Modal
          title={`Fork ${forkFor.name}`}
          onClose={() => setForkFor(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setForkFor(null)}>Cancel</button>
              <button type="submit" form="fork-form" className="btn primary">Fork to that station</button>
            </>
          )}
        >
          <form id="fork-form" onSubmit={submitFork}>
            <p>The fork keeps exact block versions and a link to its parent version. It starts at version 0.1.0 and requires its own review for the new station.</p>
            <label className="field">App name<input value={forkForm.name} onChange={(event) => setForkForm({ ...forkForm, name: event.target.value })} /></label>
            <label className="field">Owner<input value={forkForm.owner} onChange={(event) => setForkForm({ ...forkForm, owner: event.target.value })} /></label>
            <label className="field">Station
              <select value={forkForm.station} onChange={(event) => setForkForm({ ...forkForm, station: event.target.value })}>
                {STATIONS.filter((station) => station.id !== forkFor.station).map((station) => (
                  <option key={station.id} value={station.id}>{station.id} · {station.name}</option>
                ))}
              </select>
            </label>
            {forkError && <p className="notice">{forkError}</p>}
          </form>
        </Modal>
      )}

      {promoteFor && readiness && (
        <Modal
          title={`Promote ${selected.name}`}
          onClose={() => setPromoteFor(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setPromoteFor(null)}>Close</button>
              <button
                type="button"
                className="btn"
                disabled={!readiness.ok || reviewed}
                data-testid="record-app-review"
                onClick={() => {
                  const result = reviewApp(selected.id);
                  setNotice(result?.ok ? 'Synthetic IT review recorded.' : result?.errors?.join(' ') || 'Review was blocked.');
                }}
              >
                Record synthetic IT review
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!readiness.ok || !reviewed}
                data-testid="confirm-promote"
                onClick={() => {
                  const result = promoteApp(selected.id);
                  setNotice(result?.ok ? 'Synthetic promotion recorded.' : result?.errors?.join(' ') || 'Promotion was blocked.');
                  if (result?.ok) setPromoteFor(null);
                }}
              >
                Promote
              </button>
            </>
          )}
        >
          <p>Promotion requires applicable evidence and an independent reviewer for the exact manifest. {reviewed ? 'Synthetic IT review recorded.' : 'Synthetic IT review pending.'}</p>
          <ul className="check-list">
            {readiness.checks.map((check) => (
              <li key={check.id}>
                <span className={`pill ${check.met ? 'met' : 'gap'}`}>{check.met ? 'Met' : 'Open'}</span>
                <p><strong>{check.label}.</strong> {check.detail}</p>
              </li>
            ))}
          </ul>
          {readiness.report.gaps.length > 0 && (
            <>
              <h3>Remaining gaps</h3>
              <ul className="plain">
                {readiness.report.gaps.map((gap) => <li key={gap.text}>{gap.framework}: {gap.text}</li>)}
              </ul>
            </>
          )}
          <h3>Manifest</h3>
          <p>{selected.manifest.map(({ id, version }) => `${id}@${version}`).join(', ')}</p>
          <h3>Audit trail</h3>
          <ul className="history">
            {selected.history.map((row) => (
              <li key={`${row.at}-${row.event}`}><span className="mono">{row.version}</span> {row.at} · {row.actor} · {row.event}</li>
            ))}
          </ul>
        </Modal>
      )}

      {archiveFor && archive && (
        <Modal
          title={`Archive ${archiveFor.name}`}
          onClose={() => setArchiveFor(null)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setArchiveFor(null)}>Cancel</button>
              <button type="button" className="btn primary" disabled={!archive.ok} onClick={() => {
                const result = archiveApp(archiveFor.id);
                setNotice(result?.ok ? 'App archived. Its audit and lineage remain available.' : result?.errors?.join(' ') || 'Archive was blocked.');
                if (result?.ok) setArchiveFor(null);
              }}>Archive</button>
            </>
          )}
        >
          {archive.ok
            ? <p>Unused {archive.age} days. Archiving removes runtime access and retains the audit trail.</p>
            : <ul>{archive.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
        </Modal>
      )}
    </div>
  );
}

function LineNode({ app, byParent, blocks }) {
  const children = byParent.get(app.id) || [];
  const contributions = blocks.filter((block) => block.sourceAppId === app.id);
  return (
    <li>
      <div className="tree-card">
        <strong>{app.name}</strong>
        <span className="quiet">{app.owner} · {app.station} · {app.status}</span>
        {app.parentId && <span className="quiet">Forked from parent v{app.parentVersion}</span>}
        {contributions.map((block) => (
          <span key={block.id} className="quiet">Contribution: {block.name} ({block.status})</span>
        ))}
      </div>
      {children.length > 0 && (
        <ul>
          {children.map((child) => <LineNode key={child.id} app={child} byParent={byParent} blocks={blocks} />)}
        </ul>
      )}
    </li>
  );
}
