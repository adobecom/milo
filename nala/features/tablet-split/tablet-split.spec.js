module.exports = {
  name: 'Tablet portrait / landscape split',
  features: [
    {
      tcid: '0',
      name: 'Viewport content (tablet-portrait-viewport, tablet-landscape-viewport)',
      path: '/drafts/nala/features/tablet-split/tablet-split',
      data: {
        steps: [
          [1440, 'DESKTOP'], [1100, 'TABLET LANDSCAPE'], [900, 'TABLET PORTRAIT'],
          [375, 'MOBILE'], [1100, 'TABLET LANDSCAPE'], [1440, 'DESKTOP'],
        ],
      },
      tags: '@tablet-split @viewport-content @regression @milo',
    },
    {
      tcid: '1',
      name: 'Section metadata (tablet-split)',
      path: '/drafts/nala/features/tablet-split/tablet-split',
      data: {
        steps: [
          [1440, 'vp-desktop'], [1100, 'vp-landscape'], [900, 'vp-portrait'],
          [375, 'vp-mobile'], [1100, 'vp-landscape'], [1440, 'vp-desktop'],
        ],
        classes: ['vp-mobile', 'vp-portrait', 'vp-landscape', 'vp-desktop'],
      },
      tags: '@tablet-split @section-metadata @regression @milo',
    },
  ],
};
