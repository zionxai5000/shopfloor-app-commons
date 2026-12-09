import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { scan } from './a11y.js';

const STORAGE = 'commons.demo.v1';
const STEPS = [
  'The manufacturing problem',
  'Follow the architecture',
  'Compose the readiness gate',
  'Find the readiness exception',
  'Replace the expired drill',
  'Register and promote',
  'Governance and operational value',
];

async function screenshot(page, name, focus) {
  const directory = process.env.COMMONS_EVIDENCE_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  if (focus) await focus.evaluate((element) => {
    const header = document.querySelector('.commons-header');
    window.scrollBy(0, element.getBoundingClientRect().top - header.getBoundingClientRect().height - 10);
  });
  else await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: join(directory, `${name}.png`), animations: 'disabled' });
}

async function noHorizontalOverflow(page) {
  const bounds = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: document.documentElement.clientWidth,
  }));
  expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.viewportWidth);
}

function guide(page) {
  return page.getByTestId('guide-step');
}

function next(page) {
  return page.getByRole('button', { name: 'Next', exact: true });
}

async function advanceToException(page) {
  await page.getByRole('button', { name: 'Guided demo', exact: true }).click();
  await next(page).click();
  await next(page).click();
  await page.getByTestId('compose-guide').click();
  await next(page).click();
  await expect(guide(page)).toContainText('WO-4412');
  await expect(guide(page)).toContainText(/DR-114/);
  await expect(guide(page)).toContainText(/expired/i);
  await expect(guide(page)).toContainText(/held|blocked/i);
}

for (const [label, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  test.describe(label, () => {
    test.use({ viewport: { width, height } });

    test('architecture is responsive, all ten components open meaningful details, and keyboard navigation works', async ({ page }) => {
      await page.goto('/');
      const diagram = page.getByTestId('architecture-map');
      const details = page.getByTestId('architecture-detail');
      await expect(diagram).toBeVisible();
      await noHorizontalOverflow(page);
      await scan(page, `${label} architecture`);
      await screenshot(page, `after-${label}`);

      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();

      const nodes = diagram.getByRole('button');
      await expect(nodes).toHaveCount(10);
      await expect(diagram.getByRole('img', { name: /validated manifest configures application execution/i })).toBeVisible();
      await expect(diagram.getByRole('img', { name: /approved enterprise connector/i })).toBeVisible();
      const detailTexts = new Set();
      for (const [index, node] of (await nodes.all()).entries()) {
        await node.focus();
        await page.keyboard.press('Enter');
        await expect(details).toBeVisible();
        const description = await details.innerText();
        expect(description.length).toBeGreaterThan(250);
        for (const dimension of [/purpose/i, /inputs/i, /outputs/i, /dependencies/i, /implementation/i, /controls/i, /manufacturing value/i]) {
          expect(description, `component ${index + 1}`).toMatch(dimension);
        }
        expect(detailTexts.has(description)).toBe(false);
        detailTexts.add(description);
        await noHorizontalOverflow(page);
        if (index === 0) {
          await scan(page, `${label} architecture drawer`);
          await screenshot(page, `after-${label}-architecture-detail`, details);
        }
        await page.keyboard.press('Escape');
        await expect(details).toHaveCount(0);
        await expect(node).toBeFocused();
      }
    });

    test('seven-step guide completes offline, shows intermediate denials, and resets', async ({ page, context }) => {
      const unexpected = [];
      const origin = new URL(test.info().project.use.baseURL).origin;
      page.on('pageerror', (error) => unexpected.push(error.message));
      page.on('request', (request) => {
        if (new URL(request.url()).origin !== origin) unexpected.push(request.url());
      });
      await page.goto('/');
      await expect(page.getByTestId('architecture-map')).toBeVisible();
      await context.setOffline(true);
      await page.getByRole('button', { name: 'Guided demo', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
      const notes = page.getByRole('button', { name: 'Walkthrough notes', exact: true });
      await notes.click();
      await notes.click();

      for (const [index, heading] of STEPS.entries()) {
        await expect(guide(page).getByRole('heading', { name: heading, exact: true })).toBeVisible();
        await expect(page.getByTestId('architecture-map')).toBeVisible();
        switch (index) {
          case 2:
            await expect(next(page)).toBeDisabled();
            await page.getByTestId('compose-guide').click();
            break;
          case 3:
            await expect(guide(page)).toContainText('WO-4412');
            await expect(guide(page)).toContainText(/DR-114/);
            await expect(guide(page)).toContainText(/expired/i);
            await expect(guide(page)).toContainText(/held|blocked/i);
            await expect(guide(page)).toContainText(/WO-4412\/OP-10.*complete/i);
            await expect(guide(page)).toContainText(/no open quality or safety holds/i);
            await page.getByRole('button', { name: 'Previous', exact: true }).click();
            await expect(guide(page)).toContainText(STEPS[2]);
            await next(page).click();
            break;
          case 4:
            await expect(next(page)).toBeDisabled();
            await page.getByTestId('resolve-guide-tool').click();
            await expect(guide(page)).toContainText(/DR-208/);
            await expect(guide(page)).toContainText(/operationally ready/i);
            await expect(guide(page)).toContainText(/formal manufacturing release/i);
            await expect(guide(page)).toContainText('5/12 → 6/12');
            await expect(guide(page)).toContainText('201 → 179 min');
            break;
          case 5:
            await expect(next(page)).toBeDisabled();
            await page.getByTestId('register-guide').click();
            await page.getByTestId('promote-guide').click();
            await expect(guide(page).getByRole('status')).toContainText(/approval|review/i);
            await expect(next(page)).toBeDisabled();
            await page.getByRole('button', { name: 'Record simulated IT approval', exact: true }).click();
            await page.getByTestId('promote-guide').click();
            break;
          default:
            break;
        }
        await noHorizontalOverflow(page);
        await scan(page, `${label} guided step ${index + 1}`);
        await screenshot(page, `after-${label}-step-${index + 1}`, label === 'mobile' ? guide(page) : undefined);
        if (index < STEPS.length - 1) await next(page).click();
      }

      await page.getByRole('button', { name: 'Reset walkthrough' }).click();
      await expect(guide(page)).toContainText(STEPS[0]);
      await next(page).click();
      await next(page).click();
      await expect(next(page)).toBeDisabled();
      await page.getByTestId('compose-guide').click();
      await next(page).click();
      await expect(guide(page)).toContainText(/DR-114/);
      await expect(guide(page)).toContainText(/expired/i);
      await page.getByRole('button', { name: 'Return to architecture' }).click();
      await expect(guide(page)).toHaveCount(0);
      await expect(page.getByTestId('architecture-map')).toBeVisible();
      expect(unexpected).toEqual([]);
    });
  });
}

test('guided reload starts fresh, advanced changes persist, and global reset restores the expired drill', async ({ page }) => {
  await page.goto('/');
  await advanceToException(page);
  await next(page).click();
  await page.getByTestId('resolve-guide-tool').click();
  await page.reload();
  await expect(guide(page)).toContainText(STEPS[0]);

  await page.goto('/#/app/app-kit-gate');
  const flagship = page.getByTestId('job-WO-4412');
  await expect(flagship).toBeVisible();
  await expect(flagship).toContainText(/DR-114/);
  await flagship.getByTestId('resolve-WO-4412-tool').click();
  await expect(flagship).toContainText('Operationally ready');
  await page.reload();
  await expect(flagship).toBeVisible();
  await expect(flagship).toContainText('Operationally ready');
  await page.getByText('Tool, material, engineering and people records', { exact: true }).click();
  await expect(page.getByText(/Drill DR-208 · calibration valid/i)).toBeVisible();

  await page.getByRole('button', { name: 'Reset demo data', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm reset', exact: true }).click();
  await expect(page.getByTestId('architecture-map')).toBeVisible();
  await page.reload();
  await advanceToException(page);
});

for (const [label, badData] of [['malformed JSON', '{invalid'], ['invalid schema', '{"version":2,"jobs":[],"blocks":[]}']]) {
  test(`reload recovers from ${label} in browser storage`, async ({ page }) => {
    await page.goto('/');
    await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: STORAGE, value: badData });
    await page.reload();
    await expect(page.getByTestId('architecture-map')).toBeVisible();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), STORAGE)).not.toBe(badData);
    const state = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), STORAGE);
    expect(state).toMatchObject({ version: 2 });
    expect(state.jobs.length).toBeGreaterThan(0);
    expect(state.apps.length).toBeGreaterThan(0);
    await page.goto('/#/app/app-kit-gate');
    await expect(page.getByTestId('job-WO-4412')).toContainText(/DR-114.*expired/i);
  });
}

test('registry refuses to review or promote an application with open AI evaluation evidence', async ({ page }) => {
  await page.goto('/#/registry');
  await page.getByTestId('promote-app-inspect').click();
  const modal = page.getByRole('dialog');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(/measure|reliable|evaluation/i);
  await expect(modal.getByTestId('record-app-review')).toBeDisabled();
  await expect(modal.getByTestId('confirm-promote')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('promote-app-inspect')).toBeFocused();
});

test('advanced navigation preserves the Gemba backlog and browser history', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Advanced exploration' }).click();
  await page.getByRole('button', { name: 'Gemba Finding Log' }).click();
  await expect(page.getByRole('heading', { name: 'Gemba Finding Log', exact: true })).toBeVisible();
  await page.getByLabel('What you saw').fill('Synthetic QA finding: confirm drill crib signage');
  await page.getByLabel('Owner').fill('QA operator');
  await page.getByLabel('Due date').fill('2030-03-12');
  await page.getByTestId('add-finding').click();
  const finding = page.getByRole('listitem').filter({ hasText: 'Synthetic QA finding: confirm drill crib signage' });
  await expect(finding).toContainText('QA operator');
  await finding.getByRole('button', { name: 'Mark done' }).click();
  await page.goBack();
  await expect(page).toHaveURL(/#\/registry$/);
  await page.goForward();
  await expect(finding.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await page.reload();
  await expect(finding.getByRole('button', { name: 'Reopen' })).toBeVisible();
  await page.goto('/#/app/%E0%A4%A');
  await expect(page.getByTestId('nav-registry')).toHaveAttribute('aria-current', 'page');
});

test('archive blocks an active dependency and removes execution for an eligible retired app', async ({ page }) => {
  await page.goto('/#/registry');
  const modal = page.getByRole('dialog');
  const confirm = modal.getByRole('button', { name: 'Archive', exact: true });
  await page.getByTestId('archive-app-kit-gate').click();
  await expect(modal).toContainText(/registered fork/i);
  await expect(confirm).toBeDisabled();
  await page.keyboard.press('Escape');

  await page.getByTestId('archive-app-pipe').click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await page.goto('/#/app/app-pipe');
  await expect(page.getByRole('heading', { name: 'Archived application' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Archived application' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to the registry' }).click();
  const row = page.getByRole('row').filter({ hasText: 'Pipe Spool Tracker' });
  await row.getByRole('button', { name: 'Restore' }).click();
  await row.getByRole('button', { name: 'Pipe Spool Tracker' }).click();
  await expect(page.getByRole('heading', { name: 'Pipe Spool Tracker' })).toBeVisible();
});

test('optional AI is opt-in, falls back after a mocked failure, and keeps the tab key out of storage', async ({ page }) => {
  const testKey = 'synthetic-QA-key';
  let requests = 0;
  await page.route('https://api.openai.com/v1/chat/completions', async (route) => {
    requests += 1;
    await route.abort();
  });
  await page.goto('/#/builder');
  await expect(page.getByTestId('live-ai')).not.toBeChecked();
  await page.getByTestId('prompt').fill('Show me which jobs at my station are missing parts or tools');
  await page.getByTestId('build').click();
  await expect(page.getByText('Deterministic match', { exact: true })).toBeVisible();
  expect(requests).toBe(0);

  await page.getByTestId('live-ai').check();
  await page.getByTestId('api-key').fill(testKey);
  await page.getByTestId('build').click();
  await expect(page.getByText(/showing the deterministic match instead/i)).toBeVisible();
  expect(requests).toBe(1);
  const persisted = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  expect(persisted).not.toContain(testKey);
  await page.reload();
  await expect(page.getByTestId('live-ai')).not.toBeChecked();
  await page.getByTestId('live-ai').check();
  await expect(page.getByTestId('api-key')).toHaveValue('');
});

for (const [label, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
  test(`capability map connects approved blocks and reusable apps on ${label}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/#/registry');
    await page.getByRole('link', { name: 'Capability Map', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Capability Map' })).toBeVisible();
    const map = page.getByRole('navigation', { name: 'Manufacturing capabilities' });
    await expect(map.getByRole('link')).toHaveCount(6);
    await map.getByRole('link', { name: /^Quality & inspection/ }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Quality & inspection' })).toBeFocused();
    await expect(page.getByRole('link', { name: 'Coat-thickness spot check' })).toHaveCount(0);

    await map.getByRole('link', { name: /^Tool readiness/ }).click();
    const detail = page.getByRole('region', { name: 'Tool readiness' });
    await expect(detail.getByText('station:read')).toBeVisible();
    await expect(detail.getByRole('button', { name: 'Open app Kit-Staging Readiness Gate', exact: true })).toBeVisible();
    await noHorizontalOverflow(page);
    await scan(page, `${label} capability map`);
    await screenshot(page, `capability-map-${label}`);

    await detail.getByRole('link', { name: 'Tool & calibration tracker', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tool & calibration tracker', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Change history', exact: true })).toBeVisible();
    await page.goBack();
    await expect(detail).toBeVisible();

    await detail.getByRole('button', { name: 'Fork app Kit-Staging Readiness Gate', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('App name').fill('Capability map fork');
    await dialog.getByRole('button', { name: 'Fork to that station' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Capability map fork' })).toBeVisible();
    await page.goBack();
    await expect(detail.getByText('Capability map fork', { exact: true })).toBeVisible();
    await expect(detail.getByText(/KS-06 · v0.1.0 .* Fork/)).toBeVisible();
  });
}
