import { expect } from '@esm-bundle/chai';
import { setConfig } from '../../../../libs/utils/utils.js';

const { toSegments, checkNaming, checkTemporaryFolders, checkFragmentPlacement, runChecks } = await import('../../../../libs/blocks/preflight/checks/taxonomy.js');

const frags = (...paths) => paths.map((path) => ({ path, pathname: path }));
const namingIssue = (segment) => checkNaming([segment]).details.items[0];
const locales = (...keys) => Object.fromEntries(['', ...keys].map((key) => [key, { ietf: 'en-US', tk: 'hah7vzn.css' }]));

describe('preflight taxonomy checks', () => {
  describe('toSegments', () => {
    it('drops a leading locale key, special prefixes, the extension and a trailing index', () => {
      expect(toSegments('/de/products/photoshop.html', ['de'])).to.deep.equal(['products', 'photoshop']);
      expect(toSegments('/ae_ar/fragments/a.plain.html', ['ae_ar'])).to.deep.equal(['fragments', 'a']);
      expect(toSegments('/langstore/en_US/products/photoshop')).to.deep.equal(['products', 'photoshop']);
      expect(toSegments('/target-preview/de_DE/fragments/promo')).to.deep.equal(['fragments', 'promo']);
      expect(toSegments('/products/index')).to.deep.equal(['products']);
      expect(toSegments('/devices/x', ['de'])).to.deep.equal(['devices', 'x']);
    });

    it('decodes encoded characters, survives malformed encoding and handles the root', () => {
      expect(toSegments('/My%20Page')).to.deep.equal(['My Page']);
      expect(toSegments('/bad%E0%A4%A')).to.deep.equal(['bad%E0%A4%A']);
      expect(toSegments('/')).to.deep.equal([]);
      expect(toSegments()).to.deep.equal([]);
    });
  });

  describe('naming', () => {
    it('accepts lowercase words, digits and single hyphens', () => {
      const res = checkNaming(['products', 'apsb26-15', '2027-01-01', 'acrobat-pro']);
      expect(res).to.include({ id: 'taxonomy-naming', status: 'pass', severity: 'warning' });
    });

    it('reports each broken rule with a suggested name', () => {
      expect(namingIssue('After_Effects')).to.deep.equal({ segment: 'After_Effects', reasons: ['uppercase letters', 'underscores'], suggestion: 'after-effects' });
      expect(namingIssue('my page').reasons).to.deep.equal(['spaces']);
      expect(namingIssue('Caf\u00e9!')).to.include({ suggestion: 'cafe' });
      expect(namingIssue('caf\u00e9!').reasons).to.deep.equal(['special characters']);
      ['double--hyphen', '-leading', 'trailing-'].forEach((segment) => {
        expect(namingIssue(segment).reasons, segment).to.deep.equal(['extra hyphens']);
      });
      expect(namingIssue('!!!').suggestion).to.equal('');
    });

    it('counts failing segments in the description', () => {
      expect(checkNaming(['ok', 'A_b']).description).to.equal('1 path segment not following the naming rules.');
      expect(checkNaming(['A_b', 'C d']).description).to.equal('2 path segments not following the naming rules.');
    });
  });

  describe('test and temporary folders', () => {
    it('flags test and temp pages found on live sites', () => {
      ['test-page', 'tmp', 'temp', 'test', 'test2-roadshow', 'test-1-roadshow', 'tmp-page',
        'temp-draft', 'form-test-3-prod', 'fred-test', 'foo-test3', 'promo-test3-prod',
        'banner-tmp2', 'thank-you-test-page', 'Test-Page'].forEach((segment) => {
        const res = checkTemporaryFolders(['products', segment]);
        expect(res, segment).to.include({ id: 'taxonomy-temporary-folder', status: 'fail', severity: 'warning' });
        expect(res.details.items, segment).to.deep.equal([segment]);
      });
    });

    it('does not flag real content that mentions testing', () => {
      ['contest', 'contest2', 'latest', 'attestation', 'template', 'template2', 'temperature',
        'test-optimize-forms', 'testing-ai-models-for-hallucinations-and-bias',
        'security-testing-report-for-adobe-acrobat', 'ab-test-segmentation',
        'what-to-test-with-your-digital-ads-checklist', 'project-test-kitchen',
        'the-power-of-ab-testing', 'multivariate-testing', 'usability-tests'].forEach((segment) => {
        expect(checkTemporaryFolders([segment]).status, segment).to.equal('pass');
      });
    });

    it('flags fragments placed in test, temporary or drafts folders', () => {
      const res = checkTemporaryFolders(['products', 'photoshop'], [
        ...frags(
          '/fragments/tmp/banner',
          '/fragments/promo-test3',
          '/ae_ar/fragments/temp/hero',
          '/drafts/fragments/banner',
          '/ae_ar/drafts/fragments/promo',
          '/fragments/products/cta',
        ),
        { path: 'https://other.site/fragments/tmp/promo', pathname: '/fragments/tmp/promo' },
      ], ['ae_ar']);
      expect(res).to.include({ id: 'taxonomy-temporary-folder', status: 'fail', severity: 'warning' });
      expect(res.details.items).to.deep.equal([
        { path: '/fragments/tmp/banner', reasons: ['tmp'] },
        { path: '/fragments/promo-test3', reasons: ['promo-test3'] },
        { path: '/ae_ar/fragments/temp/hero', reasons: ['temp'] },
        { path: '/drafts/fragments/banner', reasons: ['drafts'] },
        { path: '/ae_ar/drafts/fragments/promo', reasons: ['drafts'] },
        { path: 'https://other.site/fragments/tmp/promo', reasons: ['tmp'] },
      ]);
    });
  });

  describe('fragment placement', () => {
    it('passes with no fragments or fragments in any fragments folder', () => {
      expect(checkFragmentPlacement([])).to.include({ id: 'taxonomy-fragment-placement', status: 'pass', severity: 'warning', description: 'No fragments on this page.' });
      const res = checkFragmentPlacement(frags(
        '/fragments/products/acrobat/cta-banner',
        '/cc-shared/fragments/promos/black-friday',
        '/foo/fragments/',
        '/fragments/index',
        '/fragments/index.html',
        '/cc-shared/fragments/index.plain.html',
      ));
      expect(res).to.include({ status: 'pass', description: 'Fragments are stored in a fragments folder.' });
    });

    it('flags misplaced and badly named fragments with segment suggestions', () => {
      const res = checkFragmentPlacement([
        ...frags('/misc/cta-banner', '/fragments/CTA_Banner', '/misc/CTA_Banner', '/fragments', '/misc/index'),
        { path: 'https://other.site/misc/a', pathname: '/misc/a' },
      ]);
      expect(res.status).to.equal('fail');
      expect(res.details.items).to.deep.equal([
        { path: '/misc/cta-banner', reasons: ['not in a fragments folder'] },
        {
          path: '/fragments/CTA_Banner',
          reasons: [],
          naming: [{ segment: 'CTA_Banner', reasons: ['uppercase letters', 'underscores'], suggestion: 'cta-banner' }],
        },
        {
          path: '/misc/CTA_Banner',
          reasons: ['not in a fragments folder'],
          naming: [{ segment: 'CTA_Banner', reasons: ['uppercase letters', 'underscores'], suggestion: 'cta-banner' }],
        },
        { path: '/fragments', reasons: ['not in a fragments folder'] },
        { path: '/misc/index', reasons: ['not in a fragments folder'] },
        { path: 'https://other.site/misc/a', reasons: ['not in a fragments folder'] },
      ]);
      expect(res.description).to.equal('6 fragments outside a fragments folder or not following the naming rules.');
    });
  });

  describe('runChecks', () => {
    let area;

    beforeEach(() => {
      setConfig({ locales: locales('de', 'ae_ar', 'be_fr') });
      area = document.createElement('div');
      area.innerHTML = '<main></main>';
    });

    it('returns the three checks in order, all as warnings', () => {
      const res = runChecks({ area, pathname: '/products/test-page' });
      expect(res.map(({ id, status, severity }) => [id, status, severity])).to.deep.equal([
        ['taxonomy-naming', 'pass', 'warning'],
        ['taxonomy-temporary-folder', 'fail', 'warning'],
        ['taxonomy-fragment-placement', 'pass', 'warning'],
      ]);
    });

    it('skips draft pages, including nested drafts folders', () => {
      ['/drafts/sino/My_Page', '/express/drafts/axel/test-page'].forEach((pathname) => {
        expect(runChecks({ area, pathname }).every(({ status }) => status === 'empty'), pathname).to.be.true;
      });
    });

    it('ignores locale keys on the page and on fragments, and keeps other origins', () => {
      area.querySelector('main').innerHTML = `
        <div data-path="/ae_ar/fragments/promo"></div>
        <div data-path="/be_fr/fragments/products/card"></div>
        <div data-path="/ae_ar/misc/banner"></div>
        <div data-path="https://main--federal--adobecom.aem.page/federal/promo"></div>
        <a class="fragment" href="/fragments/Not_Loaded">link</a>`;
      const [naming, , fragments] = runChecks({ area, pathname: '/ae_ar/products/photoshop' });
      expect(naming.status).to.equal('pass');
      expect(fragments.details.items).to.deep.equal([
        { path: '/ae_ar/misc/banner', reasons: ['not in a fragments folder'] },
        { path: 'https://main--federal--adobecom.aem.page/federal/promo', reasons: ['not in a fragments folder'] },
        {
          path: '/fragments/Not_Loaded',
          reasons: [],
          naming: [{ segment: 'Not_Loaded', reasons: ['uppercase letters', 'underscores'], suggestion: 'not-loaded' }],
        },
      ]);
    });

    it('drops language keys configured under config.languages and langstore prefixes', () => {
      setConfig({ languages: { fr_CA: { ietf: 'fr-CA' } } });
      const [langNaming] = runChecks({ area, pathname: '/fr_CA/products/photoshop' });
      expect(langNaming.status).to.equal('pass');
      const [storeNaming] = runChecks({ area, pathname: '/langstore/en_US/products/photoshop' });
      expect(storeNaming.status).to.equal('pass');
    });

    it('flags fragments in temporary and drafts folders via runChecks', () => {
      area.querySelector('main').innerHTML = `
        <div data-path="/fragments/tmp/banner"></div>
        <div data-path="/fragments/promo-test3"></div>
        <div data-path="/drafts/fragments/promo"></div>`;
      const [naming, temporary, fragments] = runChecks({ area, pathname: '/products/photoshop' });
      expect(naming.status).to.equal('pass');
      expect(fragments.status).to.equal('pass');
      expect(temporary.status).to.equal('fail');
      expect(temporary.details.items).to.deep.equal([
        { path: '/fragments/tmp/banner', reasons: ['tmp'] },
        { path: '/fragments/promo-test3', reasons: ['promo-test3'] },
        { path: '/drafts/fragments/promo', reasons: ['drafts'] },
      ]);
    });
  });
});
