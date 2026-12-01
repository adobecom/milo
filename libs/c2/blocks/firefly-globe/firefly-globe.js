import { initGlobeVariant } from '../../../utils/globe-gl-variant.js';

// Dispatches to the WebGL backend chosen by `?globegl=` (see utils/globe/README.md).
export default function init(el) {
  return initGlobeVariant(el, import.meta.url);
}
