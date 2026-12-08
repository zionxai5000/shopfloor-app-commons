export function About({ onTour }) {
  return (
    <div className="page">
      <header className="page-head">
        <p className="kicker">About</p>
        <h1>Governed applications for local manufacturing needs</h1>
        <p className="lede">
          Manufacturing teams can use shared work, tool and qualification records to assemble an application for their station.
          Corporate IT can review the resulting manifest, monitor usage and support useful versions.
        </p>
      </header>
      <div className="about-grid">
        <section className="card">
          <h2>Prototype scope</h2>
          <p>The browser runs deterministic composition and readiness rules against synthetic data. It simulates application approval, promotion and retirement.</p>
          <p>The guided demo uses a fresh in-memory scenario. Advanced exploration saves its synthetic changes in this browser.</p>
        </section>
        <section className="card">
          <h2>Production boundary</h2>
          <p>Production would require verified enterprise identity, server-side access and policy checks, approved connectors and auditable deployment.</p>
          <p>ArsenalOS and Forge represent proposed integration points. Existing enterprise systems retain manufacturing release authority.</p>
        </section>
      </div>
      <div className="toolbar">
        <button type="button" className="btn primary" onClick={onTour}>Start the four-minute demo</button>
      </div>
    </div>
  );
}
