import { useEffect, useMemo, useRef } from 'react';
import { buildCapabilityMap } from '../capabilities.js';
import { blockPermissionScopes } from '../manifest.js';
import './capability-map.css';

const registryMap = '#/registry/capabilities';

export function CapabilityMap({ state, capabilityId, onOpen, onFork }) {
  const capabilities = useMemo(() => buildCapabilityMap(state), [state.apps, state.blocks]);
  const selected = capabilities.find(({ id }) => id === capabilityId) || capabilities[0];
  const heading = useRef(null);
  useEffect(() => {
    if (capabilityId) heading.current?.focus();
  }, [capabilityId]);

  return (
    <>
      <nav className="capability-map" aria-label="Manufacturing capabilities">
        {capabilities.map(({ id, name, summary, blocks, apps }) => (
          <a key={id} className="capability-node" href={`${registryMap}/${id}`}
            aria-current={selected.id === id ? 'true' : undefined}>
            <strong>{name}</strong>
            <span>{summary}</span>
            <small>{blocks.length} approved {blocks.length === 1 ? 'block' : 'blocks'} · {apps.length} {apps.length === 1 ? 'app' : 'apps'}</small>
          </a>
        ))}
      </nav>
      <section className="capability-detail" aria-labelledby="capability-title">
        <header>
          <h2 id="capability-title" tabIndex={-1} ref={heading}>{selected.name}</h2>
          <p className="quiet">Open an app, fork it for another station, or inspect the blocks it uses.</p>
        </header>
        <div className="capability-columns">
          <section aria-labelledby="capability-blocks">
            <h3 id="capability-blocks">Approved blocks</h3>
            {selected.blocks.length === 0 && <p className="quiet">No approved blocks are mapped to this capability.</p>}
            <ul className="capability-assets">
              {selected.blocks.map((block) => (
                <li key={block.id}>
                  <a href={`#/catalog/${block.id}`} className="capability-asset-link">{block.name}</a>
                  <p className="quiet">v{block.version} · {block.owner}</p>
                  <p>{block.summary}</p>
                  <p className="capability-scope">
                    <span>Permission scope</span>
                    {blockPermissionScopes(block).map((scope) => <code key={scope}>{scope}</code>)}
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="capability-apps">
            <h3 id="capability-apps">Apps using these blocks</h3>
            {selected.apps.length === 0 && <p className="quiet">No current apps use these blocks.</p>}
            <ul className="capability-assets">
              {selected.apps.map(({ app, matches }) => (
                <li key={app.id}>
                  <div className="capability-app-title">
                    <strong>{app.name}</strong>
                    <span className={`badge ${app.status === 'promoted' ? 'promoted' : 'ready'}`}>{app.status}</span>
                  </div>
                  <p className="quiet">{app.station} · v{app.version} · {app.owner}{app.parentId ? ' · Fork' : ''}</p>
                  <p className="capability-used">Uses {matches.map(({ name }) => name).join(', ')}</p>
                  <div className="row-actions">
                    <button type="button" className="btn small" aria-label={`Open app ${app.name}`} onClick={() => onOpen(app.id)}>Open app</button>
                    <button type="button" className="btn small ghost" aria-label={`Fork app ${app.name}`} onClick={() => onFork(app)}>Fork app</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </section>
    </>
  );
}
