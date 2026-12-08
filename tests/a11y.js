import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

export async function scan(page, name) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const problems = results.violations.map(({ id, impact, nodes }) => ({
    id,
    impact,
    nodes: nodes.map(({ target }) => target.join(' ')),
  }));
  console.log(`${name}: ${problems.length} axe rule violations`);
  expect.soft(problems, name).toEqual([]);
}
