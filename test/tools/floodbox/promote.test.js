import { expect } from '@esm-bundle/chai';
import sinon from 'sinon';
import promoteFiles from '../../../tools/floodbox/promote.js';
import RequestHandler from '../../../tools/floodbox/request-handler.js';
import { DA_ORIGIN } from '../../../tools/floodbox/constants.js';

describe('Promote', () => {
  const accessToken = 'testToken';
  const org = 'testOrg';
  const repo = 'testRepo-fg-pink';
  const color = 'pink';
  const expName = 'testExp';
  const files = [
    { path: '/testOrg/testRepo-fg-pink/content/test1.html', ext: 'html' },
    { path: '/testOrg/testRepo-fg-pink/content/test2.json', ext: 'json' },
  ];
  const callback = sinon.spy();
  let promoteType = 'floodgate';
  let daFetchStub;
  let uploadContentStub;

  beforeEach(() => {
    daFetchStub = sinon.stub(RequestHandler.prototype, 'daFetch');
    uploadContentStub = sinon.stub(RequestHandler.prototype, 'uploadContent');
    callback.resetHistory();
  });

  afterEach(() => {
    daFetchStub.restore();
    uploadContentStub.restore();
  });

  it('should promote files successfully', async () => {
    daFetchStub.resolves({ ok: true, text: () => 'file content' });
    uploadContentStub.resolves({ statusCode: 200 });

    await promoteFiles({
      accessToken, org, repo, promoteType, files, callback, color,
    });

    sinon.assert.callCount(daFetchStub, files.length);
    sinon.assert.callCount(uploadContentStub, files.length);
    sinon.assert.callCount(callback, files.length);
    sinon.assert.calledWithMatch(callback, { statusCode: 200 });
  });

  it('should handle fetch errors', async () => {
    daFetchStub.resolves({ ok: false, status: 404 });

    await promoteFiles({
      accessToken, org, repo, promoteType, files, callback, color,
    });

    sinon.assert.callCount(daFetchStub, files.length);
    sinon.assert.callCount(callback, files.length);
    sinon.assert.calledWithMatch(callback, { statusCode: 404, errorMsg: 'Failed to fetch' });
  });

  it('should handle upload errors', async () => {
    daFetchStub.resolves({ ok: true, text: () => 'file content' });
    uploadContentStub.resolves({ statusCode: 500, errorMsg: 'Failed to upload file' });

    await promoteFiles({
      accessToken, org, repo, promoteType, files, callback, color,
    });

    sinon.assert.callCount(daFetchStub, files.length);
    sinon.assert.callCount(uploadContentStub, files.length);
    sinon.assert.callCount(callback, files.length);
    sinon.assert.calledWithMatch(callback, { statusCode: 500, errorMsg: 'Failed to upload file' });
  });

  it('should handle blob content', async () => {
    const blob = new Blob(['file content'], { type: 'application/octet-stream' });
    daFetchStub.resolves({ ok: true, blob: () => blob });
    uploadContentStub.resolves({ statusCode: 200 });

    const fileArr = [
      { path: '/testOrg/testRepo-fg-pink/content/image.png', ext: 'png' },
    ];
    await promoteFiles({
      accessToken, org, repo, promoteType, files: fileArr, callback, color,
    });

    sinon.assert.callCount(daFetchStub, fileArr.length);
    sinon.assert.callCount(uploadContentStub, fileArr.length);
    sinon.assert.callCount(callback, fileArr.length);
    sinon.assert.calledWithMatch(callback, { statusCode: 200 });
  });

  it('should copy referenced DA media and rewrite URLs before promoting HTML', async () => {
    const htmlPath = '/testOrg/testRepo-fg-pink/content/test1.html';
    const destinationHtmlPath = '/testOrg/testRepo/content/test1.html';
    const imageUrl = 'https://content.da.live/testOrg/testRepo-fg-pink/content/.test1/image.jpg?size=2&amp;format=webp#preview';
    const srcsetUrl = 'https://stage-content.da.live/testOrg/testRepo-fg-pink/content/.test1/image@2x.webp';
    const unrelatedUrl = 'https://content.da.live/testOrg/otherRepo/content/image.jpg';
    const html = `<img src="${imageUrl}"><source srcset="${srcsetUrl} 2x"><a href="${imageUrl}">Download</a><img src="${unrelatedUrl}">`;
    daFetchStub.callsFake(async (url) => {
      if (url === `${DA_ORIGIN}/source${htmlPath}`) {
        return { ok: true, text: async () => html };
      }
      return { ok: true, blob: async () => new Blob([url]) };
    });
    uploadContentStub.resolves({ statusCode: 200 });

    await promoteFiles({
      accessToken, org, repo, promoteType: 'floodgate', files: [{ path: htmlPath, ext: 'html' }], callback, color,
    });

    sinon.assert.callCount(daFetchStub, 3);
    sinon.assert.callCount(uploadContentStub, 3);
    sinon.assert.calledWithMatch(
      uploadContentStub,
      '/testOrg/testRepo/content/.test1/image.jpg',
      sinon.match.instanceOf(Blob),
      'jpg',
    );
    sinon.assert.calledWithMatch(
      uploadContentStub,
      '/testOrg/testRepo/content/.test1/image@2x.webp',
      sinon.match.instanceOf(Blob),
      'webp',
    );
    const htmlUpload = uploadContentStub.getCalls()
      .find(({ args }) => args[0] === destinationHtmlPath);
    expect(htmlUpload).to.exist;
    expect(htmlUpload.args[1]).to.include(
      'https://content.da.live/testOrg/testRepo/content/.test1/image.jpg?size=2&amp;format=webp#preview',
    );
    expect(htmlUpload.args[1]).to.include(
      'https://stage-content.da.live/testOrg/testRepo/content/.test1/image@2x.webp',
    );
    expect(htmlUpload.args[1]).to.include(unrelatedUrl);
    expect(htmlUpload.args[1]).not.to.include('testRepo-fg-pink');
    sinon.assert.callCount(callback, 1);
  });

  it('should not promote HTML when referenced DA media cannot be copied', async () => {
    const htmlPath = '/testOrg/testRepo-fg-pink/content/test1.html';
    const mediaPath = '/testOrg/testRepo-fg-pink/content/.test1/missing.jpg';
    daFetchStub.onFirstCall().resolves({
      ok: true,
      text: async () => `<img src="https://content.da.live${mediaPath}">`,
    });
    daFetchStub.onSecondCall().resolves({ ok: false, status: 404 });

    await promoteFiles({
      accessToken, org, repo, promoteType: 'floodgate', files: [{ path: htmlPath, ext: 'html' }], callback, color,
    });

    sinon.assert.notCalled(uploadContentStub);
    sinon.assert.calledOnce(callback);
    const [status] = callback.firstCall.args;
    expect(status.statusCode).to.equal(404);
    expect(status.filePath).to.equal(htmlPath);
    expect(status.errorMsg).to.include(mediaPath);
  });

  it('should report embedded media upload failures and skip the HTML upload', async () => {
    const htmlPath = '/testOrg/testRepo-fg-pink/content/test1.html';
    const mediaPath = '/testOrg/testRepo-fg-pink/content/.test1/image.jpg';
    daFetchStub.onFirstCall().resolves({
      ok: true,
      text: async () => `<img src="https://content.da.live${mediaPath}">`,
    });
    daFetchStub.onSecondCall().resolves({
      ok: true,
      blob: async () => new Blob(['image']),
    });
    uploadContentStub.resolves({ statusCode: 500, errorMsg: 'Failed to upload file' });

    await promoteFiles({
      accessToken, org, repo, promoteType: 'floodgate', files: [{ path: htmlPath, ext: 'html' }], callback, color,
    });

    sinon.assert.callCount(uploadContentStub, 1);
    sinon.assert.calledOnce(callback);
    const [status] = callback.firstCall.args;
    expect(status.statusCode).to.equal(500);
    expect(status.filePath).to.equal(htmlPath);
    expect(status.errorMsg).to.include(mediaPath);
  });

  it('should handle promoteType graybox', async () => {
    daFetchStub.resolves({ ok: true, text: () => 'file content' });
    uploadContentStub.resolves({ statusCode: 200 });

    promoteType = 'graybox';
    const gbFiles = [
      { path: '/testOrg/testRepo-graybox/testExp/content/test1.html', ext: 'html' },
      { path: '/testOrg/testRepo-graybox/testExp/content/test2.json', ext: 'json' },
    ];
    await promoteFiles({
      accessToken, org, repo: 'testRepo-graybox', expName, promoteType, files: gbFiles, callback,
    });

    sinon.assert.callCount(daFetchStub, gbFiles.length);
    sinon.assert.callCount(uploadContentStub, gbFiles.length);
    sinon.assert.callCount(callback, gbFiles.length);
    sinon.assert.calledWithMatch(callback, { statusCode: 200 });

    sinon.assert.calledWithMatch(uploadContentStub, '/testOrg/testRepo/content/test1.html');
  });
});
