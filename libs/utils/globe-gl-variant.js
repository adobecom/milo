// Evaluation harness: picks the WebGL backend for the C2 globes from `?globegl=`.
// Each variant is a self-contained copy of the shared globe layer (libs/utils/globe*/) plus a
// block entry (<block>-<variant>.js), so only the chosen backend's modules are fetched.
export const GLOBE_GL_VARIANTS = ['three', 'ogl', 'twgl', 'twgl-fn'];

export function globeGlVariant(search = window.location.search) {
  const requested = new URLSearchParams(search).get('globegl');
  return GLOBE_GL_VARIANTS.includes(requested) ? requested : 'three';
}

// Runs the block's `<block>-<variant>.js` beside `blockUrl` (the dispatcher's import.meta.url).
export async function initGlobeVariant(el, blockUrl) {
  const variant = globeGlVariant();
  el.dataset.globeGl = variant;
  const url = new URL(blockUrl);
  url.pathname = url.pathname.replace(/\.js$/, `-${variant}.js`);
  const { default: init } = await import(url.href);
  return init(el);
}
