import { useEffect, useMemo, useRef, useState } from 'react';
import { EXAMPLE_PROMPT, PRESETS, assess, blockMap, matchIntent } from '../model.js';
import { loadLlmConfig, pickBlocks } from '../ai.js';
import { useDemo } from '../demo-context.jsx';
import { validateManifest } from '../manifest.js';
import { InheritPanel, Modal } from '../ui.jsx';

export function Builder({ onOpen }) {
  const { state, registerApp, submitPlanBlock } = useDemo();
  const [prompt, setPrompt] = useState('');
  const [station, setStation] = useState('KS-04');
  const [plan, setPlan] = useState(null);
  const [revealed, setRevealed] = useState(0);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [llm, setLlm] = useState(() => loadLlmConfig());
  const [publishOpen, setPublishOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftAbout, setDraftAbout] = useState('');
  const [publishError, setPublishError] = useState('');

  const liveRequest = useRef(null);
  useEffect(() => () => liveRequest.current?.abort(), []);

  useEffect(() => {
    if (!plan) return undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setRevealed(plan.blockIds.length);
      return undefined;
    }
    setRevealed(0);
    const timers = plan.blockIds.map((_, index) => setTimeout(() => setRevealed(index + 1), 380 * (index + 1)));
    return () => timers.forEach(clearTimeout);
  }, [plan]);

  const blocks = blockMap(state.blocks);
  const validation = useMemo(() => plan
    ? validateManifest({ ...plan, station }, state.blocks, { allowUnpinned: true })
    : null, [plan, station, state.blocks]);
  const report = useMemo(() => plan
    ? assess({ ...plan, station, manifest: validation.manifest }, state.blocks)
    : null, [plan, station, state.blocks, validation]);

  async function assemble(nextPrompt, preset) {
    const text = (nextPrompt ?? prompt).trim();
    if (!text) {
      setNotice('Write a prompt, or start from a preset.');
      return;
    }
    liveRequest.current?.abort();
    setBusy(false);
    setNotice('');
    if (preset) {
      setPlan({ ...preset.build(text, 'preset'), station });
      return;
    }
    if (!live) {
      setPlan({ ...matchIntent(text), station });
      return;
    }
    if (!llm.apiKey.trim()) {
      setPlan({ ...matchIntent(text), station });
      setNotice('Live AI is on, but there is no key in this tab. Showing the deterministic match instead.');
      return;
    }
    const request = new AbortController();
    liveRequest.current = request;
    setBusy(true);
    try {
      const picked = await pickBlocks({
        ...llm, prompt: text, catalog: state.blocks, optIn: true, signal: request.signal,
      });
      if (request.signal.aborted) return;
      const suggestion = { ...picked, station };
      const checked = validateManifest(suggestion, state.blocks, { allowUnpinned: true });
      if (!checked.ok) throw new Error('The live suggestion did not pass catalog validation.');
      setPlan(suggestion);
      setNotice('Live suggestion. Application validation uses the catalog and station policy.');
    } catch (error) {
      if (request.signal.aborted) return;
      setPlan({ ...matchIntent(text), station });
      setNotice(`${error.message} Showing the deterministic match instead.`);
    } finally {
      if (liveRequest.current === request) {
        liveRequest.current = null;
        setBusy(false);
      }
    }
  }

  function openApp() {
    if (!plan) return;
    const result = registerApp({ ...plan, station });
    if (result.ok) onOpen(result.id);
    else setNotice(result.errors.join(' '));
  }

  function submitPublish(event) {
    event.preventDefault();
    if (!plan || plan.blockIds.length < 2) {
      setPublishError('Combine at least two blocks before publishing.');
      return;
    }
    if (!draftName.trim() || !draftAbout.trim()) {
      setPublishError('Name the block and say what it does.');
      return;
    }
    const publication = submitPlanBlock({ ...plan, station }, {
      name: draftName.trim(),
      description: draftAbout.trim(),
    });
    if (!publication.ok) {
      setPublishError(publication.errors.join(' '));
      return;
    }
    setPublishOpen(false);
    setNotice(`“${draftName.trim()}” is in the IT review queue. Only approved versions can be used.`);
  }

  return (
    <div className="page">
      <header className="page-head">
        <p className="kicker">Builder</p>
        <h1>Start from a preset, or from the sentence in front of you.</h1>
        <p className="lede">
          Default matching is deterministic: the same words resolve to the same blocks, and each block says why. Live AI is optional and never required for the demo.
        </p>
      </header>

      <div className="builder">
        <section className="builder-entry" data-tour="prompt">
          <h2>Presets</h2>
          <div className="preset-row">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn ghost"
                data-testid={`preset-${preset.id}`}
                onClick={() => {
                  setPrompt(preset.prompt);
                  assemble(preset.prompt, preset);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <h2>Or a blank prompt</h2>
          <label className="field">
            <span>What do you need at the station?</span>
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder={EXAMPLE_PROMPT}
              rows={4}
              maxLength={2000}
              disabled={busy}
              data-testid="prompt"
            />
          </label>
          <label className="field inline">
            <span>Station</span>
            <select value={station} disabled={busy} onChange={(event) => setStation(event.target.value)} aria-label="Station">
              {['KS-04', 'KS-06', 'HB-02', 'PS-12', 'OB-01', 'WB-02'].map((id) => (
                <option key={id} value={id}>{id}</option>
              ))}
            </select>
          </label>
          <div className="live-row">
            <label className="switch">
              <input
                type="checkbox"
                checked={live}
                onChange={(event) => {
                  setLive(event.target.checked);
                  if (!event.target.checked) {
                    liveRequest.current?.abort();
                    setLlm(loadLlmConfig());
                  }
                }}
                data-testid="live-ai"
              />
              <span>Live AI mode</span>
            </label>
            <span className="quiet">{live ? 'Sends the synthetic prompt and approved catalog names to the OpenAI API when you build.' : 'Deterministic keyword match. Default.'}</span>
          </div>
          {live && (
            <div className="llm-box">
              <p>Use example text only. The key is held in memory while this panel is enabled.</p>
              <p>Endpoint <span className="mono">{llm.baseUrl}</span></p>
              <label className="field">Model
                <input value={llm.model} disabled={busy} onChange={(event) => setLlm({ ...llm, model: event.target.value })} autoComplete="off" />
              </label>
              <label className="field">API key
                <input type="password" value={llm.apiKey} disabled={busy} onChange={(event) => setLlm({ ...llm, apiKey: event.target.value })} autoComplete="off" data-testid="api-key" />
              </label>
              <div className="row-actions">
                <button type="button" className="btn ghost small" onClick={() => {
                  liveRequest.current?.abort();
                  setLlm(loadLlmConfig());
                }}>Clear key</button>
              </div>
            </div>
          )}
          <button type="button" className="btn primary" data-testid="build" disabled={busy} onClick={() => assemble(prompt)}>
            {busy ? 'Asking the model…' : 'Build on the road'}
          </button>
          {notice && <p className="notice" role="status">{notice}</p>}
        </section>

        <section className="rail" data-tour="rail" aria-live="polite">
          {!plan && <div className="rail-empty">Approved blocks will lock in here, with the reason each one was pulled.</div>}
          {plan && (
            <>
              <header className="rail-head">
                <div>
                  <p className="mono-label">{plan.source === 'model' ? 'Live model' : plan.source === 'preset' ? 'Preset' : 'Deterministic match'}</p>
                  <h2>{plan.appName}</h2>
                </div>
                {revealed < plan.blockIds.length && (
                  <button type="button" className="btn ghost small" onClick={() => setRevealed(plan.blockIds.length)}>Skip animation</button>
                )}
              </header>
              <ol className="snaps">
                {plan.reasons.map((item, index) => {
                  const block = blocks[item.id];
                  const shown = index < revealed;
                  return (
                    <li key={item.id} className={`snap ${shown ? 'shown' : ''}`} style={{ animationDelay: `${index * 40}ms` }}>
                      <div className="snap-top">
                        <span className="mono">{String(index + 1).padStart(2, '0')}</span>
                        <strong>{block?.name || item.id}</strong>
                        <em className={shown ? (item.role === 'release rule' ? 'rule' : '') : 'pending'}>{shown ? item.role : 'Not matched'}</em>
                      </div>
                      {shown && <p>{item.why}</p>}
                    </li>
                  );
                })}
              </ol>
              {revealed >= plan.blockIds.length && report && (
                <>
                  <InheritPanel report={report} />
                  <p className="quiet">Catalog annotations illustrate how a review might be scoped. Production controls need independent evidence.</p>
                  {!validation.ok && <ul className="plain">{validation.errors.map((error) => <li key={error}>{error}</li>)}</ul>}
                  <div className="row-actions">
                    <button type="button" className="btn primary" data-testid="open-app" disabled={!validation.ok} onClick={openApp}>Open the app</button>
                    <button
                      type="button"
                      className="btn"
                      data-testid="publish-block"
                      disabled={!validation.ok || plan.blockIds.length < 2}
                      onClick={() => {
                        setDraftName(`${plan.appName} pattern`);
                        setDraftAbout(plan.prompt);
                        setPublishError('');
                        setPublishOpen(true);
                      }}
                    >
                      Publish as block
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {publishOpen && (
        <Modal
          title="Publish as a block"
          onClose={() => setPublishOpen(false)}
          footer={(
            <>
              <button type="button" className="btn ghost" onClick={() => setPublishOpen(false)}>Cancel</button>
              <button type="submit" form="publish-form" className="btn primary">Send to review</button>
            </>
          )}
        >
          <form id="publish-form" onSubmit={submitPublish}>
            <p>This combination goes to the IT queue. The submitting owner and catalog version are recorded. A separate reviewer evaluates approved use of the pattern.</p>
            <label className="field">Name
              <input value={draftName} maxLength={100} onChange={(event) => setDraftName(event.target.value)} />
            </label>
            <label className="field">What it does
              <textarea rows={3} value={draftAbout} maxLength={1500} onChange={(event) => setDraftAbout(event.target.value)} />
            </label>
            {publishError && <p className="notice">{publishError}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
