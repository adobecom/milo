import { expect } from '@esm-bundle/chai';
import { stub } from 'sinon';
import { sendToCaaS } from '../../../tools/send-to-caas/send-to-caas.js';
import { postDataToCaaS, setConfig } from '../../../tools/send-to-caas/send-utils.js';
import taxonomy from './mocks/taxonomy.js';

describe('manual CaaS publishing: required contentType', () => {
  let fetchStub;
  let originalTingle;
  let originalAdobeId;
  let metadata;
  let modals;
  let messages;
  let buttons;

  beforeEach(() => {
    originalTingle = window.tingle;
    originalAdobeId = window.adobeid;
    modals = [];
    messages = [];
    buttons = [];
    window.adobeid = { environment: 'prod' };
    window.tingle = {
      modal: class {
        constructor(options) {
          this.setContent = (message) => messages.push(message);
          this.addFooterBtn = (label) => buttons.push(label);
          this.open = stub();
          this.destroy = stub();
          this.close = () => options.onClose?.call(this);
          modals.push(this);
        }
      },
    };
    metadata = document.createElement('div');
    metadata.className = 'card-metadata';
    metadata.innerHTML = `
      <div><div>CardImage</div><div>https://example.com/card.jpg</div></div>
      <div><div>Tags</div><div>caas:industry/automotive,caas:content-type/unknown</div></div>
    `;
    document.body.append(metadata);
    setConfig({ contentType: '', taxonomyRequestOrigin: 'https://manual-publisher.example.com' });
    fetchStub = stub(window, 'fetch').resolves(new Response(JSON.stringify(taxonomy)));
  });

  afterEach(() => {
    modals.forEach((modal) => modal.close());
    metadata.remove();
    fetchStub.restore();
    window.tingle = originalTingle;
    window.adobeid = originalAdobeId;
  });

  it('aborts before the missing-tags confirmation, authentication, and POST', async () => {
    await sendToCaaS({ host: 'business.adobe.com', repo: 'bacom' }, stub(), stub());
    expect(messages.some((message) => message.includes('Missing required contentType'))).to.be.true;
    expect(buttons).not.to.include('Publish with missing tags');
    expect(fetchStub.callCount).to.equal(1);
    expect(fetchStub.firstCall.args[0]).to.include('/chimera-api/tags');
  });

  it('rejects invalid final payloads at the POST boundary without making a request', async () => {
    for (const contentType of [undefined, '', '   ']) {
      let error;
      try {
        await postDataToCaaS({ accessToken: 'test-token', caasProps: { contentType } });
      } catch (e) {
        error = e;
      }
      expect(error?.message).to.include('Missing required contentType');
    }
    expect(fetchStub.called).to.be.false;
  });
});
