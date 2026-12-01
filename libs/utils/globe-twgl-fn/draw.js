// WebGL for the globes as explicit draw lists, on TWGL. Textures and geometries are plain CPU
// descriptors; each renderer (one per canvas/context) uploads them lazily and keeps its GL objects
// in the descriptor's `gpu` map, so the page canvas and the modal canvas can draw the same card.
//
// Matches three r160 where it shows on screen: ShaderMaterial's shader prefix, NormalBlending,
// clear to transparent black, sort by order → depth (far first) → creation, frustum culling, sRGB
// texture decode and mip generation. Like three, it skips re-sending unchanged uniforms and
// re-binding unchanged textures and VAOs.
import {
  createProgramInfo, createVertexArrayInfo, drawBufferInfo, setBuffersAndAttributes,
  setTextureFromElement,
} from '../../deps/twgl.js';
import { createNode, determinant, m4, set3 } from './math.js';

// WebGL1 EXT_sRGB path, as three r160 does it: unsized SRGB_ALPHA_EXT, no mipmaps (the extension
// can't generate them), LINEAR. Uploaded directly because twgl rejects the unsized format.
function uploadSrgbExt(gl, tex, image, format, flipY) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!flipY);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, image);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
    .forEach(([p, v]) => gl.texParameteri(gl.TEXTURE_2D, p, v));
}

let nextId = 0;
const newId = () => {
  nextId += 1;
  return nextId;
};

// `version` bumps re-upload. srgb: decoded to linear on sampling (shaders re-encode).
export function createTexture(image, {
  srgb = false,
  flipY = true,
  mips = true,
  onUpload = null,
} = {}) {
  return {
    isTexture: true, id: newId(), image, srgb, flipY, mips, onUpload, version: 1, gpu: new Map(),
  };
}

// Samplers with nothing to show bind this (a 1×1 opaque black, like three's unbound sampler).
export const EMPTY_TEXTURE = createTexture(null);

export function disposeTexture(tex) {
  tex?.gpu.forEach((entry, renderer) => renderer.release(entry));
  tex?.gpu.clear();
}

// attributes: { name: { data, size } }; bump `version` on an attribute after editing its data.
export function createGeometry(attributes, index = null) {
  const attrs = {};
  Object.entries(attributes).forEach(([name, { data, size }]) => {
    attrs[name] = { data, size, version: 0 };
  });
  return { id: newId(), attributes: attrs, index, bounds: null, gpu: new Map() };
}

export function disposeGeometry(geo) {
  geo?.gpu.forEach((entry, renderer) => renderer.release(entry));
  geo?.gpu.clear();
}

// three's PlaneGeometry(width, height, 1, 1): same vertex order, uvs and winding.
export function planeGeometry(width, height) {
  const w = width / 2;
  const h = height / 2;
  const geo = createGeometry({
    position: { size: 3, data: new Float32Array([-w, h, 0, w, h, 0, -w, -h, 0, w, -h, 0]) },
    normal: { size: 3, data: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]) },
    uv: { size: 2, data: new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]) },
  }, new Uint16Array([0, 2, 1, 2, 3, 1]));
  return Object.assign(geo, { width, height });
}

// Centre of the position bounds and radius to the farthest vertex, computed once (as three).
function boundsOf(geo) {
  if (geo.bounds) return geo.bounds;
  const { data, size } = geo.attributes.position;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += size) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k], data[i + k]);
      max[k] = Math.max(max[k], data[i + k]);
    }
  }
  const center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  let maxSq = 0;
  for (let i = 0; i < data.length; i += size) {
    const dx = data[i] - center[0];
    const dy = data[i + 1] - center[1];
    const dz = data[i + 2] - center[2];
    maxSq = Math.max(maxSq, dx * dx + dy * dy + dz * dz);
  }
  geo.bounds = { center, radius: Math.sqrt(maxSq) };
  return geo.bounds;
}

// The declarations three prepends to a ShaderMaterial, so the shader sources port unchanged.
function shaderSources({ vertex, fragment, derivatives }, isWebGL2) {
  const precision = 'precision highp float;\nprecision highp int;';
  const vHead = isWebGL2
    ? ['#version 300 es', '#define attribute in', '#define varying out', '#define texture2D texture']
    : [];
  const fHead = isWebGL2
    ? ['#version 300 es', '#define varying in', 'layout(location = 0) out highp vec4 pc_fragColor;',
      '#define gl_FragColor pc_fragColor', '#define texture2D texture']
    : [derivatives ? '#extension GL_OES_standard_derivatives : enable' : ''];
  return [
    [...vHead, precision,
      'uniform mat4 modelMatrix;', 'uniform mat4 modelViewMatrix;', 'uniform mat4 projectionMatrix;',
      'uniform mat4 viewMatrix;', 'uniform vec3 cameraPosition;',
      'attribute vec3 position;', 'attribute vec2 uv;', vertex].join('\n'),
    [...fHead, precision, 'uniform vec3 cameraPosition;', fragment].join('\n'),
  ];
}

const NONE = {};
// Frustum planes as (row, sign): row 3 of view-projection ± row k; normalised once per draw call.
const FRUSTUM_PLANES = [[0, -1], [0, 1], [1, 1], [1, -1], [2, -1], [2, 1]];
const frustum = FRUSTUM_PLANES.map(() => [0, 0, 0, 0]);
const projScreen = [];
const modelView = [];
const tmpCenter = [];

function setFrustum(m) {
  FRUSTUM_PLANES.forEach(([row, s], i) => {
    const p = frustum[i];
    p[0] = m[3] + s * m[row];
    p[1] = m[7] + s * m[4 + row];
    p[2] = m[11] + s * m[8 + row];
    p[3] = m[15] + s * m[12 + row];
    const inv = 1 / Math.hypot(p[0], p[1], p[2]);
    for (let k = 0; k < 4; k += 1) p[k] *= inv;
  });
}

// Sends a uniform only if it differs from what this program last received (three's uniform
// cache). Values are numbers, booleans or arrays (often edited in place, so compare a copy).
function setUniform(u, value) {
  if (value === undefined) return;
  if (typeof value !== 'object') {
    if (u.last === value) return;
    u.last = value;
  } else if (u.last?.length === value.length) {
    const { last } = u;
    let i = 0;
    while (i < value.length && last[i] === value[i]) i += 1;
    if (i === value.length) return;
    for (; i < value.length; i += 1) last[i] = value[i];
  } else {
    u.last = Array.from(value);
  }
  u.set(value);
}

export function createRenderer(canvas, antialias) {
  const attrs = { antialias, stencil: true };
  const gl = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
  if (!gl) throw new Error('Error creating WebGL context.');
  if (gl.isContextLost()) throw new Error('WebGL context is lost.');
  const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined'
    && gl instanceof WebGL2RenderingContext;

  const r = {
    gl, canvas, pixelRatio: 1, width: canvas.width, height: canvas.height, lost: false,
  };
  let token;
  let programs;
  let programOf;
  let records;
  let state;
  let emptyTex;
  let srgbExt;

  // Everything GL dies with the context; a new token makes every descriptor re-upload.
  function resetContext() {
    token = {};
    programs = new Map();
    programOf = new WeakMap();
    records = new Map();
    // GL defaults of a new or restored context; `units` is the texture bound on each unit.
    state = { unit: 0, units: [], vao: null };
    emptyTex = null;
    if (!gl.isContextLost() && !isWebGL2) {
      srgbExt = gl.getExtension('EXT_sRGB');
      gl.getExtension('OES_standard_derivatives');
    }
  }
  resetContext();

  // Added before the runtime's own listeners, so a restore resets first.
  const onLost = (e) => {
    e.preventDefault();
    r.lost = true;
  };
  const onRestored = () => {
    r.lost = false;
    resetContext();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  function entryFor(desc, make) {
    let entry = desc.gpu.get(r);
    if (!entry || entry.token !== token) {
      entry = { token, ...make() };
      desc.gpu.set(r, entry);
    }
    return entry;
  }

  r.release = (entry) => {
    if (entry.token !== token || gl.isContextLost()) return;
    if (entry.glTex) gl.deleteTexture(entry.glTex);
    entry.buffers?.forEach(({ buffer }) => gl.deleteBuffer(buffer));
    if (entry.index) gl.deleteBuffer(entry.index);
    entry.vaos?.forEach(({ vertexArrayObject }) => gl.deleteVertexArray(vertexArrayObject));
    if (entry.vaos) state.vao = undefined; // deleting a bound VAO unbinds it
  };

  function upload(tex, entry) {
    const { image } = tex;
    const pot = (n) => n > 0 && (n & (n - 1)) === 0; // eslint-disable-line no-bitwise
    const mips = tex.mips && (isWebGL2 || (pot(image.width) && pot(image.height)));
    if (tex.srgb && !isWebGL2 && srgbExt) {
      uploadSrgbExt(gl, entry.glTex, image, srgbExt.SRGB_ALPHA_EXT, tex.flipY);
    } else {
      setTextureFromElement(gl, entry.glTex, image, {
        internalFormat: tex.srgb && isWebGL2 ? gl.SRGB8_ALPHA8 : gl.RGBA,
        format: gl.RGBA,
        type: gl.UNSIGNED_BYTE,
        flipY: tex.flipY ? 1 : 0,
        premultiplyAlpha: 0,
        colorspaceConversion: tex.srgb ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL,
        auto: false,
        wrap: gl.CLAMP_TO_EDGE,
        min: mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
        mag: gl.LINEAR,
      });
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    }
    state.units[state.unit] = entry.glTex; // uploads bind to the active unit
    entry.version = tex.version;
    tex.onUpload?.(tex);
  }

  function textureFor(tex) {
    if (!tex.image) {
      if (!emptyTex) {
        emptyTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, emptyTex);
        const px = new Uint8Array([0, 0, 0, 255]);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
        state.units[state.unit] = emptyTex;
      }
      return emptyTex;
    }
    const entry = entryFor(tex, () => ({ glTex: gl.createTexture(), version: 0 }));
    if (entry.version !== tex.version) upload(tex, entry);
    return entry.glTex;
  }
  r.upload = (tex) => { textureFor(tex); };

  // One program per distinct source, looked up once per shader object.
  function programFor(shader) {
    if (programOf.has(shader)) return programOf.get(shader);
    const sources = shaderSources(shader, isWebGL2);
    const key = sources.join('\0');
    if (!programs.has(key)) programs.set(key, createProgramInfo(gl, sources) || null);
    programOf.set(shader, programs.get(key));
    return programs.get(key);
  }

  // Compiles the items' programs now instead of on their first visible frame.
  r.warm = (items) => items.forEach((item) => programFor(item.material.shader));

  function bindProgram(program) {
    if (state.program === program) return;
    state.program = program;
    gl.useProgram(program);
  }

  function bindTexture(unit, tex) {
    if (state.units[unit] === tex) return;
    if (state.unit !== unit) {
      state.unit = unit;
      gl.activeTexture(gl.TEXTURE0 + unit);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    state.units[unit] = tex;
  }

  function bindVertexArray(vao) {
    if (state.vao === vao) return;
    state.vao = vao;
    gl.bindVertexArray(vao);
  }

  // A program's active uniforms, read once: values go through twgl's setters when they change;
  // each sampler is pinned to its own texture unit here, so draws only re-bind textures.
  function recordFor(info) {
    let rec = records.get(info);
    if (rec) return rec;
    rec = { uniforms: [], samplers: [] };
    bindProgram(info.program);
    const count = gl.getProgramParameter(info.program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i += 1) {
      const { name, type } = gl.getActiveUniform(info.program, i);
      if (type === gl.SAMPLER_2D) {
        const unit = rec.samplers.length;
        gl.uniform1i(gl.getUniformLocation(info.program, name), unit);
        rec.samplers.push({ name, unit, tex: null });
      } else if (info.uniformSetters[name]) {
        rec.uniforms.push({ name, set: info.uniformSetters[name], last: undefined });
      }
    }
    records.set(info, rec);
    return rec;
  }

  // One buffer per attribute and the bufferInfo, built on first use; attributes whose version
  // moved are re-sent. One VAO per program.
  function geometryEntry(geo) {
    const entry = entryFor(geo, () => ({ buffers: null, vaos: new Map() }));
    if (entry.buffers) {
      const { buffers } = entry;
      for (let i = 0; i < buffers.length; i += 1) {
        const b = buffers[i];
        if (b.version !== b.attr.version) {
          b.version = b.attr.version;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.attr.data);
        }
      }
      return entry;
    }
    if (isWebGL2) bindVertexArray(null); // keep the index binding out of any bound VAO
    entry.buffers = [];
    const createBuffer = (data, target) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return buffer;
    };
    const attribs = {};
    Object.entries(geo.attributes).forEach(([name, attr]) => {
      const buffer = createBuffer(attr.data, gl.ARRAY_BUFFER);
      entry.buffers.push({ attr, buffer, version: attr.version });
      attribs[name] = { buffer, numComponents: attr.size, type: gl.FLOAT };
    });
    const { position } = geo.attributes;
    entry.bufferInfo = { attribs, numElements: position.data.length / position.size };
    if (geo.index) {
      entry.index = createBuffer(geo.index, gl.ELEMENT_ARRAY_BUFFER); // static
      entry.bufferInfo.indices = entry.index;
      entry.bufferInfo.numElements = geo.index.length;
      entry.bufferInfo.elementType = gl.UNSIGNED_SHORT;
    }
    return entry;
  }

  // Binds the geometry's attributes for the program; returns what drawBufferInfo needs.
  function bindGeometry(geo, info) {
    const entry = geometryEntry(geo);
    if (!isWebGL2) {
      setBuffersAndAttributes(gl, info, entry.bufferInfo);
      return entry.bufferInfo;
    }
    let vai = entry.vaos.get(info);
    if (!vai) {
      vai = createVertexArrayInfo(gl, info, entry.bufferInfo);
      state.vao = null; // twgl unbinds after building it
      entry.vaos.set(info, vai);
    }
    bindVertexArray(vai.vertexArrayObject);
    return vai;
  }

  function toggle(cap, on) {
    if (state[cap] === on) return;
    state[cap] = on;
    if (on) gl.enable(cap);
    else gl.disable(cap);
  }

  function applyState(shader, item) {
    toggle(gl.BLEND, true);
    if (!state.blend) {
      state.blend = true;
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    toggle(gl.DEPTH_TEST, !!shader.depthTest);
    toggle(gl.CULL_FACE, !shader.doubleSided && !item.points);
    if (!shader.doubleSided && !item.points) {
      const frontFace = determinant(item.world) < 0 ? gl.CW : gl.CCW;
      if (state.frontFace !== frontFace) {
        state.frontFace = frontFace;
        gl.frontFace(frontFace);
      }
    }
  }

  const frame = {
    projectionMatrix: null,
    viewMatrix: null,
    cameraPosition: [0, 0, 0],
    modelMatrix: null,
    modelViewMatrix: modelView,
  };

  function drawItem(item) {
    const { material, geometry } = item;
    const info = programFor(material.shader);
    if (!info) return;
    const rec = recordFor(info);
    const vertexInfo = bindGeometry(geometry, info);
    bindProgram(info.program);
    applyState(material.shader, item);
    // Resolve (and upload) every texture before binding any: uploads use the active unit.
    const { samplers, uniforms } = rec;
    const textures = material.textures || NONE;
    for (let i = 0; i < samplers.length; i += 1) {
      samplers[i].tex = textureFor(textures[samplers[i].name] || EMPTY_TEXTURE);
    }
    for (let i = 0; i < samplers.length; i += 1) bindTexture(samplers[i].unit, samplers[i].tex);
    frame.modelMatrix = item.world;
    m4.multiply(frame.viewMatrix, item.world, modelView);
    const own = material.uniforms || NONE;
    const shared = material.shared || NONE;
    for (let i = 0; i < uniforms.length; i += 1) {
      const { name } = uniforms[i];
      setUniform(uniforms[i], own[name] ?? shared[name] ?? frame[name]);
    }
    drawBufferInfo(gl, vertexInfo, item.points ? gl.POINTS : gl.TRIANGLES);
  }

  function inFrustum(item) {
    const { center, radius } = boundsOf(item.geometry);
    m4.transformPoint(item.world, center, tmpCenter);
    const w = item.world;
    const negRadius = -radius * Math.sqrt(Math.max(
      w[0] * w[0] + w[1] * w[1] + w[2] * w[2],
      w[4] * w[4] + w[5] * w[5] + w[6] * w[6],
      w[8] * w[8] + w[9] * w[9] + w[10] * w[10],
    ));
    for (let i = 0; i < 6; i += 1) {
      const p = frustum[i];
      if (p[0] * tmpCenter[0] + p[1] * tmpCenter[1] + p[2] * tmpCenter[2] + p[3] < negRadius) {
        return false;
      }
    }
    return true;
  }

  const byOrder = (a, b) => (a.order - b.order) || (b.depth - a.depth) || (a.id - b.id);
  const list = [];

  // items: nodes with { world, visible, order, geometry, material, points?, frustumCulled? }.
  r.draw = (items, camera) => {
    if (r.lost) return;
    m4.multiply(camera.proj, camera.view, projScreen);
    setFrustum(projScreen);
    list.length = 0;
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.visible && (item.frustumCulled === false || inFrustum(item))) {
        m4.transformPoint(item.world, boundsOf(item.geometry).center, tmpCenter);
        [, , item.depth] = m4.transformPoint(projScreen, tmpCenter, tmpCenter);
        list.push(item);
      }
    }
    list.sort(byOrder);

    frame.projectionMatrix = camera.proj;
    frame.viewMatrix = camera.view;
    set3(frame.cameraPosition, camera.world[12], camera.world[13], camera.world[14]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, Math.floor(r.width * r.pixelRatio), Math.floor(r.height * r.pixelRatio));
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    // eslint-disable-next-line no-bitwise
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    for (let i = 0; i < list.length; i += 1) drawItem(list[i]);
    list.length = 0;
  };

  r.setPixelRatio = (value) => {
    r.pixelRatio = value;
    r.setSize(r.width, r.height, false);
  };

  r.setSize = (width, height, updateStyle = true) => {
    r.width = width;
    r.height = height;
    canvas.width = Math.floor(width * r.pixelRatio);
    canvas.height = Math.floor(height * r.pixelRatio);
    if (updateStyle) Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  };

  r.dispose = () => {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    if (gl.isContextLost()) return;
    new Set(programs.values()).forEach((info) => info && gl.deleteProgram(info.program));
    if (emptyTex) gl.deleteTexture(emptyTex);
    resetContext();
  };

  return r;
}

// A drawable: a node plus what to draw it with. `id` breaks sort ties in creation order.
export function createMesh(geometry, material, props = {}) {
  return createNode({
    id: newId(),
    geometry,
    material,
    ...props,
  });
}
