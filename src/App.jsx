import { useEffect, useRef, useState } from 'react';
import Architecture, { ArchitectureDetails, architectureNodes } from './Architecture.jsx';
import { DemoProvider, useDemo } from './demo-context.jsx';
import { Road } from './views/Road.jsx';
import { Catalog } from './views/Catalog.jsx';
import { Builder } from './views/Builder.jsx';
import { Runner } from './views/Runner.jsx';
import { Registry } from './views/Registry.jsx';
import { Governance } from './views/Governance.jsx';
import { Standards } from './views/Standards.jsx';
import { About } from './views/About.jsx';
import { Guide, GUIDE_STEPS } from './views/Guide.jsx';

const ADVANCED = [
  ['road', 'Paved road'], ['catalog', 'Catalog'], ['builder', 'Builder'],
  ['registry', 'Registry'], ['governance', 'Governance'], ['standards', 'Standards'],
  ['about', 'About'],
];

const WORKSPACES = {
  compose: ['builder', 'Open the builder'],
  catalog: ['catalog', 'Browse the catalog'],
  validation: ['governance', 'Open governance'],
  execution: ['app', 'Open the station board', 'app-kit-gate'],
  monitoring: ['app', 'Explore scenario metrics', 'app-kit-gate'],
  registry: ['registry', 'Open the registry'],
  'paved-road': ['road', 'Explore the paved road'],
  semantic: ['road', 'Explore the entity feeds'],
};

function parseHash() {
  const [view, id, capabilityId] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (view === 'app' && id) {
    try {
      return { view, appId: decodeURIComponent(id) };
    } catch {
      return { view: 'registry' };
    }
  }
  if (view === 'registry' && id === 'capabilities') return { view, capabilityMap: true, capabilityId };
  if (view === 'catalog' && id) return { view, blockId: id };
  if (view === 'guide' || ADVANCED.some(([key]) => key === view)) return { view };
  return { view: 'architecture' };
}

export function App() {
  const demo = useDemo();
  const [route, setRoute] = useState(parseHash);
  const [step, setStep] = useState(0);
  const [nodeId, setNodeId] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);
  const nodeTrigger = useRef(null);
  const drawerTitle = useRef(null);
  const guideHeading = useRef(null);
  const resetTrigger = useRef(null);
  const isGuide = route.view === 'guide';
  const isMap = route.view === 'architecture' || isGuide;
  const node = nodeId ? architectureNodes[nodeId] : null;
  const destination = nodeId ? WORKSPACES[nodeId] : null;

  useEffect(() => {
    function sync() {
      setRoute(parseHash());
      setStep(0);
      setNodeId(null);
      setResetOpen(false);
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    const label = isGuide ? 'Guided demo' : isMap ? 'Architecture' : route.capabilityMap ? 'Capability Map' :
      ADVANCED.find(([key]) => key === route.view)?.[1] || 'App runtime';
    document.title = `Commons · ${label}`;
  }, [route.view, route.capabilityMap, isGuide, isMap]);

  useEffect(() => {
    if (nodeId) drawerTitle.current?.focus();
  }, [nodeId]);

  useEffect(() => {
    if (isGuide) guideHeading.current?.focus();
  }, [isGuide, step]);

  useEffect(() => {
    if (!nodeId) return undefined;
    function escape(event) {
      if (event.key === 'Escape') {
        setNodeId(null);
        nodeTrigger.current?.focus();
      }
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [nodeId]);

  function go(view, appId) {
    setNodeId(null);
    setResetOpen(false);
    const hash = view === 'app' ? `#/app/${encodeURIComponent(appId)}` : `#/${view}`;
    if (window.location.hash === hash) setRoute(parseHash());
    else window.location.hash = hash;
  }

  function closeDrawer() {
    setNodeId(null);
    nodeTrigger.current?.focus();
  }

  function changeStep(next) {
    setNodeId(null);
    setStep(next);
  }

  function requestReset(event) {
    resetTrigger.current = event.currentTarget;
    setResetOpen(true);
  }

  function resetAll() {
    demo.reset();
    changeStep(0);
    go('architecture');
    requestAnimationFrame(() => document.getElementById('architecture-title')?.focus());
  }

  return (
    <div className="commons-shell">
      <a className="skip-link" href="#content" onClick={(event) => {
        event.preventDefault();
        document.getElementById('content')?.focus();
      }}>Skip to main content</a>
      <header className="commons-header">
        <div className="commons-header-inner">
          <a className="commons-brand" href="#/architecture" onClick={(event) => {
            event.preventDefault();
            go('architecture');
          }}>
            <span className="commons-brand-icon" aria-hidden="true"><i /><i /><i /><i /></span>
            <span><strong>Commons</strong><small>SHOP-FLOOR APPLICATIONS</small></span>
          </a>
          <nav className="commons-mode-nav" aria-label="Primary">
            <button type="button" aria-current={isMap && !isGuide ? 'page' : undefined}
              onClick={() => go('architecture')}>Architecture</button>
            <button type="button" aria-current={isGuide ? 'page' : undefined}
              onClick={() => go('guide')} data-testid="start-tour">Guided demo</button>
            <button type="button" aria-current={!isMap ? 'page' : undefined}
              onClick={() => go('registry')}>Advanced exploration</button>
          </nav>
          <span className="commons-prototype">Synthetic prototype</span>
        </div>
        {!isMap && (
          <nav className="commons-advanced-nav" aria-label="Advanced workspaces">
            {ADVANCED.map(([key, label]) => (
              <button key={key} type="button" aria-current={route.view === key ? 'page' : undefined}
                data-testid={`nav-${key}`} onClick={() => go(key)}>{label}</button>
            ))}
          </nav>
        )}
      </header>

      <main id="content" tabIndex={-1}>
        {demo.storageStatus && <p className="commons-storage-status" role="status">{demo.storageStatus}</p>}
        {isMap ? (
          <section className="commons-workspace" aria-labelledby="architecture-title">
            <div className="commons-intro">
              <div>
                <p className="commons-overline">{isGuide ? 'GUIDED DEMO  /  4 MINUTES' : 'SYSTEM ARCHITECTURE'}</p>
                <h1 id="architecture-title" tabIndex={-1}>Shop-floor App Commons</h1>
                <p>Compose governed applications for local manufacturing needs.</p>
              </div>
              {!isGuide && <button type="button" className="commons-button primary"
                onClick={() => go('guide')}>Start the four-minute demo <span aria-hidden="true">→</span></button>}
            </div>
            <div className={`commons-map-layout${isGuide || node ? ' with-rail' : ''}`}>
              <div className="commons-map" data-testid="architecture-map">
                <Architecture activeId={nodeId || (isGuide ? GUIDE_STEPS[step].node : null)}
                  onSelect={(id, trigger) => {
                    nodeTrigger.current = trigger;
                    setNodeId(id);
                  }} compact={isGuide || Boolean(node)} />
              </div>
              {isGuide && (
                <div className={`commons-rail${node ? ' suspended' : ''}`} hidden={Boolean(node)}>
                  <DemoProvider isolated>
                    <Guide step={step} headingRef={guideHeading} onStep={changeStep}
                      onExit={() => go('architecture')} />
                  </DemoProvider>
                </div>
              )}
              {node && (
                <aside className="commons-rail commons-drawer" data-testid="architecture-detail" aria-labelledby="drawer-title">
                  <div className="commons-drawer-header">
                    <p className="commons-overline">COMPONENT DETAILS</p>
                    <button className="commons-button quiet" type="button" onClick={closeDrawer}>Close details</button>
                  </div>
                  <h2 tabIndex={-1} ref={drawerTitle} id="drawer-title">{node.title}</h2>
                  <ArchitectureDetails node={node} />
                  {destination && <button type="button" className="commons-button"
                    onClick={() => go(destination[0], destination[2])}>{destination[1]} <span aria-hidden="true">→</span></button>}
                </aside>
              )}
            </div>
          </section>
        ) : (
          <>
            {route.view === 'road' && <Road onOpenApp={(id) => go('app', id)} />}
            {route.view === 'catalog' && <Catalog key={route.blockId || 'catalog'} blockId={route.blockId} />}
            {route.view === 'builder' && <Builder key={demo.resetCount} onOpen={(id) => go('app', id)} />}
            {route.view === 'registry' && (
              <Registry showCapabilityMap={route.capabilityMap} capabilityId={route.capabilityId} onOpen={(id) => go('app', id)} />
            )}
            {route.view === 'governance' && <Governance />}
            {route.view === 'standards' && <Standards />}
            {route.view === 'about' && <About onTour={() => go('guide')} />}
            {route.view === 'app' && <Runner appId={route.appId} onMissing={() => go('registry')} />}
          </>
        )}
      </main>
      <footer className="commons-footer">
        <span>Synthetic manufacturing data · Proposed enterprise integrations · Prototype controls</span>
        <button type="button" className="commons-button quiet" data-testid="reset" onClick={requestReset}>Reset demo data</button>
      </footer>
      {resetOpen && (
        <ResetDialog onReset={resetAll} onClose={() => {
          setResetOpen(false);
          resetTrigger.current?.focus();
        }} />
      )}
    </div>
  );
}

function ResetDialog({ onReset, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="commons-reset-dialog" onCancel={onClose} aria-labelledby="reset-title">
      <h2 id="reset-title">Reset demo data?</h2>
      <p>Restore the original synthetic records and clear changes in this browser.</p>
      <div className="row-actions">
        <button type="button" className="commons-button" autoFocus onClick={onClose}>Cancel</button>
        <button type="button" className="commons-button primary" onClick={onReset}>Confirm reset</button>
      </div>
    </dialog>
  );
}
