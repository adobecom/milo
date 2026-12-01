/* eslint-disable max-classes-per-file */
// three.js-compatible scene graph for the subset the globes use: GL-agnostic CPU objects that any
// number of WebGLRenderers (one per canvas/context) can draw. Transform, culling and picking
// logic follows three.js r160 (MIT) so placement, sort order and hit UVs match.
import {
  Vector2, Vector3, Quaternion, Euler, Matrix4, Ray, interpolateUv,
} from './math.js';

export const FrontSide = 0;
const BackSide = 1;
export const DoubleSide = 2;
export const LinearFilter = 1006;
export const LinearMipmapLinearFilter = 1008;
const NoColorSpace = '';
export const SRGBColorSpace = 'srgb';

const m1 = new Matrix4();
const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();
const Z_AXIS = new Vector3(0, 0, 1);

// GPU-backed objects tell every renderer that uploaded them to free their GL resources.
class Disposable {
  constructor() {
    this.disposeListeners = new Set();
  }

  onDispose(fn) { this.disposeListeners.add(fn); }

  offDispose(fn) { this.disposeListeners.delete(fn); }

  dispose() {
    this.disposeListeners.forEach((fn) => fn(this));
    this.disposeListeners.clear();
  }
}

// three keeps rotation and quaternion in sync both ways; the globes only ever write rotation, so
// it writes through and is never read back.
class WriteThroughEuler extends Euler {
  constructor(owner) {
    super();
    this.owner = owner;
  }

  set(x, y, z) {
    super.set(x, y, z);
    this.owner.quaternion.setFromEuler(this);
    return this;
  }
}

let objectId = 0;

class Object3D {
  constructor() {
    this.id = objectId;
    objectId += 1;
    this.parent = null;
    this.children = [];
    this.up = new Vector3(0, 1, 0);
    this.position = new Vector3();
    this.quaternion = new Quaternion();
    this.rotation = new WriteThroughEuler(this);
    this.scale = new Vector3(1, 1, 1);
    this.matrix = new Matrix4();
    this.matrixWorld = new Matrix4();
    this.matrixAutoUpdate = true;
    this.matrixWorldNeedsUpdate = false;
    this.visible = true;
    this.renderOrder = 0;
    this.frustumCulled = true;
  }

  add(...objects) {
    objects.forEach((object) => {
      if (object === this) return;
      object.parent?.remove(object);
      object.parent = this;
      this.children.push(object);
    });
    return this;
  }

  remove(...objects) {
    objects.forEach((object) => {
      const i = this.children.indexOf(object);
      if (i === -1) return;
      object.parent = null;
      this.children.splice(i, 1);
    });
    return this;
  }

  removeFromParent() {
    this.parent?.remove(this);
    return this;
  }

  // Reparents while keeping the world transform.
  attach(object) {
    this.updateWorldMatrix(true, false);
    m1.copy(this.matrixWorld).invert();
    if (object.parent !== null) {
      object.parent.updateWorldMatrix(true, false);
      m1.multiply(object.parent.matrixWorld);
    }
    object.applyMatrix4(m1);
    this.add(object);
    object.updateWorldMatrix(false, true);
    return this;
  }

  applyMatrix4(matrix) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    this.matrix.premultiply(matrix);
    this.matrix.decompose(this.position, this.quaternion, this.scale);
  }

  rotateZ(angle) {
    q1.setFromAxisAngle(Z_AXIS, angle);
    this.quaternion.multiply(q1);
    return this;
  }

  // Parentless objects only (the globes' cameras).
  lookAt(x, y, z) {
    v2.set(x, y, z);
    this.updateWorldMatrix(true, false);
    v1.setFromMatrixPosition(this.matrixWorld);
    if (this.isCamera) m1.lookAt(v1, v2, this.up);
    else m1.lookAt(v2, v1, this.up);
    this.quaternion.setFromRotationMatrix(m1);
  }

  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale);
    this.matrixWorldNeedsUpdate = true;
  }

  updateMatrixWorld(force) {
    let forceChildren = force;
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) {
      if (this.parent === null) this.matrixWorld.copy(this.matrix);
      else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      this.matrixWorldNeedsUpdate = false;
      forceChildren = true;
    }
    for (let i = 0; i < this.children.length; i += 1) {
      this.children[i].updateMatrixWorld(forceChildren);
    }
  }

  updateWorldMatrix(updateParents, updateChildren) {
    if (updateParents && this.parent !== null) this.parent.updateWorldMatrix(true, false);
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.parent === null) this.matrixWorld.copy(this.matrix);
    else this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
    if (updateChildren) {
      this.children.forEach((child) => child.updateWorldMatrix(false, true));
    }
  }

  getWorldPosition(target) {
    this.updateWorldMatrix(true, false);
    return target.setFromMatrixPosition(this.matrixWorld);
  }

  getWorldQuaternion(target) {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(v1, target, v2);
    return target;
  }

  getWorldScale(target) {
    this.updateWorldMatrix(true, false);
    this.matrixWorld.decompose(v1, q1, target);
    return target;
  }

  traverseVisible(fn) {
    if (!this.visible) return;
    fn(this);
    for (let i = 0; i < this.children.length; i += 1) this.children[i].traverseVisible(fn);
  }
}
Object3D.prototype.isObject3D = true;

export class Group extends Object3D {}
Group.prototype.isGroup = true;

export class Scene extends Object3D {}
Scene.prototype.isScene = true;

export class Camera extends Object3D {
  constructor() {
    super();
    this.matrixWorldInverse = new Matrix4();
    this.projectionMatrix = new Matrix4();
    this.projectionMatrixInverse = new Matrix4();
  }

  updateMatrixWorld(force) {
    super.updateMatrixWorld(force);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }

  updateWorldMatrix(updateParents, updateChildren) {
    super.updateWorldMatrix(updateParents, updateChildren);
    this.matrixWorldInverse.copy(this.matrixWorld).invert();
  }
}
Camera.prototype.isCamera = true;

export class PerspectiveCamera extends Camera {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super();
    this.fov = fov;
    this.aspect = aspect;
    this.near = near;
    this.far = far;
    this.zoom = 1;
    this.view = null;
    this.updateProjectionMatrix();
  }

  // The view offset is a projection skew; see three's PerspectiveCamera.setViewOffset.
  setViewOffset(fullWidth, fullHeight, x, y, width, height) {
    this.aspect = fullWidth / fullHeight;
    this.view = {
      enabled: true, fullWidth, fullHeight, offsetX: x, offsetY: y, width, height,
    };
    this.updateProjectionMatrix();
  }

  clearViewOffset() {
    if (this.view !== null) this.view.enabled = false;
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix() {
    const { near, view } = this;
    let top = (near * Math.tan((Math.PI / 360) * this.fov)) / this.zoom;
    let height = 2 * top;
    let width = this.aspect * height;
    let left = -0.5 * width;
    if (view !== null && view.enabled) {
      left += (view.offsetX * width) / view.fullWidth;
      top -= (view.offsetY * height) / view.fullHeight;
      width *= view.width / view.fullWidth;
      height *= view.height / view.fullHeight;
    }
    this.projectionMatrix.makePerspective(left, left + width, top, top - height, near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}
PerspectiveCamera.prototype.isPerspectiveCamera = true;

export class OrthographicCamera extends Camera {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super();
    Object.assign(this, {
      left, right, top, bottom, near, far,
    });
    this.zoom = 1;
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix() {
    const dx = (this.right - this.left) / (2 * this.zoom);
    const dy = (this.top - this.bottom) / (2 * this.zoom);
    const cx = (this.right + this.left) / 2;
    const cy = (this.top + this.bottom) / 2;
    this.projectionMatrix.makeOrthographic(cx - dx, cx + dx, cy + dy, cy - dy, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}
OrthographicCamera.prototype.isOrthographicCamera = true;

export class BufferAttribute {
  constructor(array, itemSize, normalized = false) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
    this.normalized = normalized;
    this.version = 0;
  }

  set needsUpdate(value) {
    if (value === true) this.version += 1;
  }
}

let geometryId = 0;

export class BufferGeometry extends Disposable {
  constructor() {
    super();
    this.id = geometryId;
    geometryId += 1;
    this.attributes = {};
    this.index = null;
    this.boundingSphere = null;
    this.drawRange = { start: 0, count: Infinity };
  }

  setAttribute(name, attribute) {
    this.attributes[name] = attribute;
    return this;
  }

  getAttribute(name) { return this.attributes[name]; }

  setIndex(index) {
    if (!Array.isArray(index)) {
      this.index = index;
      return this;
    }
    const wide = index.some((i) => i > 65535);
    this.index = new BufferAttribute(new (wide ? Uint32Array : Uint16Array)(index), 1);
    return this;
  }

  // Centre of the position bounds, radius to the farthest vertex (as three).
  computeBoundingSphere() {
    const { array, itemSize, count } = this.attributes.position;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i += 1) {
      for (let k = 0; k < 3; k += 1) {
        const v = array[i * itemSize + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
    const center = new Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    let maxSq = 0;
    for (let i = 0; i < count; i += 1) {
      v1.set(array[i * itemSize], array[i * itemSize + 1], array[i * itemSize + 2]);
      maxSq = Math.max(maxSq, center.distanceToSquared(v1));
    }
    this.boundingSphere = { center, radius: Math.sqrt(maxSq) };
  }
}

export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super();
    const gridX = Math.floor(widthSegments);
    const gridY = Math.floor(heightSegments);
    const segW = width / gridX;
    const segH = height / gridY;
    const indices = [];
    const vertices = [];
    const normals = [];
    const uvs = [];
    for (let iy = 0; iy <= gridY; iy += 1) {
      const y = iy * segH - height / 2;
      for (let ix = 0; ix <= gridX; ix += 1) {
        vertices.push(ix * segW - width / 2, -y, 0);
        normals.push(0, 0, 1);
        uvs.push(ix / gridX, 1 - iy / gridY);
      }
    }
    for (let iy = 0; iy < gridY; iy += 1) {
      for (let ix = 0; ix < gridX; ix += 1) {
        const a = ix + (gridX + 1) * iy;
        const b = ix + (gridX + 1) * (iy + 1);
        const c = ix + 1 + (gridX + 1) * (iy + 1);
        const d = ix + 1 + (gridX + 1) * iy;
        indices.push(a, b, d, b, c, d);
      }
    }
    this.setIndex(indices);
    this.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  }
}

let materialId = 0;

export class ShaderMaterial extends Disposable {
  constructor({
    uniforms = {}, vertexShader, fragmentShader, side = FrontSide, transparent = false,
    depthTest = true, depthWrite = true, extensions = {},
  } = {}) {
    super();
    this.id = materialId;
    materialId += 1;
    Object.assign(this, {
      uniforms, vertexShader, fragmentShader, side, transparent, depthTest, depthWrite, extensions,
    });
    this.visible = true;
    this.opacity = 1;
  }

  // eslint-disable-next-line class-methods-use-this
  set needsUpdate(value) {
    // Shader source and state are read per draw, so there is nothing to invalidate.
  }
}
ShaderMaterial.prototype.isShaderMaterial = true;

let textureId = 0;

export class Texture extends Disposable {
  constructor(image = null) {
    super();
    this.id = textureId;
    textureId += 1;
    this.image = image;
    this.flipY = true;
    this.colorSpace = NoColorSpace;
    this.minFilter = LinearMipmapLinearFilter;
    this.magFilter = LinearFilter;
    this.generateMipmaps = true;
    this.premultiplyAlpha = false;
    this.version = 0;
    this.onUpdate = null;
  }

  set needsUpdate(value) {
    if (value === true) this.version += 1;
  }
}
Texture.prototype.isTexture = true;

export class CanvasTexture extends Texture {
  constructor(canvas) {
    super(canvas);
    this.needsUpdate = true;
  }
}
CanvasTexture.prototype.isCanvasTexture = true;

const localRay = new Ray();
const sphereCenter = new Vector3();
const inverseMatrix = new Matrix4();
const vA = new Vector3();
const vB = new Vector3();
const vC = new Vector3();
const uvA = new Vector2();
const uvB = new Vector2();
const uvC = new Vector2();
const hitLocal = new Vector3();

export class Mesh extends Object3D {
  constructor(geometry = new BufferGeometry(), material = undefined) {
    super();
    this.geometry = geometry;
    this.material = material;
  }

  raycast(raycaster, intersects) {
    const { geometry, material, matrixWorld } = this;
    if (material === undefined) return;
    if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
    sphereCenter.copy(geometry.boundingSphere.center).applyMatrix4(matrixWorld);
    const radius = geometry.boundingSphere.radius * matrixWorld.getMaxScaleOnAxis();
    const { ray } = raycaster;
    const inside = ray.origin.distanceToSquared(sphereCenter) <= radius * radius;
    if (!inside && !ray.hitsSphere(sphereCenter, radius)) return;

    inverseMatrix.copy(matrixWorld).invert();
    localRay.copy(ray).applyMatrix4(inverseMatrix);
    const { index, attributes: { position, uv } } = geometry;
    const start = Math.max(0, geometry.drawRange.start);
    const end = Math.min(index.count, geometry.drawRange.start + geometry.drawRange.count);
    for (let i = start; i < end; i += 3) {
      const a = index.array[i];
      const b = index.array[i + 1];
      const c = index.array[i + 2];
      vA.fromBufferAttribute(position, a);
      vB.fromBufferAttribute(position, b);
      vC.fromBufferAttribute(position, c);
      const hit = material.side === BackSide
        ? localRay.intersectTriangle(vC, vB, vA, true, hitLocal)
        : localRay.intersectTriangle(vA, vB, vC, material.side === FrontSide, hitLocal);
      if (hit !== null) {
        const point = hitLocal.clone().applyMatrix4(matrixWorld);
        const distance = ray.origin.distanceTo(point);
        if (distance >= raycaster.near && distance <= raycaster.far) {
          const intersection = { distance, point, object: this, faceIndex: Math.floor(i / 3) };
          if (uv) {
            uvA.fromBufferAttribute(uv, a);
            uvB.fromBufferAttribute(uv, b);
            uvC.fromBufferAttribute(uv, c);
            intersection.uv = interpolateUv(hitLocal, [vA, vB, vC], [uvA, uvB, uvC], new Vector2());
          }
          intersects.push(intersection);
        }
      }
    }
  }
}
Mesh.prototype.isMesh = true;

export class Points extends Object3D {
  constructor(geometry = new BufferGeometry(), material = undefined) {
    super();
    this.geometry = geometry;
    this.material = material;
  }
}
Points.prototype.isPoints = true;

function intersectObject(object, raycaster, intersects, recursive) {
  object.raycast?.(raycaster, intersects);
  if (recursive) {
    object.children.forEach((child) => intersectObject(child, raycaster, intersects, true));
  }
}

export class Raycaster {
  constructor() {
    this.ray = new Ray();
    this.near = 0;
    this.far = Infinity;
  }

  setFromCamera(coords, camera) {
    const { origin, direction } = this.ray;
    if (camera.isPerspectiveCamera) {
      origin.setFromMatrixPosition(camera.matrixWorld);
      direction.set(coords.x, coords.y, 0.5).unproject(camera).sub(origin).normalize();
    } else {
      origin.set(coords.x, coords.y, (camera.near + camera.far) / (camera.near - camera.far))
        .unproject(camera);
      direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
    }
  }

  intersectObject(object, recursive = true, intersects = []) {
    intersectObject(object, this, intersects, recursive);
    return intersects.sort((a, b) => a.distance - b.distance);
  }

  intersectObjects(objects, recursive = true, intersects = []) {
    objects.forEach((object) => intersectObject(object, this, intersects, recursive));
    return intersects.sort((a, b) => a.distance - b.distance);
  }
}
