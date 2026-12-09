import { validAppPromotion, validateManifest } from './governance.js';

export const CAPABILITIES = [
  {
    id: 'kit-staging',
    name: 'Kit-staging readiness',
    summary: 'Check materials and surface blockers before the crew starts.',
    blockIds: ['dc-parts', 'ui-station', 'ui-exception'],
  },
  {
    id: 'tool-readiness',
    name: 'Tool readiness',
    summary: 'Check tool availability and calibration status.',
    blockIds: ['dc-tools'],
  },
  {
    id: 'workforce',
    name: 'Workforce readiness',
    summary: 'Verify a mechanic’s qualification for the work.',
    blockIds: ['dc-quals'],
  },
  {
    id: 'work-instructions',
    name: 'Work instructions',
    summary: 'Confirm the engineering revision and find approved instructions.',
    blockIds: ['dc-drawings', 'ai-qa'],
  },
  {
    id: 'quality-inspection',
    name: 'Quality & inspection',
    summary: 'Capture inspection findings and classify defects for review.',
    blockIds: ['ui-inspect', 'ai-defect', 'ui-coat'],
  },
  {
    id: 'production-flow',
    name: 'Production & flow',
    summary: 'See scheduled work, track findings, and hand over the shift.',
    blockIds: ['dc-jobs', 'ui-gemba', 'ui-kpi', 'ai-schedule', 'ai-shift', 'ui-handover'],
  },
];

export function isReusableApp(app, validation) {
  return validation.ok && (app.status === 'active' || (app.status === 'promoted' && validAppPromotion(app)));
}

export function buildCapabilityMap({ apps, blocks }) {
  const approved = blocks.flatMap((block) => {
    const validation = validateManifest({
      blockIds: [block.id], manifest: [{ id: block.id, version: block.version }],
    }, blocks, { catalogOnly: true });
    return validation.ok ? [{ block, expanded: validation.expanded }] : [];
  });

  const reusableApps = apps.flatMap((app) => {
    const validation = validateManifest(app, blocks);
    return isReusableApp(app, validation) ? [{ app, expanded: validation.expanded }] : [];
  });

  return CAPABILITIES.map((capability) => {
    const anchors = new Set(capability.blockIds);
    const related = approved.filter(({ expanded }) => expanded.some(({ id }) => anchors.has(id)));
    const relatedIds = new Set(related.map(({ block }) => block.id));
    return {
      ...capability,
      blocks: related.map(({ block }) => block),
      apps: reusableApps.flatMap(({ app, expanded }) => {
        const matches = expanded.filter(({ id }) => relatedIds.has(id));
        return matches.length ? [{ app, matches }] : [];
      }),
    };
  });
}
