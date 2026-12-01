// three.js-compatible WebGLRenderer for the globes, built on TWGL. TWGL compiles and reflects the
// programs, builds the VAOs and uploads images; this file owns the scene walk, sorting, GL state,
// the per-context resource caches and, like three, skips re-sending unchanged uniforms and
// re-binding unchanged textures and VAOs.
//
// Matches three r160 where it shows on screen: ShaderMaterial's shader prefix, NormalBlending,
// clear to transparent black, transparent sort (renderOrder → depth → id), frustum culling,
// sRGB texture decode and mip generation. Transparent DoubleSide materials draw in one no-cull
// pass (three draws back then front faces: identical pixels for planes, half the draws).
import {
  createProgramInfo, createVertexArrayInfo, drawBufferInfo, setBuffersAndAttributes,
  setTextureFromElement,
} from '../../../deps/twgl.js';
import { Matrix4, Vector3 } from './math.js';
import { DoubleSide, FrontSide, LinearMipmapLinearFilter, SRGBColorSpace } from './scene.js';

// WebGL1 EXT_sRGB path, as three r160 does it: unsized SRGB_ALPHA_EXT, no mipmaps (the extension
// can't generate them), LINEAR. Uploaded directly because twgl rejects the unsized format.
function uploadSrgbExt(gl, tex, image, format, { flipY, premultiplyAlpha }) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!flipY);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!premultiplyAlpha);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, format, format, gl.UNSIGNED_BYTE, image);
  [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
    .forEach(([p, v]) => gl.texParameteri(gl.TEXTURE_2D, p, v));
}

const UNIFORM_DECLS = [
  'uniform mat4 modelMatrix;',
  'uniform mat4 modelViewMatrix;',
  'uniform mat4 projectionMatrix;',
  'uniform mat4 viewMatrix;',
  'uniform mat3 normalMatrix;',
  'uniform vec3 cameraPosition;',
  'uniform bool isOrthographic;',
];

// The declarations three prepends to a ShaderMaterial, so shader sources port unchanged.
function shaderSources(material, isWebGL2) {
  const precision = 'precision highp float;\nprecision highp int;';
  const vertex = [
    precision,
    ...UNIFORM_DECLS,
    'attribute vec3 position;',
    'attribute vec3 normal;',
    'attribute vec2 uv;',
  ];
  const fragment = [
    precision,
    'uniform mat4 viewMatrix;',
    'uniform vec3 cameraPosition;',
    'uniform bool isOrthographic;',
  ];
  if (isWebGL2) {
    vertex.unshift('#version 300 es', '#define attribute in', '#define varying out', '#define texture2D texture');
    fragment.unshift(
      '#version 300 es',
      '#define varying in',
      'layout(location = 0) out highp vec4 pc_fragColor;',
      '#define gl_FragColor pc_fragColor',
      '#define texture2D texture',
    );
  } else if (material.extensions?.derivatives) {
    fragment.unshift('#extension GL_OES_standard_derivatives : enable');
  }
  return [
    `${vertex.join('\n')}\n${material.vertexShader}`,
    `${fragment.join('\n')}\n${material.fragmentShader}`,
  ];
}

const isPowerOfTwo = (n) => n > 0 && (n & (n - 1)) === 0; // eslint-disable-line no-bitwise

// three's reversePainterSortStable (all globe materials are transparent) and painterSortStable,
// opaque items first.
const sortTransparent = (a, b) => (a.object.renderOrder - b.object.renderOrder)
  || (b.z - a.z) || (a.object.id - b.object.id);
const sortOpaque = (a, b) => (a.object.renderOrder - b.object.renderOrder)
  || (a.object.material.id - b.object.material.id) || (a.z - b.z) || (a.object.id - b.object.id);
const sortItems = (a, b) => (a.transparent - b.transparent)
  || (a.transparent ? sortTransparent(a, b) : sortOpaque(a, b));

const projScreen = new Matrix4();
const modelView = new Matrix4();
const sphereCenter = new Vector3();
const frustum = Array.from({ length: 6 }, () => ({ normal: new Vector3(), constant: 0 }));
// Frustum planes as (row, sign): row 3 of view-projection ± row k.
const FRUSTUM_PLANES = [[0, -1], [0, 1], [1, 1], [1, -1], [2, -1], [2, 1]];

function setFrustum(m) {
  const me = m.elements;
  FRUSTUM_PLANES.forEach(([r, s], i) => {
    const p = frustum[i];
    p.normal.set(me[3] + s * me[r], me[7] + s * me[4 + r], me[11] + s * me[8 + r]);
    p.constant = me[15] + s * me[12 + r];
    const inv = 1 / p.normal.length();
    p.normal.multiplyScalar(inv);
    p.constant *= inv;
  });
}

function inFrustum(object) {
  const { geometry, matrixWorld } = object;
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  sphereCenter.copy(geometry.boundingSphere.center).applyMatrix4(matrixWorld);
  const negRadius = -geometry.boundingSphere.radius * matrixWorld.getMaxScaleOnAxis();
  for (let i = 0; i < 6; i += 1) {
    const p = frustum[i];
    if (p.normal.dot(sphereCenter) + p.constant < negRadius) return false;
  }
  return true;
}

function normalMatrixOf(m, out) {
  // Inverse-transpose of the upper 3x3.
  const e = m.elements;
  const a00 = e[0]; const a01 = e[1]; const a02 = e[2];
  const a10 = e[4]; const a11 = e[5]; const a12 = e[6];
  const a20 = e[8]; const a21 = e[9]; const a22 = e[10];
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  const det = a00 * b01 + a01 * b11 + a02 * b21;
  const id = det ? 1 / det : 0;
  out[0] = b01 * id;
  out[1] = b11 * id;
  out[2] = b21 * id;
  out[3] = (-a22 * a01 + a02 * a21) * id;
  out[4] = (a22 * a00 - a02 * a20) * id;
  out[5] = (-a21 * a00 + a01 * a20) * id;
  out[6] = (a12 * a01 - a02 * a11) * id;
  out[7] = (-a12 * a00 + a02 * a10) * id;
  out[8] = (a11 * a00 - a01 * a10) * id;
  return out;
}

// Sends a uniform only if it differs from what this program last received (three's uniform cache).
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

// Vector uniforms as flat arrays, written into the uniform's scratch array.
function flatValue(value, u) {
  if (value?.isVector2) {
    u.scratch ||= [0, 0];
    u.scratch[0] = value.x;
    u.scratch[1] = value.y;
    return u.scratch;
  }
  if (value?.isVector3) {
    u.scratch ||= [0, 0, 0];
    u.scratch[0] = value.x;
    u.scratch[1] = value.y;
    u.scratch[2] = value.z;
    return u.scratch;
  }
  return value;
}

// A material uniform, else one of three's built-ins (model/view matrices, camera).
function uniformValue(u, material, object, camera) {
  const own = material.uniforms[u.name];
  if (own) return flatValue(own.value, u);
  switch (u.name) {
    case 'modelMatrix': return object.matrixWorld.elements;
    case 'modelViewMatrix': return modelView.elements;
    case 'projectionMatrix': return camera.projectionMatrix.elements;
    case 'viewMatrix': return camera.matrixWorldInverse.elements;
    case 'normalMatrix':
      u.scratch ||= new Array(9);
      return normalMatrixOf(modelView, u.scratch);
    case 'cameraPosition':
      u.scratch ||= [0, 0, 0];
      for (let i = 0; i < 3; i += 1) u.scratch[i] = camera.matrixWorld.elements[12 + i];
      return u.scratch;
    case 'isOrthographic': return !!camera.isOrthographicCamera;
    default: return undefined;
  }
}

export default class WebGLRenderer {
  constructor({ canvas, context }) {
    this.domElement = canvas;
    this.gl = context;
    this.isWebGL2 = typeof WebGL2RenderingContext !== 'undefined'
      && context instanceof WebGL2RenderingContext;
    this.pixelRatio = 1;
    this.width = canvas.width;
    this.height = canvas.height;
    this.lost = false;
    this.drawItems = []; // pooled { object, z, transparent }
    this.drawList = [];
    this.disposeGeometry = (geometry) => this.freeGeometry(geometry);
    this.disposeTexture = (texture) => this.freeTexture(texture);
    this.resetContextState();
    // Added before any caller's listeners, so a restore resets the caches before they rebuild.
    this.onLost = (e) => {
      e.preventDefault();
      this.lost = true;
    };
    this.onRestored = () => {
      this.lost = false;
      this.resetContextState();
    };
    canvas.addEventListener('webglcontextlost', this.onLost, false);
    canvas.addEventListener('webglcontextrestored', this.onRestored, false);
  }

  // Every GL object dies with the context; the CPU-side objects re-upload lazily.
  resetContextState() {
    const { gl } = this;
    this.programs = new Map();
    this.programOf = new WeakMap();
    this.records = new Map();
    this.geometries = new Map();
    this.textures = new Map();
    // GL defaults of a new or restored context; `units` is the texture bound on each unit.
    this.state = { unit: 0, units: [], vao: null };
    this.emptyTexture = null;
    if (!gl.isContextLost()) {
      this.srgbExt = this.isWebGL2 ? null : gl.getExtension('EXT_sRGB');
      if (!this.isWebGL2) gl.getExtension('OES_standard_derivatives');
    }
  }

  getContext() { return this.gl; }

  setPixelRatio(value) {
    this.pixelRatio = value;
    this.setSize(this.width, this.height, false);
  }

  setSize(width, height, updateStyle = true) {
    this.width = width;
    this.height = height;
    this.domElement.width = Math.floor(width * this.pixelRatio);
    this.domElement.height = Math.floor(height * this.pixelRatio);
    if (updateStyle) {
      this.domElement.style.width = `${width}px`;
      this.domElement.style.height = `${height}px`;
    }
  }

  programFor(material) {
    let info = this.programOf.get(material);
    if (info !== undefined) return info;
    const sources = shaderSources(material, this.isWebGL2);
    const key = sources.join('\0');
    info = this.programs.get(key);
    if (info === undefined) {
      info = createProgramInfo(this.gl, sources) || null;
      this.programs.set(key, info);
    }
    this.programOf.set(material, info);
    return info;
  }

  // A program's active uniforms, read once: values go through twgl's setters when they change;
  // each sampler is pinned to its own texture unit here, so draws only re-bind textures.
  recordFor(info) {
    let rec = this.records.get(info);
    if (rec) return rec;
    const { gl } = this;
    const { program } = info;
    rec = { uniforms: [], samplers: [] };
    this.bindProgram(program);
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i += 1) {
      const { name, type } = gl.getActiveUniform(program, i);
      if (type === gl.SAMPLER_2D) {
        const unit = rec.samplers.length;
        gl.uniform1i(gl.getUniformLocation(program, name), unit);
        rec.samplers.push({ name, unit, tex: null });
      } else if (info.uniformSetters[name]) {
        rec.uniforms.push({ name, set: info.uniformSetters[name], last: undefined });
      }
    }
    this.records.set(info, rec);
    return rec;
  }

  bindProgram(program) {
    if (this.state.program === program) return;
    this.state.program = program;
    this.gl.useProgram(program);
  }

  bindTexture(unit, tex) {
    const { gl, state } = this;
    if (state.units[unit] === tex) return;
    if (state.unit !== unit) {
      state.unit = unit;
      gl.activeTexture(gl.TEXTURE0 + unit);
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    state.units[unit] = tex;
  }

  bindVertexArray(vao) {
    if (this.state.vao === vao) return;
    this.state.vao = vao;
    this.gl.bindVertexArray(vao);
  }

  compile(scene) {
    scene.traverseVisible((object) => {
      if (object.material) this.programFor(object.material);
    });
  }

  initTexture(texture) {
    this.textureFor(texture);
  }

  textureFor(texture) {
    if (!texture) {
      this.emptyTexture ||= this.createEmptyTexture();
      return this.emptyTexture;
    }
    let entry = this.textures.get(texture);
    if (!entry) {
      entry = { tex: this.gl.createTexture(), version: 0 };
      this.textures.set(texture, entry);
      texture.onDispose(this.disposeTexture);
    }
    if (texture.version > 0 && entry.version !== texture.version && texture.image) {
      this.uploadTexture(texture, entry);
    }
    return entry.tex;
  }

  createEmptyTexture() {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    const px = new Uint8Array([0, 0, 0, 255]); // what three's unbound sampler reads
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this.state.units[this.state.unit] = tex;
    return tex;
  }

  uploadTexture(texture, entry) {
    const { gl } = this;
    const { image } = texture;
    const srgb = texture.colorSpace === SRGBColorSpace;
    if (srgb && !this.isWebGL2 && this.srgbExt) {
      uploadSrgbExt(gl, entry.tex, image, this.srgbExt.SRGB_ALPHA_EXT, texture);
    } else {
      const pot = isPowerOfTwo(image.width) && isPowerOfTwo(image.height);
      const mips = texture.generateMipmaps && (this.isWebGL2 || pot);
      // Linear filters only; without mips min falls back to LINEAR (three's filterFallback).
      const mipFilter = texture.minFilter === LinearMipmapLinearFilter && mips;
      setTextureFromElement(gl, entry.tex, image, {
        internalFormat: srgb && this.isWebGL2 ? gl.SRGB8_ALPHA8 : gl.RGBA,
        format: gl.RGBA,
        type: gl.UNSIGNED_BYTE,
        flipY: texture.flipY ? 1 : 0,
        premultiplyAlpha: texture.premultiplyAlpha ? 1 : 0,
        colorspaceConversion: srgb ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL,
        auto: false,
        wrap: gl.CLAMP_TO_EDGE,
        min: mipFilter ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
        mag: gl.LINEAR,
      });
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    }
    this.state.units[this.state.unit] = entry.tex; // uploads bind to the active unit
    entry.version = texture.version;
    texture.onUpdate?.(texture);
  }

  freeTexture(texture) {
    const entry = this.textures.get(texture);
    if (!entry) return;
    this.textures.delete(texture);
    if (!this.lost) this.gl.deleteTexture(entry.tex);
  }

  // One buffer per attribute and the bufferInfo, built on first use (the globes never add
  // attributes later); edits re-send the attributes whose version moved. One VAO per program.
  geometryEntry(geometry) {
    const { gl } = this;
    let entry = this.geometries.get(geometry);
    if (entry) {
      const { buffers } = entry;
      for (let i = 0; i < buffers.length; i += 1) {
        const b = buffers[i];
        if (b.version !== b.attr.version) {
          b.version = b.attr.version;
          // The index binding is VAO state.
          if (b.target === gl.ELEMENT_ARRAY_BUFFER && this.isWebGL2) this.bindVertexArray(null);
          gl.bindBuffer(b.target, b.buffer);
          gl.bufferSubData(b.target, 0, b.attr.array);
        }
      }
      return entry;
    }
    if (this.isWebGL2) this.bindVertexArray(null);
    const buffers = [];
    const upload = (attr, target) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(target, buffer);
      gl.bufferData(target, attr.array, gl.STATIC_DRAW);
      buffers.push({ attr, buffer, target, version: attr.version });
      return buffer;
    };
    const attribs = {};
    Object.entries(geometry.attributes).forEach(([name, attr]) => {
      attribs[name] = {
        buffer: upload(attr, gl.ARRAY_BUFFER),
        numComponents: attr.itemSize,
        type: gl.FLOAT,
        normalize: attr.normalized,
      };
    });
    const { index } = geometry;
    const bufferInfo = { attribs, numElements: (index || geometry.attributes.position).count };
    if (index) {
      bufferInfo.indices = upload(index, gl.ELEMENT_ARRAY_BUFFER);
      bufferInfo.elementType = index.array instanceof Uint32Array
        ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    }
    entry = { buffers, bufferInfo, vaos: new Map() };
    this.geometries.set(geometry, entry);
    geometry.onDispose(this.disposeGeometry);
    return entry;
  }

  // Binds the geometry's attributes for the program; returns what drawBufferInfo needs.
  bindGeometry(geometry, programInfo) {
    const entry = this.geometryEntry(geometry);
    if (!this.isWebGL2) {
      setBuffersAndAttributes(this.gl, programInfo, entry.bufferInfo);
      return entry.bufferInfo;
    }
    let vai = entry.vaos.get(programInfo);
    if (!vai) {
      vai = createVertexArrayInfo(this.gl, programInfo, entry.bufferInfo);
      this.state.vao = null; // twgl unbinds after building it
      entry.vaos.set(programInfo, vai);
    }
    this.bindVertexArray(vai.vertexArrayObject);
    return vai;
  }

  freeGeometry(geometry) {
    const entry = this.geometries.get(geometry);
    if (!entry) return;
    this.geometries.delete(geometry);
    if (this.lost) return;
    entry.buffers.forEach(({ buffer }) => this.gl.deleteBuffer(buffer));
    entry.vaos.forEach(({ vertexArrayObject }) => this.gl.deleteVertexArray(vertexArrayObject));
    this.state.vao = undefined; // deleting a bound VAO unbinds it
  }

  toggle(cap, on) {
    if (this.state[cap] === on) return;
    this.state[cap] = on;
    if (on) this.gl.enable(cap);
    else this.gl.disable(cap);
  }

  applyMaterialState(material, object) {
    const { gl, state } = this;
    this.toggle(gl.BLEND, material.transparent);
    if (material.transparent && !state.blendSet) {
      state.blendSet = true;
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    this.toggle(gl.DEPTH_TEST, material.depthTest);
    if (state.depthMask !== material.depthWrite) {
      state.depthMask = material.depthWrite;
      gl.depthMask(material.depthWrite);
    }
    const cull = material.side !== DoubleSide;
    this.toggle(gl.CULL_FACE, cull);
    if (cull) {
      const face = material.side === FrontSide ? gl.BACK : gl.FRONT;
      if (state.cullFace !== face) {
        state.cullFace = face;
        gl.cullFace(face);
      }
      const frontFace = object.matrixWorld.determinant() < 0 ? gl.CW : gl.CCW;
      if (state.frontFace !== frontFace) {
        state.frontFace = frontFace;
        gl.frontFace(frontFace);
      }
    }
  }

  collect(object, camera) {
    if (!object.visible) return;
    const { material, geometry } = object;
    if ((object.isMesh || object.isPoints) && material?.visible
      && (!object.frustumCulled || inFrustum(object))) {
      if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
      const { z } = sphereCenter.copy(geometry.boundingSphere.center)
        .applyMatrix4(object.matrixWorld).applyMatrix4(projScreen);
      let item = this.drawItems[this.drawList.length];
      if (!item) {
        item = { object: null, z: 0, transparent: false };
        this.drawItems.push(item);
      }
      item.object = object;
      item.z = z;
      item.transparent = material.transparent;
      this.drawList.push(item);
    }
    for (let i = 0; i < object.children.length; i += 1) this.collect(object.children[i], camera);
  }

  draw(object, camera) {
    const { gl } = this;
    const { geometry, material } = object;
    const programInfo = this.programFor(material);
    if (!programInfo) return;
    const rec = this.recordFor(programInfo);
    const vertexInfo = this.bindGeometry(geometry, programInfo);
    this.bindProgram(programInfo.program);
    this.applyMaterialState(material, object);
    // Resolve (and upload) every texture before binding any: uploads use the active unit.
    const { samplers, uniforms } = rec;
    for (let i = 0; i < samplers.length; i += 1) {
      samplers[i].tex = this.textureFor(material.uniforms[samplers[i].name]?.value ?? null);
    }
    for (let i = 0; i < samplers.length; i += 1) {
      this.bindTexture(samplers[i].unit, samplers[i].tex);
    }
    modelView.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
    for (let i = 0; i < uniforms.length; i += 1) {
      setUniform(uniforms[i], uniformValue(uniforms[i], material, object, camera));
    }
    const { start, count } = geometry.drawRange;
    const total = Math.min(vertexInfo.numElements, count) - start;
    if (total <= 0) return;
    const offset = geometry.index ? start * geometry.index.array.BYTES_PER_ELEMENT : start;
    drawBufferInfo(gl, vertexInfo, object.isPoints ? gl.POINTS : gl.TRIANGLES, total, offset);
  }

  render(scene, camera) {
    if (this.lost) return;
    const { gl, drawList } = this;
    scene.updateMatrixWorld();
    if (camera.parent === null) camera.updateMatrixWorld();
    projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    setFrustum(projScreen);

    drawList.length = 0;
    this.collect(scene, camera);
    drawList.sort(sortItems);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(
      0,
      0,
      Math.floor(this.width * this.pixelRatio),
      Math.floor(this.height * this.pixelRatio),
    );
    gl.clearColor(0, 0, 0, 0);
    if (this.state.depthMask !== true) {
      this.state.depthMask = true;
      gl.depthMask(true);
    }
    // eslint-disable-next-line no-bitwise
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.depthFunc(gl.LEQUAL);
    for (let i = 0; i < drawList.length; i += 1) {
      this.draw(drawList[i].object, camera);
      drawList[i].object = null;
    }
    drawList.length = 0;
  }

  dispose() {
    const { gl, domElement } = this;
    domElement.removeEventListener('webglcontextlost', this.onLost, false);
    domElement.removeEventListener('webglcontextrestored', this.onRestored, false);
    [...this.geometries.keys()].forEach((g) => {
      g.offDispose(this.disposeGeometry);
      this.freeGeometry(g);
    });
    [...this.textures.keys()].forEach((t) => {
      t.offDispose(this.disposeTexture);
      this.freeTexture(t);
    });
    if (!this.lost) {
      new Set(this.programs.values()).forEach((info) => info && gl.deleteProgram(info.program));
      if (this.emptyTexture) gl.deleteTexture(this.emptyTexture);
    }
    this.resetContextState();
  }
}
