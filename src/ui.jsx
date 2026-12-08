import { useLayoutEffect, useRef } from 'react';

export function Modal({ title, onClose, children, footer }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog className="commons-legacy-dialog" aria-label={title} ref={ref} onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <header className="modal-head">
        <h2>{title}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>Close</button>
      </header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-foot">{footer}</footer>}
    </dialog>
  );
}

export function StatusPill({ value }) {
  const met = value === 'covered' || value === 'pass' || value === true;
  const partial = value === 'partial';
  const label = value === true ? 'Yes' : value === false ? 'No' : value;
  return <span className={`pill ${met ? 'met' : partial ? 'partial' : 'gap'}`}>{label}</span>;
}

export function InheritPanel({ report, leftTitle = 'Inherited controls', rightTitle = 'Remaining gaps' }) {
  if (!report) return null;
  return (
    <div className="inherit-grid">
      <section data-testid="inherited-controls">
        <h3>{leftTitle} <span className="count">{report.inherited.length}</span></h3>
        {report.inherited.length === 0 && <p className="quiet">Nothing is inherited yet.</p>}
        <ul className="check-list">
          {report.inherited.map((item) => (
            <li key={`${item.framework}-${item.text}`}>
              <span className="kicker">{item.framework}</span>
              <p>{item.text}</p>
            </li>
          ))}
        </ul>
        {report.notApplicable.length > 0 && (
          <div className="na-block">
            <h4>Not applicable</h4>
            <ul className="check-list">
              {report.notApplicable.map((item) => (
                <li key={`${item.framework}-${item.text}`}>
                  <span className="kicker">{item.framework}</span>
                  <p>{item.text}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      <section data-testid="remaining-gaps">
        <h3>{rightTitle} <span className="count">{report.gaps.length}</span></h3>
        {report.gaps.length === 0 ? (
          <p className="clear-gap">The simulated control mapping shows no open gaps. Review the manifest and scope before promoting.</p>
        ) : (
          <ul className="check-list gaps">
            {report.gaps.map((item) => (
              <li key={`${item.framework}-${item.text}`}>
                <span className="kicker">{item.framework}</span>
                <p>{item.text}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function DaysNote() {
  return (
    <p className="days-note">
      Block evidence applies to the approved version and scope. Reviewers still verify the application’s dependencies, permissions and open gaps.
    </p>
  );
}

export function BlockTags({ block }) {
  return (
    <div className="tag-row">
      {(block.isa95 || []).map((level) => (
        <span key={level} className="pill level">{levelLabel(level)}</span>
      ))}
      <span className={`pill ${block.cui ? 'cui' : 'met'}`}>{block.cui ? 'CUI' : 'Not CUI'}</span>
      {block.cui && <span className="pill">AC</span>}
      {block.cui && <span className="pill">AU</span>}
      {block.ai && <span className="pill partial">AI · {block.ai.risk}</span>}
      <span className={`pill ${block.status === 'approved' ? 'met' : block.status === 'in-review' ? 'partial' : 'gap'}`}>
        {block.status === 'in-review' ? 'In review' : block.status === 'approved' ? 'Approved' : 'Rejected'}
      </span>
    </div>
  );
}

const LEVEL_LABEL = { L0: 'L0 Shop floor', L1: 'L1 Control', L2: 'L2 Control', L3: 'L3 MES', L4: 'L4 ERP' };

export function levelLabel(level) {
  return LEVEL_LABEL[level] || level;
}
