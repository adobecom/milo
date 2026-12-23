export default {
  devices: [
    'mobile',
    'desktop',
  ],
  martechOff: true,
  pairs: 10,
  jobsPerPage: 3,
  minPairs: 7,
  alpha: 0.05,
  benchmarkIndexRatio: 0.8,
  minBenchmarkIndex: 0,
  maxWaitForLoadMs: 35000,
  engineTimeoutMinutes: 25,
  discoveryConcurrency: 3,
  maxDemoUrls: 2,
  maxPages: 3,
  maxSourceFiles: 300,
  production: {
    repository: 'adobecom/milo',
    branch: 'main',
  },
  metrics: {
    lcp: {
      label: 'LCP',
      audit: 'largest-contentful-paint',
      unit: 'ms',
      gate: true,
      relative: 0.1,
      absolute: 0,
    },
    cls: {
      label: 'CLS',
      audit: 'cumulative-layout-shift',
      unit: '',
      gate: true,
      relative: 0,
      absolute: 0.005,
    },
    tbt: {
      label: 'TBT',
      audit: 'total-blocking-time',
      unit: 'ms',
      gate: false,
      relative: 0.2,
      absolute: 50,
    },
    fcp: {
      label: 'FCP',
      audit: 'first-contentful-paint',
      unit: 'ms',
      gate: false,
      relative: 0.1,
      absolute: 0,
    },
  },
  greenBands: {
    lcp: {
      value: 2500,
      gate: false,
    },
    cls: {
      value: 0.1,
      gate: true,
    },
    tbt: {
      value: 200,
      gate: false,
    },
  },
  pages: [
    {
      id: 'homepage',
      label: 'Homepage',
      url: 'https://www.adobe.com/',
    },
    {
      id: 'acrobat',
      label: 'Acrobat',
      url: 'https://www.adobe.com/acrobat.html',
    },
    {
      id: 'photoshop',
      label: 'Photoshop',
      url: 'https://www.adobe.com/products/photoshop.html',
    },
    {
      id: 'firefly',
      label: 'Firefly',
      url: 'https://www.adobe.com/products/firefly.html',
    },
    {
      id: 'acrobat-plans',
      label: 'Acrobat plans',
      url: 'https://www.adobe.com/acrobat/plans.html',
    },
    {
      id: 'cc-plans',
      label: 'Creative Cloud plans',
      url: 'https://www.adobe.com/creativecloud/plans.html',
    },
    {
      id: 'firefly-plans',
      label: 'Firefly plans',
      url: 'https://www.adobe.com/products/firefly/plans.html',
    },
    {
      id: 'special-offers',
      label: 'Special offers',
      url: 'https://www.adobe.com/products/special-offers.html',
    },
    {
      id: 'cc-pro',
      label: 'Creative Cloud Pro',
      url: 'https://www.adobe.com/creativecloud/pro.html',
    },
    {
      id: 'acrobat-studio',
      label: 'Acrobat Studio',
      url: 'https://www.adobe.com/acrobat/acrobat-studio.html',
    },
    {
      id: 'pdf-essentials',
      label: 'PDF and document essentials',
      url: 'https://www.adobe.com/acrobat/pdf-and-document-essentials.html',
    },
    {
      id: 'creativity-design',
      label: 'Creativity and design',
      url: 'https://www.adobe.com/creativecloud/creativity-and-design.html',
    },
    {
      id: 'firefly-landpa',
      label: 'Firefly landpa',
      url: 'https://www.adobe.com/products/firefly/landpa.html',
    },
    {
      id: 'premiere',
      label: 'Premiere',
      url: 'https://www.adobe.com/products/premiere.html',
    },
    {
      id: 'business',
      label: 'Adobe for Business',
      url: 'https://business.adobe.com/',
    },
  ],
};

/*
{
  devices: 'Lighthouse device presets to measure. Each page is checked separately per device.',
  martechOff: 'Disables Martech by default, but not for Martech or personalization changes.',
  pairs: 'Before/after load pairs per page and device (perf-tools allows at most 10).',
  jobsPerPage: 'Parallel jobs the pairs of one page and device are split between.',
  minPairs: 'Usable pairs a page needs for a verdict; with fewer it is inconclusive.',
  alpha: 'Significance level: a slowdown must have p below this to fail.',
  benchmarkIndexRatio: 'Drops a load whose CPU benchmark is below this share of its job median.',
  minBenchmarkIndex: 'Absolute CPU benchmark floor; 0 disables it.',
  maxWaitForLoadMs: 'Longest Lighthouse waits for one page load.',
  engineTimeoutMinutes: 'Time limit of one measuring job browser work.',
  discoveryConcurrency: 'Pages loaded at once while finding which pages load the changed files.',
  maxDemoUrls: 'Most Demo: URLs read from a pull request description.',
  maxPages: 'Most URLs measured per PR, including demos; affected devices are kept together.',
  maxSourceFiles: 'Most Milo files that can be swapped into production pages.',
  production: {
    repository: 'Repository www.adobe.com serves Milo from.',
    branch: 'Branch www.adobe.com serves Milo from (its differences are swapped in on both sides).',
  },
  metrics: {
    <metric>: {
      label: 'Name shown in reports.',
      audit: 'Lighthouse audit the value is read from.',
      unit: 'Unit shown in reports.',
      gate: 'true: a significant change above the limit fails the page; false: reported only.',
      relative: 'Limit as a share of the before value (0.1 = 10% slower).',
      absolute: 'Limit in the metric units. The larger of relative and absolute is used.',
    },
  },
  greenBands: {
    <metric>: {
      value: 'Limit for new blocks (no before version): the after median must stay at or below it.',
      gate: 'true: exceeding it fails the page; false: reported only.',
    },
  },
  pages: [
    {
      id: 'Unique page id.',
      label: 'Name shown in reports.',
      url: 'MVP page measured when it loads a file the pull request changes.',
    },
  ],
}
*/
