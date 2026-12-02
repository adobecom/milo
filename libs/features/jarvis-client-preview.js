export default function getJarvisClientPreview(env, { hostname, search } = window.location) {
  const build = new URLSearchParams(search).get('jarvisClientPr');
  if (build === null) return null;

  // Match Leo's PR number and pinned build ID formats. Never accept a URL.
  if (!/^[1-9][0-9]*(-[0-9a-f]{7}-[0-9]+)?$/.test(build)) {
    // eslint-disable-next-line no-console
    console.warn('Ignoring jarvisClientPr: expected a PR number or a pinned build ID.');
    return null;
  }

  // Check the host as well as the environment: Milo's ?env can override host detection.
  const isPreviewHost = hostname === 'localhost'
    || hostname === 'localhost.corp.adobe.com'
    || hostname === 'stage.adobe.com'
    || hostname.endsWith('.stage.adobe.com')
    || hostname.endsWith('.aem.page');
  if (!isPreviewHost || env === 'prod') {
    // eslint-disable-next-line no-console
    console.warn('Ignoring jarvisClientPr: Jarvis PR builds are only supported on preview hosts.');
    return null;
  }

  return {
    asset: `https://dev-client.messaging.adobe.com/pr/${build}/AdobeMessagingClient`,
    env: 'dev',
  };
}
