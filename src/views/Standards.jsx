import { CERT_DISCLAIMER, FRAMEWORKS, ISA95, coverage } from '../model.js';
import { useDemo } from '../demo-context.jsx';
import { StatusPill, levelLabel } from '../ui.jsx';

export function Standards() {
  const { state } = useDemo();
  const stats = coverage(state.blocks);
  const visible = state.blocks.filter((block) => block.status !== 'rejected');

  return (
    <div className="page">
      <header className="page-head">
        <p className="kicker">Standards</p>
        <h1>Illustrative control mappings</h1>
        <aside className="cert-banner" data-testid="standards-disclaimer">
          <strong>{CERT_DISCLAIMER}</strong>
          <p>These synthetic tags illustrate how a catalog can document the applicability of standards. Production assessments require verified evidence.</p>
        </aside>
      </header>

      <div className="frameworks">
        {FRAMEWORKS.map((framework) => (
          <article key={framework.id} className="framework">
            <h2>{framework.name}</h2>
            <p>{framework.line}</p>
          </article>
        ))}
      </div>

      <section className="coverage">
        <h2>Example tags across the approved catalog</h2>
        <div className="metrics">
          <article><span>ISA-95 assigned</span><strong>{stats.isa95}/{stats.approved}</strong><em>L0 shop floor through L4 ERP</em></article>
          <article><span>Quality traceability</span><strong>{stats.quality}/{stats.approved}</strong><em>ISO 9001 / AS9100 fields</em></article>
          <article><span>Synthetic CUI flags</span><strong>{stats.cui}</strong><em>Mapped to AC and AU evidence</em></article>
          <article><span>AI blocks</span><strong>{stats.ai}</strong><em>Measure partial on {stats.rmf.measurePartial}</em></article>
        </div>
        <ul className="plain coverage-notes">
          <li>ISA-95 spans {Object.values(ISA95).map((level) => level.short).join(' · ')}. The prototype approves station reads and bounded pattern invocation.</li>
          <li>Example NIST AI RMF mappings record Govern for {stats.rmf.govern}/{stats.ai}, Map for {stats.rmf.map}/{stats.ai}, Measure for {stats.rmf.measure}/{stats.ai} and Manage for {stats.rmf.manage}/{stats.ai} AI blocks. Measurement needs observed error rates.</li>
          <li>Example ISO/IEC 42001 mappings record policy for {stats.iso42001.policy}/{stats.ai}, impact for {stats.iso42001.impact}/{stats.ai}, operations for {stats.iso42001.operations}/{stats.ai} and performance evaluation for {stats.iso42001.performance}/{stats.ai} AI blocks.</li>
          <li>Example DoD Responsible AI mappings record Responsible for {stats.rai.responsible}/{stats.ai}, Equitable for {stats.rai.equitable}/{stats.ai}, Traceable for {stats.rai.traceable}/{stats.ai}, Reliable for {stats.rai.reliable}/{stats.ai} and Governable for {stats.rai.governable}/{stats.ai} AI blocks.</li>
          <li>{stats.inReview} block{stats.inReview === 1 ? ' is' : 's are'} awaiting catalog review.</li>
        </ul>
      </section>

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Block</th>
              <th>Status</th>
              <th>ISA-95</th>
              <th>CUI</th>
              <th>AC / AU</th>
              <th>Audit</th>
              <th>AI RMF</th>
              <th>42001</th>
              <th>Responsible AI</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((block) => (
              <tr key={block.id}>
                <td>
                  <strong>{block.name}</strong>
                  <div className="quiet">{block.owner} · v{block.version}</div>
                </td>
                <td>{block.status === 'in-review' ? 'In review' : 'Approved'}</td>
                <td>{(block.isa95 || []).map(levelLabel).join(', ')}</td>
                <td>{block.cui ? 'Synthetic flag' : '—'}</td>
                <td>{block.cui ? 'Access Control, Audit & Accountability' : '—'}</td>
                <td>{block.auditTrail ? 'Tagged' : '—'}</td>
                <td>{block.ai ? <Rmf block={block} /> : '—'}</td>
                <td>{block.ai ? <Iso block={block} /> : '—'}</td>
                <td>{block.ai ? <Rai block={block} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Rmf({ block }) {
  return (
    <span className="mini-pills">
      G <StatusPill value={block.ai.rmf.govern} /> M <StatusPill value={block.ai.rmf.map} /> Me <StatusPill value={block.ai.rmf.measure} /> Mg <StatusPill value={block.ai.rmf.manage} />
    </span>
  );
}

function Iso({ block }) {
  return (
    <span className="mini-pills">
      <StatusPill value={block.ai.iso42001.performance} />
    </span>
  );
}

function Rai({ block }) {
  const rai = block.ai.rai;
  const partials = Object.entries(rai).filter(([, value]) => value !== 'pass').map(([key]) => key);
  return <span>{partials.length ? `Partial: ${partials.join(', ')}` : 'Five tags mapped'}</span>;
}
