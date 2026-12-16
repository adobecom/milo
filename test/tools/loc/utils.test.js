import { expect } from '@esm-bundle/chai';

document.body.innerHTML = '<div id="loading"></div><div id="status"></div><div id="project-url"></div>';
const { setContent, setStatus, createAnchor, getLinkOrDisplayText } = await import('../../../tools/loc/utils.js');
describe('tools/loc utils', () => {
  it('setStatus keeps <br/> but renders other markup as text', () => {
    setStatus('Rollout failed for <br/> <img src=x onerror=window.pwned=1><br>b');
    const s = document.getElementById('status');
    expect(s.querySelectorAll('br').length).to.equal(2);
    expect(s.querySelector('img')).to.equal(null);
    expect(s.textContent).to.contain('<img src=x onerror=window.pwned=1>');
  });
  it('createAnchor cannot break out of href', () => {
    const sp = 'https://adobe.sharepoint.com/x.xlsx#"><img src=x onerror=window.pwned=1>';
    const el = document.getElementById('project-url');
    el.replaceChildren(createAnchor(sp, '<b>name</b>'));
    expect(el.querySelector('img')).to.equal(null);
    expect(el.querySelector('b')).to.equal(null);
    expect(el.querySelector('a').getAttribute('href')).to.equal(sp);
    expect(el.querySelector('a').textContent).to.equal('<b>name</b>');
  });
  it('createAnchor drops javascript: href', () => {
    expect(createAnchor(['javascript', 'alert(1)'].join(':'), 't').hasAttribute('href')).to.equal(false);
  });
  it('getLinkOrDisplayText returns anchor or text', () => {
    const a = getLinkOrDisplayText('https://sp/<relativePath>', { hasSourceFile: true, msg: '/a.docx' });
    expect(a.href).to.equal('https://sp//a.docx');
    expect(getLinkOrDisplayText('', { hasSourceFile: false, msg: 'Source file not found!' })).to.equal('Source file not found!');
  });
  it('setContent accepts a Node', () => {
    const d = document.createElement('div');
    setContent(d, document.createElement('span'));
    expect(d.firstChild.tagName).to.equal('SPAN');
  });
});
