export default function getJarvisClientPreview({ hostname, search } = window.location) {
  const build = new URLSearchParams(search).get('jarvisClientPr');
  if (build === null) return null;

  // Treat the ID as opaque. Allow only URL-unreserved characters, excluding dot segments.
  if (!/^[A-Za-z0-9._~-]+$/.test(build) || build === '.' || build === '..') {
    // eslint-disable-next-line no-console
    console.warn('Ignoring jarvisClientPr: expected a single URL-safe path segment.');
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
