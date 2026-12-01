import { expect } from '@esm-bundle/chai';
import { globeGlVariant, initGlobeVariant } from '../../libs/utils/globe-gl-variant.js';

describe('globeGlVariant', () => {
  it('returns the requested backend', () => {
    ['three', 'ogl', 'twgl', 'twgl-fn'].forEach((v) => {
      expect(globeGlVariant(`?a=1&globegl=${v}`)).to.equal(v);
    });
  });

  it('falls back to three when absent or unknown', () => {
    expect(globeGlVariant('')).to.equal('three');
    expect(globeGlVariant('?globegl=webgpu')).to.equal('three');
  });

  it('runs the variant entry beside the dispatcher', async () => {
    const el = document.createElement('div');
    const blockUrl = new URL('./mocks/globe-variant/block.js?v=1', import.meta.url).href;
    expect(await initGlobeVariant(el, blockUrl)).to.equal(el);
    expect(el.dataset.globeGl).to.equal('three');
    expect(el.dataset.initialised).to.equal('three');
  });
});

// The twgl variant is the three layer with the THREE import swapped for its TWGL engine; fixes to
// libs/utils/globe/ or the three block entries must be copied over until one backend is chosen.
// Compared without import declarations (they differ by design and the test server rewrites them).
describe('twgl variant copies stay in sync with the three layer', () => {
  const body = async (path) => (await (await fetch(new URL(`../../libs/${path}`, import.meta.url).href)).text())
    .replace(/^import [\s\S]*?from '[^']*';\n/gm, '');

  ['authoring', 'core', 'gl', 'interaction', 'modal', 'quote-particles', 'runtime'].forEach((name) => {
    it(`utils/globe-twgl/${name}.js`, async () => {
      const [three, twgl] = await Promise.all([body(`utils/globe/${name}.js`), body(`utils/globe-twgl/${name}.js`)]);
      expect(twgl).to.equal(three);
    });
  });

  ['firefly-globe', 'globe-gallery'].forEach((block) => {
    it(`c2/blocks/${block}/${block}-twgl.js`, async () => {
      const dir = `c2/blocks/${block}/${block}`;
      const [three, twgl] = await Promise.all([body(`${dir}-three.js`), body(`${dir}-twgl.js`)]);
      expect(twgl).to.equal(three);
    });
  });
});
