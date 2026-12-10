// Never finishes loading, so a test can see what starts while the CaaS modules load.
window.parent.postMessage('related-content-held:caas', '*');
await new Promise(() => {});

export const loadCaas = () => {};

export default loadCaas;
