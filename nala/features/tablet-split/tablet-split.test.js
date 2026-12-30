import { expect, test } from '@playwright/test';
import { features } from './tablet-split.spec.js';
import TabletSplit from './tablet-split.page.js';

const miloLibs = process.env.MILO_LIBS || '';

let tabletSplit;

test.describe('Milo tablet portrait / landscape split test suite', () => {
  test.beforeEach(async ({ page }) => {
    tabletSplit = new TabletSplit(page);
  });

  // Test 0 : viewport content
  test(`[Test Id - ${features[0].tcid}] ${features[0].name},${features[0].tags}`, async ({ page, baseURL }) => {
    console.info(`[Test Page]: ${baseURL}${features[0].path}${miloLibs}`);
    const { data } = features[0];

    await test.step('step-1: Go to the tablet split test page', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseURL}${features[0].path}${miloLibs}`);
      await page.waitForLoadState('domcontentloaded');
      await expect(page).toHaveURL(`${baseURL}${features[0].path}${miloLibs}`);
    });

    await test.step('step-2: Verify the content group shown at each viewport', async () => {
      for (const [width, label] of data.steps) {
        await page.setViewportSize({ width, height: 900 });
        await expect(tabletSplit.viewportContentHeading).toHaveText(`Showing: ${label}`);
      }
    });
  });

  // Test 1 : section metadata tablet-split
  test(`[Test Id - ${features[1].tcid}] ${features[1].name},${features[1].tags}`, async ({ page, baseURL }) => {
    console.info(`[Test Page]: ${baseURL}${features[1].path}${miloLibs}`);
    const { data } = features[1];

    await test.step('step-1: Go to the tablet split test page', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${baseURL}${features[1].path}${miloLibs}`);
      await page.waitForLoadState('domcontentloaded');
      await expect(page).toHaveURL(`${baseURL}${features[1].path}${miloLibs}`);
    });

    await test.step('step-2: Verify only the active style set is applied at each viewport', async () => {
      for (const [width, active] of data.steps) {
        await page.setViewportSize({ width, height: 900 });
        await expect(tabletSplit.splitSection).toHaveClass(new RegExp(`\\b${active}\\b`));
        for (const cls of data.classes.filter((c) => c !== active)) {
          await expect(tabletSplit.splitSection).not.toHaveClass(new RegExp(`\\b${cls}\\b`));
        }
      }
    });
  });
});
