import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { INSPECTION, PERSONA, STATIONS } from './model.js';
import {
  DEMO_AUTHOR,
  DEMO_REVIEWER,
  archiveRegisteredApp,
  forkRegisteredApp,
  promoteRegisteredApp,
  recordAppUse,
  registerApp,
  restoreRegisteredApp,
  reviewApp,
  reviewBlock,
  submitBlock,
} from './governance.js';
import { applyReadinessAction as transitionReadiness } from './readiness.js';
import { clearLlmConfig } from './ai.js';
import {
  STORAGE_KEY,
  freshState,
  loadState,
  resetStateStorage,
  repairStateStorage,
  saveState,
  validFinding,
} from './storage.js';

const DemoContext = createContext(null);
const allowedInspections = new Set(INSPECTION.map(({ id }) => id));
const allowedStations = new Set(STATIONS.map(({ id }) => id));

function nextLog(state, message) {
  const event = { id: crypto.randomUUID(), at: new Date().toISOString(), message };
  return [event, ...state.logs].slice(0, 40);
}

export function DemoProvider({ children, isolated = false }) {
  const [state, setState] = useState(isolated ? freshState : loadState);
  const current = useRef(state);
  const [storageStatus, setStorageStatus] = useState('');
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    if (isolated) return undefined;
    clearLlmConfig();
    if (!repairStateStorage()) setStorageStatus('Browser storage is unavailable. Changes are available until reload.');
    function synchronize(event) {
      if (event.storageArea !== window.localStorage || (event.key !== STORAGE_KEY && event.key !== null)) return;
      const next = loadState();
      current.current = next;
      setState(next);
      if (event.key === null || event.newValue === null) setResetCount((previous) => previous + 1);
    }
    window.addEventListener('storage', synchronize);
    return () => window.removeEventListener('storage', synchronize);
  }, [isolated]);

  const api = useMemo(() => {
    // React updates may be deferred. Apply domain commands to the latest committed
    // snapshot here and return their actual synchronous result to the caller.
    function commit(next) {
      if (next === current.current) return;
      current.current = next;
      setState(next);
      if (!isolated) setStorageStatus(saveState(next) ? '' : 'Browser storage is unavailable. Changes are available until reload.');
    }

    function command(operation, ...args) {
      const { state: next, result } = operation(current.current, ...args);
      if (result.ok) commit(next);
      return result;
    }

    return {
      state,
      storageStatus,
      resetCount,
      persona: PERSONA,
      reset() {
        const next = freshState();
        const cleared = isolated || resetStateStorage();
        if (!isolated) clearLlmConfig();
        current.current = next;
        setState(next);
        setResetCount((count) => count + 1);
        setStorageStatus(cleared ? '' : 'Browser storage is unavailable. Reset applied for this visit.');
      },
      applyReadinessAction(jobId, action) {
        const previous = current.current;
        const job = previous.jobs.find((candidate) => candidate.id === jobId);
        if (!job) return { ok: false, message: 'Work order could not be found.' };
        const result = transitionReadiness(job, action);
        if (result.ok && result.job !== job) {
          commit({
            ...previous,
            jobs: previous.jobs.map((candidate) => (candidate.id === jobId ? result.job : candidate)),
            logs: nextLog(previous, result.message),
          });
        }
        return result;
      },
      addFinding({ text, station, severity, owner, due }) {
        const item = { text, station, severity, owner, due, id: crypto.randomUUID(), status: 'open' };
        if (!validFinding(item) || !allowedStations.has(station)) return false;
        const previous = current.current;
        commit({
          ...previous,
          findings: [item, ...previous.findings].slice(0, 100),
          logs: nextLog(previous, `Synthetic ${severity.toLowerCase()} finding assigned to ${owner}, due ${due}.`),
        });
        return true;
      },
      setFindingStatus(id, status) {
        if (!['open', 'done'].includes(status)) return;
        const previous = current.current;
        const item = previous.findings.find((finding) => finding.id === id);
        if (!item || item.status === status) return;
        commit({
          ...previous,
          findings: previous.findings.map((finding) => (finding.id === id ? { ...finding, status } : finding)),
        });
      },
      setInspection(id, value) {
        if (!allowedInspections.has(id) || typeof value !== 'boolean') return;
        const previous = current.current;
        if (previous.inspection[id] === value) return;
        commit({ ...previous, inspection: { ...previous.inspection, [id]: value } });
      },
      setScheduleHours(hours) {
        const previous = current.current;
        if (!Number.isInteger(hours) || hours < 0 || hours > 8 || previous.scheduleHours === hours) return;
        commit({ ...previous, scheduleHours: hours });
      },
      registerApp(plan, options) {
        return command(registerApp, plan, options);
      },
      ensureApp(plan) {
        return command(registerApp, plan).id ?? null;
      },
      touchApp(id) {
        return command(recordAppUse, id, DEMO_AUTHOR);
      },
      submitBlock(input) {
        return command(submitBlock, input, DEMO_AUTHOR);
      },
      submitPlanBlock(plan, details) {
        const registration = registerApp(current.current, plan);
        if (!registration.result.ok) return registration.result;
        const submission = submitBlock(registration.state, {
          ...details, blockIds: plan.blockIds, sourceAppId: registration.result.id,
        }, DEMO_AUTHOR);
        if (submission.result.ok) commit(submission.state);
        return submission.result;
      },
      publishBlock(input) {
        return command(submitBlock, input, DEMO_AUTHOR).id ?? null;
      },
      approveBlock(id) {
        return command(reviewBlock, id, 'approve', DEMO_REVIEWER);
      },
      rejectBlock(id) {
        return command(reviewBlock, id, 'reject', DEMO_REVIEWER);
      },
      forkApp(id, input) {
        return command(forkRegisteredApp, id, input, DEMO_AUTHOR).id ?? null;
      },
      forkAppResult(id, input) {
        return command(forkRegisteredApp, id, input, DEMO_AUTHOR);
      },
      reviewApp(id) {
        return command(reviewApp, id, DEMO_REVIEWER);
      },
      promoteApp(id) {
        return command(promoteRegisteredApp, id, DEMO_REVIEWER);
      },
      archiveApp(id) {
        return command(archiveRegisteredApp, id, DEMO_AUTHOR);
      },
      restoreApp(id) {
        return command(restoreRegisteredApp, id, DEMO_AUTHOR);
      },
    };
  }, [state, storageStatus, resetCount, isolated]);

  return <DemoContext.Provider value={api}>{children}</DemoContext.Provider>;
}

export function useDemo() {
  const value = useContext(DemoContext);
  if (!value) throw new Error('useDemo must be used inside DemoProvider');
  return value;
}
