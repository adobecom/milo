export default function getJarvisClientPreview({ hostname, search } = window.location) {
  const build = new URLSearchParams(search).get('jarvisClientPr');
  if (build === null) return null;

  // Match Leo's PR number and pinned build ID formats. Never accept a URL.
  if (!/^[1-9][0-9]*(-[0-9a-f]{7}-[0-9]+)?$/.test(build)) {
    // eslint-disable-next-line no-console
    console.warn('Ignoring jarvisClientPr: expected a PR number or a pinned build ID.');
    return null;
  }

  // Keep this in sync with the milolibs host check in Creative Cloud's setLibs():
  // https://www.stage.adobe.com/creativecloud/scripts/utils.js
  if (!['.aem.', '.hlx.', '.stage.', 'localhost', '.da.'].some((part) => hostname.includes(part))) {
    // eslint-disable-next-line no-console
    console.warn('Ignoring jarvisClientPr: this host is not eligible for milolibs previews.');
    return null;
  }

  return {
    asset: `https://dev-client.messaging.adobe.com/pr/${build}/AdobeMessagingClient`,
    env: 'dev',
  };
}
