/* eslint-disable no-unused-vars */
/* eslint-disable import/no-extraneous-dependencies */

const { devices } = require('@playwright/test');
const { getSkipTestFiles } = require('./nala/libs/skip-tests.js');

const USER_AGENT_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.6900.0 Safari/537.36 NALA-Acom';
const USER_AGENT_MOBILE_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.6900.0 Mobile Safari/537.36 NALA-Acom';
const USER_AGENT_MOBILE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 NALA-Acom';

const isCI = !!process.env.CI;
const isLocal = !isCI;

// MAS tests
const masFeatures = [
  'features/commerce/**/*.test.js',
  'features/promotions/**/*.test.js',
  'features/osttools/**/*.test.js',
];

// MEP tests
const mepFeatures = [
  'features/personalization/**/*.test.js',
];
// 2 keeps MEP's paced requests under the AEM.live limit; with NALA_EDGE_CACHE only cache
// misses are paced, so a fast CI layout can raise it (mep-next-button alone is ~3m on webkit).
const mepWorkers = Number(process.env.NALA_MEP_WORKERS) || 2;

// Milo tests (non MAS & MEP)
const miloIgnore = isCI
  ? [
    'features/mas/**',
    'features/commerce/**',
    'features/promotions/**',
    'features/osttools/**',
    'features/personalization/**',
    'features/dafloodgate/**',
  ]
  : []; // In local runs → allow @mas annotations to work

/**
 * @see https://playwright.dev/docs/test-configuration
 * @type {import('@playwright/test').PlaywrightTestConfig}
 */
const config = {
  testDir: './nala',
  outputDir: './test-results',
  globalSetup: './nala/utils/global.setup.js',
  /* Maximum time one test can run for. */
  timeout: 30 * 1000,
  expect: {
    /**
     * Maximum time expect() should wait for the condition to be met.
     * For example in `await expect(locator).toHaveText();`
     */
    timeout: 12000,
  },
  testMatch: '**/*.test.js',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 1 : 0,
  /* Opt out of parallel tests on CI. */
  workers: Number(process.env.NALA_WORKERS) || (process.env.CI ? 7 : 3),
  /* Reporter to use. */
  reporter: process.env.CI
    ? [['github'], ['list'], ['blob'], ['./nala/utils/base-reporter.js']]
    : [
      ['html', { outputFolder: 'test-html-results' }],
      ['list'],
      ['./nala/utils/base-reporter.js'],
    ],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Maximum time each action such as `click()` can take. Defaults to 0 (no limit). */
    actionTimeout: 60000,

    trace: 'on-first-retry',
    baseURL:
      process.env.PR_BRANCH_LIVE_URL
      || process.env.LOCAL_TEST_LIVE_URL
      || 'https://main--milo--adobecom.aem.live',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'milo-live-chromium',
      testIgnore: [
        ...miloIgnore,
        ...getSkipTestFiles('chromium'),
      ],
      workers: Number(process.env.NALA_MILO_WORKERS) || 4,
      use: {
        ...devices['Desktop Chrome'],
        userAgent: USER_AGENT_DESKTOP,
        channel: 'chrome',
      },
    },

    {
      name: 'milo-live-firefox',
      testIgnore: [
        ...miloIgnore,
        ...getSkipTestFiles('firefox'),
      ],
      workers: Number(process.env.NALA_MILO_WORKERS) || 5,
      // Firefox runs brand-concierge's long tests at 21-25s, too close to 30s under load.
      timeout: 45 * 1000,
      use: {
        ...devices['Desktop Firefox'],
        userAgent: USER_AGENT_DESKTOP,
      },
    },
    {
      name: 'milo-live-webkit',
      testIgnore: [
        ...miloIgnore,
        ...getSkipTestFiles('webkit'),
      ],
      workers: Number(process.env.NALA_MILO_WORKERS) || 5,
      // WebKit runs the long block tests (comparison-table: 16-22s) close to the 30s budget
      // and past it on a slower runner.
      timeout: 45 * 1000,
      use: {
        ...devices['Desktop Safari'],
        userAgent: USER_AGENT_DESKTOP,
      },
    },
    /* MAS test
     * Workers are limited to 2 to reduce request pressure on EDS / AEM.live.
     * To enable request-level throttling via eds-throttle.js instead:
     *   1. Swap the @playwright/test import in MAS test files to nala-test.js.
     *   2. Uncomment NALA_WORKER_COUNT below — eds-throttle.js uses it to derive
     *      per-worker RPS automatically (floor(180 / workers)).
     *   3. Optionally remove the per-project `workers` overrides (they are complementary).
     */
    // process.env.NALA_WORKER_COUNT = String(isCI ? 7 : 3);
    {
      name: 'mas-chromium',
      workers: 2,
      testMatch: isCI ? masFeatures : undefined, // only filter MAS tests in CI
      use: {
        ...devices['Desktop Chrome'],
        userAgent: USER_AGENT_DESKTOP,
        channel: 'chrome',
      },
    },
    {
      name: 'mas-firefox',
      workers: 2,
      testMatch: isCI ? masFeatures : undefined, // only filter MAS tests in CI
      use: { ...devices['Desktop Firefox'], userAgent: USER_AGENT_DESKTOP },
    },
    {
      name: 'mas-webkit',
      workers: 2,
      timeout: 45 * 1000, // WebKit budget, as milo-live-webkit
      testMatch: isCI ? masFeatures : undefined, // only filter MAS tests in CI
      use: { ...devices['Desktop Safari'], userAgent: USER_AGENT_DESKTOP },
    },

    /* MEP test
     * Workers are limited to 2 to reduce request pressure on EDS / AEM.live.
     * To enable request-level throttling via eds-throttle.js instead:
     *   1. Swap the @playwright/test import in MEP test files to nala-test.js.
     *   2. Uncomment NALA_WORKER_COUNT below — eds-throttle.js uses it to derive
     *      per-worker RPS automatically (floor(180 / workers)).
     *   3. Optionally remove the per-project `workers` overrides (they are complementary).
     */
    // process.env.NALA_WORKER_COUNT = String(isCI ? 7 : 3);

    {
      name: 'mep-chromium',
      workers: mepWorkers,
      testMatch: isCI ? mepFeatures : undefined, // only filter MEP tests in CI
      use: {
        ...devices['Desktop Chrome'],
        userAgent: USER_AGENT_DESKTOP,
        channel: 'chrome',
      },
    },
    {
      name: 'mep-firefox',
      workers: mepWorkers,
      testMatch: isCI ? mepFeatures : undefined, // only filter MEP tests in CI
      use: { ...devices['Desktop Firefox'], userAgent: USER_AGENT_DESKTOP },
    },
    {
      name: 'mep-webkit',
      workers: mepWorkers,
      timeout: 45 * 1000, // WebKit budget, as milo-live-webkit
      testMatch: isCI ? mepFeatures : undefined, // only filter MEP tests in CI
      use: { ...devices['Desktop Safari'], userAgent: USER_AGENT_DESKTOP },
    },

    /* Test Against Mobile View ports */
    {
      name: 'mobile-chrome-pixel5',
      use: {
        ...devices['Pixel 5'],
        userAgent: USER_AGENT_MOBILE_CHROME,
        channel: 'chrome',
      },
    },
    {
      name: 'mobile-safari-iPhone12',
      use: {
        ...devices['iPhone 12'],
        userAgent: USER_AGENT_MOBILE_SAFARI,
      },
    },
  ],
};

module.exports = config;
