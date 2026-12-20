import { expect } from '@esm-bundle/chai';
import { setViewport } from '@web/test-runner-commands';
import { loadStyle } from '../../../../libs/utils/utils.js';

const styles = ['/libs/c2/styles/styles.css', '/libs/c2/blocks/marketo/marketo.css'];

describe('C2 Marketo presentation', () => {
  let block;
  let form;
  let originalViewport;

  before(async () => {
    await Promise.all(styles.map((href) => new Promise((resolve) => {
      loadStyle(href, resolve);
    })));
  });

  after(() => {
    styles.forEach((href) => document.querySelector(`link[href="${href}"]`)?.remove());
  });

  beforeEach(() => {
    block = document.createElement('div');
    block.className = 'marketo';
    block.innerHTML = `<form class="mktoForm">
      <div class="mktoFieldWrap"><input class="mktoField" data-reference></div>
      ${['input', 'select', 'textarea'].map((tag) => `<div class="mktoFieldWrap" data-error-field>
        <${tag} class="mktoField mktoInvalid" aria-invalid="true">${tag === 'input' ? '' : `</${tag}>`}
        <div class="mktoError" style="display: block"><div class="mktoErrorMsg">Required field</div></div>
      </div>`).join('')}
    </form>`;
    document.body.append(block);
    form = block.querySelector('form');
  });

  afterEach(async () => {
    block.remove();
    if (originalViewport) {
      await setViewport(originalViewport);
      originalViewport = null;
    }
  });

  it('reserves SDK-provided responsive row counts, updates them, and releases the height when ready', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    form.replaceChildren();
    form.className = '';
    form.dataset.mktoState = 'loading';
    form.setAttribute('aria-busy', 'true');
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 800 });
      form.style.setProperty('--mkto-rows-1col', '6');
      form.style.setProperty('--mkto-rows-2col', '3');
      expect(form.getBoundingClientRect().height).to.equal(width < 768 ? 560 : 340);
      form.style.setProperty('--mkto-rows-1col', '7');
      form.style.setProperty('--mkto-rows-2col', '4');
      expect(form.getBoundingClientRect().height).to.equal(width < 768 ? 644 : 432);
      form.style.setProperty('--mkto-rows-1col', '2');
      form.style.setProperty('--mkto-rows-2col', '1');
      expect(form.getBoundingClientRect().height).to.equal(width < 768 ? 224 : 156);
    }
    form.dataset.mktoState = 'ready';
    form.setAttribute('aria-busy', 'false');
    expect(form.getBoundingClientRect().height).to.equal(0);
  });

  it('contains intermediate legacy markup in the minimum space until ready, then allows its natural height', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    form.replaceChildren();
    form.setAttribute('aria-busy', 'true');
    const legacy = document.createElement('style');
    legacy.textContent = `form.mktoForm.mktoVisible { opacity: 1; visibility: visible; }
      .mktoVisible fieldset { visibility: visible; }`;
    block.append(legacy);
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      form.replaceChildren();
      expect(form.getBoundingClientRect().height).to.equal(width < 768 ? 140 : 156);
      form.classList.add('mktoVisible');
      form.innerHTML = '<fieldset style="height: 4000px"><input></fieldset>';
      form.style.height = '4000px';
      expect(form.getBoundingClientRect().height).to.equal(width < 768 ? 140 : 156);
      expect(getComputedStyle(form).opacity).to.equal('0');
    }
    form.removeAttribute('style');
    form.setAttribute('aria-busy', 'false');
    expect(form.getBoundingClientRect().height).to.be.at.least(4000);
    expect(getComputedStyle(form).opacity).to.equal('1');
  });

  it('packs single-field groups together without splitting name or full-width groups', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const field = (name, tag = 'input') => `<div class="mktoFormRow">
      <div class="mktoFormCol"><div class="mktoFieldWrap">
        <label class="mktoLabel">${name}</label><${tag} name="${name}">${tag === 'input' ? '' : `</${tag}>`}
      </div></div></div>`;
    const group = (name, content, hidden = false) => `<div class="mktoFormRow mktoFormRowTop ${name} ${hidden ? 'mktoHidden' : ''}">
      <fieldset class="mktoFormCol mktoVisible">
        <legend hidden>${name}</legend>${content}
      </fieldset></div>`;
    form.innerHTML = `${group('name', field('FirstName') + field('LastName'))}
      ${field('Email')}${group('state', field('State'), true)}${group('phone', field('Phone'))}
      ${group('company', field('Company'))}${group('website', field('Website'))}
      ${group('comments', field('Comments', 'textarea'))}
      ${group('demo', `<div class="mktoFormRow"><div class="mktoFormCol">
        <div class="mktoFieldWrap"><div class="mktoCheckboxList">
          <input type="checkbox" name="Demo" id="demo">
          <label for="demo">Contact me to schedule a product demonstration</label>
        </div></div></div></div>`)}
      <style>.mktoHidden { display: none !important; }</style>`;
    const rect = (name) => form.querySelector(`[name="${name}"]`).getBoundingClientRect();
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      expect(form.querySelector('[name="State"]').checkVisibility()).to.be.false;
      const visible = [...form.querySelectorAll('input:not([type="checkbox"]), textarea')]
        .filter((el) => el.checkVisibility());
      const formWidth = form.getBoundingClientRect().width;
      expect(form.querySelector('.mktoCheckboxList').getBoundingClientRect().width)
        .to.be.closeTo(formWidth, 1);
      if (width < 768) {
        visible.forEach((el, index) => {
          const current = el.getBoundingClientRect();
          expect(current.width).to.be.closeTo(formWidth, 1);
          if (index) {
            const previous = visible[index - 1].getBoundingClientRect();
            expect(current.top).to.be.greaterThan(previous.top);
          }
        });
      } else {
        [['FirstName', 'LastName'], ['Email', 'Phone'], ['Company', 'Website']]
          .forEach(([left, right]) => {
            expect(rect(left).top).to.equal(rect(right).top);
            expect(rect(right).left).to.be.greaterThan(rect(left).right);
            expect(rect(left).width).to.be.closeTo(rect(right).width, 1);
          });
        expect(rect('Email').top).to.be.greaterThan(rect('FirstName').top);
        expect(rect('Comments').width).to.be.closeTo(form.getBoundingClientRect().width, 1);
      }
    }
  });

  it('lays out legacy fieldsets without exposing helper rows or overriding hidden fields', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    const field = (name) => `<div class="mktoFormRow"><div class="mktoFormCol mktoVisible">
      <div class="mktoFieldWrap"><label class="mktoLabel">${name}</label><input name="${name}">
      </div></div></div>`;
    const group = (name, content) => `<div class="mktoFormRow mktoFormRowTop ${name}">
      <fieldset class="mktoFormCol mktoVisible"><legend>${name}</legend>${content}</fieldset></div>`;
    form.classList.add('mktoForm--fade-in', 'mktoVisible');
    form.innerHTML = `${group('msg-error', '<div class="mktoFieldWrap">This field is required.</div>')}
      ${group('name', field('FirstName') + field('LastName'))}
      ${field('Email')}${group('phone', field('Phone'))}
      ${group('state', '<div class="mktoFormRow"><div class="mktoPlaceholder"></div></div>')}
      ${group('conditional', field('HiddenState'))}
      ${group('company mktoHidden', field('Company'))}
      ${group('mktoHtmlText privacy-template', '<div class="mktoPlaceholder"></div>')}
      ${group('mktoHtmlText adobe-privacy', '<div class="mktoFieldWrap"><div class="mktoHtmlText">Privacy notice</div></div>')}
      <style>
        form.mktoForm { display: none; }
        form.mktoForm.mktoForm--fade-in { display: block; }
        .mktoForm--fade-in fieldset.mktoFormCol { display: none; }
        .mktoForm--fade-in fieldset.mktoFormCol.mktoVisible { display: block; }
        .mktoHidden, .mktoFormRow legend { display: none !important; }
      </style>`;
    form.querySelector('.conditional fieldset').classList.remove('mktoVisible');
    form.querySelector('.msg-error').style.display = 'contents';
    const rect = (name) => form.querySelector(`[name="${name}"]`).getBoundingClientRect();
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      expect(getComputedStyle(form).display).to.equal('grid');
      for (const selector of ['.msg-error', '.state', '.conditional', '.company', '.privacy-template']) {
        expect(form.querySelector(selector).getBoundingClientRect().height).to.equal(0);
      }
      expect(form.querySelector('.msg-error .mktoFieldWrap').checkVisibility()).to.be.false;
      const formWidth = form.getBoundingClientRect().width;
      expect(form.querySelector('.adobe-privacy').getBoundingClientRect().width)
        .to.be.closeTo(formWidth, 1);
      if (width < 768) {
        ['FirstName', 'LastName', 'Email', 'Phone'].forEach((name) => {
          expect(rect(name).width).to.be.closeTo(formWidth, 1);
        });
        expect(rect('LastName').top).to.be.greaterThan(rect('FirstName').top);
        expect(rect('Phone').top).to.be.greaterThan(rect('Email').top);
      } else {
        [['FirstName', 'LastName'], ['Email', 'Phone']].forEach(([left, right]) => {
          expect(rect(left).top).to.equal(rect(right).top);
          expect(rect(right).left).to.be.greaterThan(rect(left).right);
        });
      }
    }
    form.querySelector('.conditional fieldset').classList.add('mktoVisible');
    expect(form.querySelector('[name="HiddenState"]').checkVisibility()).to.be.true;
  });

  it('keeps C2 button presentation when Forms2 injects its theme after Milo styles', () => {
    form.innerHTML = `<div class="mktoButtonRow"><span class="mktoButtonWrap mktoSimple">
      <button type="submit" class="mktoButton">Submit</button>
    </span></div><style>
      .mktoForm .mktoButtonWrap.mktoSimple .mktoButton {
        background: linear-gradient(green, lime);
        border: 1px solid green;
        color: green;
        padding: 4px;
        font-family: monospace;
      }
      .mktoForm .mktoButtonWrap.mktoSimple .mktoButton:focus {
        background: linear-gradient(lime, green);
        border: 1px solid green;
      }
    </style>`;
    const button = form.querySelector('button');
    [false, true].forEach((focused) => {
      if (focused) button.focus();
      const style = getComputedStyle(button);
      expect(style.backgroundImage).to.equal('none');
      expect(style.borderTopColor).to.equal('rgba(0, 0, 0, 0)');
      expect(style.fontFamily).to.equal(getComputedStyle(form).fontFamily);
    });
  });

  it('separates fields, consent, and actions without exposing empty checkbox labels', async () => {
    originalViewport = { width: window.innerWidth, height: window.innerHeight };
    form.innerHTML = `<div class="mktoFormRow mktoFormRowTop comments">
      <div class="mktoFieldWrap"><label class="mktoLabel">Comments</label><textarea></textarea></div>
      </div>
      <div class="mktoFormRow mktoFormRowTop mktoHtmlText adobe-privacy">Privacy notice</div>
      <div class="mktoFormRow mktoFormRowTop adobe-privacy consent">
        <fieldset class="mktoFormCol mktoVisible"><div class="mktoFormRow"><div class="mktoFormCol">
          <div class="mktoFieldWrap"><label class="mktoLabel"></label>
            <div class="mktoCheckboxList"><input type="checkbox" id="consent">
              <label for="consent">Contact me</label></div>
          </div>
        </div></div></fieldset>
      </div>
      <div class="mktoButtonRow"><button>Submit</button></div>
      <style>.mktoForm .mktoFormCol { min-height: 32px; }</style>`;
    const rect = (selector) => form.querySelector(selector).getBoundingClientRect();
    for (const width of [375, 768, 1440]) {
      await setViewport({ width, height: 1000 });
      expect(rect('textarea').height).to.equal(89);
      expect(rect('.mktoHtmlText').top - rect('.comments').bottom).to.equal(32);
      expect(rect('.consent').top - rect('.mktoHtmlText').bottom).to.equal(32);
      expect(rect('.mktoButtonRow').top - rect('.consent').bottom)
        .to.equal(width < 768 ? 32 : 40);
      expect(form.querySelector('.consent .mktoLabel').checkVisibility()).to.be.false;
      expect(rect('.consent').width).to.equal(form.getBoundingClientRect().width);
      expect(rect('.consent').height).to.equal(20);
    }
  });

  it('hides field errors before validation, even with SDK invalid flags and inline messages', () => {
    const defaultBorder = getComputedStyle(form.querySelector('[data-reference]')).borderColor;
    [null, 'unvalidated'].forEach((state) => {
      if (state) form.dataset.mktoValidation = state;
      else form.removeAttribute('data-mkto-validation');
      form.querySelectorAll('[data-error-field]').forEach((wrapper) => {
        expect(getComputedStyle(wrapper.firstElementChild).borderColor).to.equal(defaultBorder);
        expect(getComputedStyle(wrapper, '::before').content).to.equal('none');
        expect(getComputedStyle(wrapper.querySelector('.mktoError')).display).to.equal('none');
      });
    });
  });

  it('shows errors after validation and preserves SDK message dismissal', () => {
    form.querySelectorAll('[data-error-field]').forEach((wrapper) => wrapper.classList.add('mktoFormRow'));
    form.insertAdjacentHTML('beforeend', '<style>.mktoFormRow .mktoError { display: none !important; }</style>');
    const defaultBorder = getComputedStyle(form.querySelector('[data-reference]')).borderColor;
    ['invalid', 'valid'].forEach((state) => {
      form.dataset.mktoValidation = state;
      form.querySelectorAll('[data-error-field]').forEach((wrapper) => {
        const error = wrapper.querySelector('.mktoError');
        error.style.display = 'block';
        expect(getComputedStyle(wrapper.firstElementChild).borderColor).not.to.equal(defaultBorder);
        expect(getComputedStyle(wrapper, '::before').content).to.equal('""');
        expect(getComputedStyle(error).display).to.equal('block');
        error.classList.add('mktoVisible');
        error.style.removeProperty('display');
        expect(getComputedStyle(error).display).to.equal('block');
        error.style.display = 'none';
        expect(getComputedStyle(error).display).to.equal('none');
      });
    });
  });
});
