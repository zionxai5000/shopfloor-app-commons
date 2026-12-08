import { expect, test } from '@playwright/test';
import { scan } from './a11y.js';

const VIEWS = [
  ['paved road', '/#/road'],
  ['catalog', '/#/catalog'],
  ['builder', '/#/builder'],
  ['registry', '/#/registry'],
  ['governance', '/#/governance'],
  ['standards', '/#/standards'],
  ['about', '/#/about'],
  ['kit-gate', '/#/app/app-kit-gate'],
  ['gemba', '/#/app/app-gemba'],
];

test('axe on advanced screens and established deep links', async ({ page }) => {
  for (const [name, path] of VIEWS) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await scan(page, name);
  }
});
