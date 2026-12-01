/* eslint-disable max-classes-per-file */
// three.js-compatible math for the subset the globes use. The algorithms are ported verbatim
// from three.js r160 (MIT, (c) 2010-2024 three.js authors) so results match bit for bit;
// the classes keep plain public fields instead of three's change callbacks.

export class Vector2 {
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  set(x, y) {
    this.x = x;
    this.y = y;
    return this;
  }

  copy(v) {
    this.x = v.x;
    this.y = v.y;
    return this;
  }

  clone() { return new Vector2(this.x, this.y); }

  addScaledVector(v, s) {
    this.x += v.x * s;
    this.y += v.y * s;
    return this;
  }

  fromBufferAttribute(attr, i) {
    this.x = attr.array[i * attr.itemSize];
    this.y = attr.array[i * attr.itemSize + 1];
    return this;
  }
}
Vector2.prototype.isVector2 = true;

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }

  setScalar(s) {
    this.x = s;
    this.y = s;
    this.z = s;
    return this;
  }

  copy(v) {
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    return this;
  }

  clone() { return new Vector3(this.x, this.y, this.z); }

  add(v) {
    this.x += v.x;
    this.y += v.y;
    this.z += v.z;
    return this;
  }

  sub(v) {
    this.x -= v.x;
    this.y -= v.y;
    this.z -= v.z;
    return this;
  }

  subVectors(a, b) {
    this.x = a.x - b.x;
    this.y = a.y - b.y;
    this.z = a.z - b.z;
    return this;
  }

  addScaledVector(v, s) {
    this.x += v.x * s;
    this.y += v.y * s;
    this.z += v.z * s;
    return this;
  }

  multiplyScalar(s) {
    this.x *= s;
    this.y *= s;
    this.z *= s;
    return this;
  }

  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }

  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }

  length() { return Math.sqrt(this.lengthSq()); }

  normalize() { return this.multiplyScalar(1 / (this.length() || 1)); }

  cross(v) { return this.crossVectors(this, v); }

  crossVectors(a, b) {
    const ax = a.x; const ay = a.y; const az = a.z;
    const bx = b.x; const by = b.y; const bz = b.z;
    this.x = ay * bz - az * by;
    this.y = az * bx - ax * bz;
    this.z = ax * by - ay * bx;
    return this;
  }

  distanceToSquared(v) {
    const dx = this.x - v.x; const dy = this.y - v.y; const dz = this.z - v.z;
    return dx * dx + dy * dy + dz * dz;
  }

  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }

  lerpVectors(a, b, t) {
    this.x = a.x + (b.x - a.x) * t;
    this.y = a.y + (b.y - a.y) * t;
    this.z = a.z + (b.z - a.z) * t;
    return this;
  }

  applyQuaternion(q) {
    const vx = this.x; const vy = this.y; const vz = this.z;
    const qx = q.x; const qy = q.y; const qz = q.z; const qw = q.w;
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    this.x = vx + qw * tx + qy * tz - qz * ty;
    this.y = vy + qw * ty + qz * tx - qx * tz;
    this.z = vz + qw * tz + qx * ty - qy * tx;
    return this;
  }

  applyMatrix4(m) {
    const { x, y, z } = this;
    const e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    this.x = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
    this.y = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
    this.z = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
    return this;
  }

  transformDirection(m) {
    const { x, y, z } = this;
    const e = m.elements;
    this.x = e[0] * x + e[4] * y + e[8] * z;
    this.y = e[1] * x + e[5] * y + e[9] * z;
    this.z = e[2] * x + e[6] * y + e[10] * z;
    return this.normalize();
  }

  project(camera) {
    return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  }

  unproject(camera) {
    return this.applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld);
  }

  setFromMatrixPosition(m) {
    const e = m.elements;
    return this.set(e[12], e[13], e[14]);
  }

  fromBufferAttribute(attr, i) {
    const o = i * attr.itemSize;
    this.x = attr.array[o];
    this.y = attr.array[o + 1];
    this.z = attr.array[o + 2];
    return this;
  }
}
Vector3.prototype.isVector3 = true;

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
  }

  set(x, y, z, w) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    return this;
  }

  identity() { return this.set(0, 0, 0, 1); }

  copy(q) { return this.set(q.x, q.y, q.z, q.w); }

  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }

  normalize() {
    let l = Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z + this.w * this.w);
    if (l === 0) return this.identity();
    l = 1 / l;
    return this.set(this.x * l, this.y * l, this.z * l, this.w * l);
  }

  // Only the 'XYZ' order is used by the globes.
  setFromEuler(euler) {
    const c1 = Math.cos(euler.x / 2);
    const c2 = Math.cos(euler.y / 2);
    const c3 = Math.cos(euler.z / 2);
    const s1 = Math.sin(euler.x / 2);
    const s2 = Math.sin(euler.y / 2);
    const s3 = Math.sin(euler.z / 2);
    return this.set(
      s1 * c2 * c3 + c1 * s2 * s3,
      c1 * s2 * c3 - s1 * c2 * s3,
      c1 * c2 * s3 + s1 * s2 * c3,
      c1 * c2 * c3 - s1 * s2 * s3,
    );
  }

  setFromAxisAngle(axis, angle) {
    const s = Math.sin(angle / 2);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(angle / 2));
  }

  setFromRotationMatrix(m) {
    const te = m.elements;
    const m11 = te[0]; const m12 = te[4]; const m13 = te[8];
    const m21 = te[1]; const m22 = te[5]; const m23 = te[9];
    const m31 = te[2]; const m32 = te[6]; const m33 = te[10];
    const trace = m11 + m22 + m33;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1.0);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    }
    if (m11 > m22 && m11 > m33) {
      const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    }
    if (m22 > m33) {
      const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    }
    const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
    return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }

  setFromUnitVectors(vFrom, vTo) {
    const r = vFrom.dot(vTo) + 1;
    if (r < Number.EPSILON) {
      if (Math.abs(vFrom.x) > Math.abs(vFrom.z)) this.set(-vFrom.y, vFrom.x, 0, 0);
      else this.set(0, -vFrom.z, vFrom.y, 0);
    } else {
      this.set(
        vFrom.y * vTo.z - vFrom.z * vTo.y,
        vFrom.z * vTo.x - vFrom.x * vTo.z,
        vFrom.x * vTo.y - vFrom.y * vTo.x,
        r,
      );
    }
    return this.normalize();
  }

  multiply(q) { return this.multiplyQuaternions(this, q); }

  premultiply(q) { return this.multiplyQuaternions(q, this); }

  multiplyQuaternions(a, b) {
    const qax = a.x; const qay = a.y; const qaz = a.z; const qaw = a.w;
    const qbx = b.x; const qby = b.y; const qbz = b.z; const qbw = b.w;
    return this.set(
      qax * qbw + qaw * qbx + qay * qbz - qaz * qby,
      qay * qbw + qaw * qby + qaz * qbx - qax * qbz,
      qaz * qbw + qaw * qbz + qax * qby - qay * qbx,
      qaw * qbw - qax * qbx - qay * qby - qaz * qbz,
    );
  }

  slerp(qb, t) {
    if (t === 0) return this;
    if (t === 1) return this.copy(qb);
    const { x, y, z, w } = this;
    let cosHalfTheta = w * qb.w + x * qb.x + y * qb.y + z * qb.z;
    if (cosHalfTheta < 0) {
      this.set(-qb.x, -qb.y, -qb.z, -qb.w);
      cosHalfTheta = -cosHalfTheta;
    } else {
      this.copy(qb);
    }
    if (cosHalfTheta >= 1.0) return this.set(x, y, z, w);
    const sqrSinHalfTheta = 1.0 - cosHalfTheta * cosHalfTheta;
    if (sqrSinHalfTheta <= Number.EPSILON) {
      const s = 1 - t;
      this.set(s * x + t * this.x, s * y + t * this.y, s * z + t * this.z, s * w + t * this.w);
      return this.normalize();
    }
    const sinHalfTheta = Math.sqrt(sqrSinHalfTheta);
    const halfTheta = Math.atan2(sinHalfTheta, cosHalfTheta);
    const ratioA = Math.sin((1 - t) * halfTheta) / sinHalfTheta;
    const ratioB = Math.sin(t * halfTheta) / sinHalfTheta;
    return this.set(
      x * ratioA + this.x * ratioB,
      y * ratioA + this.y * ratioB,
      z * ratioA + this.z * ratioB,
      w * ratioA + this.w * ratioB,
    );
  }

  slerpQuaternions(qa, qb, t) { return this.copy(qa).slerp(qb, t); }
}
Quaternion.prototype.isQuaternion = true;

// Plain angles; only the default 'XYZ' order is supported (Quaternion.setFromEuler).
export class Euler {
  constructor(x = 0, y = 0, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  set(x, y, z) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
}
Euler.prototype.isEuler = true;
Euler.prototype.order = 'XYZ';

const tmpV = new Vector3();
const tmpX = new Vector3();
const tmpY = new Vector3();
const tmpZ = new Vector3();

export class Matrix4 {
  constructor() {
    this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  }

  identity() {
    const te = this.elements;
    te.fill(0);
    te[0] = 1; te[5] = 1; te[10] = 1; te[15] = 1;
    return this;
  }

  copy(m) {
    const te = this.elements;
    const me = m.elements;
    for (let i = 0; i < 16; i += 1) te[i] = me[i];
    return this;
  }

  clone() { return new Matrix4().copy(this); }

  multiply(m) { return this.multiplyMatrices(this, m); }

  premultiply(m) { return this.multiplyMatrices(m, this); }

  multiplyMatrices(a, b) {
    const ae = a.elements; const be = b.elements; const te = this.elements;
    const a11 = ae[0]; const a12 = ae[4]; const a13 = ae[8]; const a14 = ae[12];
    const a21 = ae[1]; const a22 = ae[5]; const a23 = ae[9]; const a24 = ae[13];
    const a31 = ae[2]; const a32 = ae[6]; const a33 = ae[10]; const a34 = ae[14];
    const a41 = ae[3]; const a42 = ae[7]; const a43 = ae[11]; const a44 = ae[15];
    const b11 = be[0]; const b12 = be[4]; const b13 = be[8]; const b14 = be[12];
    const b21 = be[1]; const b22 = be[5]; const b23 = be[9]; const b24 = be[13];
    const b31 = be[2]; const b32 = be[6]; const b33 = be[10]; const b34 = be[14];
    const b41 = be[3]; const b42 = be[7]; const b43 = be[11]; const b44 = be[15];
    te[0] = a11 * b11 + a12 * b21 + a13 * b31 + a14 * b41;
    te[4] = a11 * b12 + a12 * b22 + a13 * b32 + a14 * b42;
    te[8] = a11 * b13 + a12 * b23 + a13 * b33 + a14 * b43;
    te[12] = a11 * b14 + a12 * b24 + a13 * b34 + a14 * b44;
    te[1] = a21 * b11 + a22 * b21 + a23 * b31 + a24 * b41;
    te[5] = a21 * b12 + a22 * b22 + a23 * b32 + a24 * b42;
    te[9] = a21 * b13 + a22 * b23 + a23 * b33 + a24 * b43;
    te[13] = a21 * b14 + a22 * b24 + a23 * b34 + a24 * b44;
    te[2] = a31 * b11 + a32 * b21 + a33 * b31 + a34 * b41;
    te[6] = a31 * b12 + a32 * b22 + a33 * b32 + a34 * b42;
    te[10] = a31 * b13 + a32 * b23 + a33 * b33 + a34 * b43;
    te[14] = a31 * b14 + a32 * b24 + a33 * b34 + a34 * b44;
    te[3] = a41 * b11 + a42 * b21 + a43 * b31 + a44 * b41;
    te[7] = a41 * b12 + a42 * b22 + a43 * b32 + a44 * b42;
    te[11] = a41 * b13 + a42 * b23 + a43 * b33 + a44 * b43;
    te[15] = a41 * b14 + a42 * b24 + a43 * b34 + a44 * b44;
    return this;
  }

  compose(position, quaternion, scale) {
    const te = this.elements;
    const { x, y, z, w } = quaternion;
    const x2 = x + x; const y2 = y + y; const z2 = z + z;
    const xx = x * x2; const xy = x * y2; const xz = x * z2;
    const yy = y * y2; const yz = y * z2; const zz = z * z2;
    const wx = w * x2; const wy = w * y2; const wz = w * z2;
    const sx = scale.x; const sy = scale.y; const sz = scale.z;
    te[0] = (1 - (yy + zz)) * sx;
    te[1] = (xy + wz) * sx;
    te[2] = (xz - wy) * sx;
    te[3] = 0;
    te[4] = (xy - wz) * sy;
    te[5] = (1 - (xx + zz)) * sy;
    te[6] = (yz + wx) * sy;
    te[7] = 0;
    te[8] = (xz + wy) * sz;
    te[9] = (yz - wx) * sz;
    te[10] = (1 - (xx + yy)) * sz;
    te[11] = 0;
    te[12] = position.x;
    te[13] = position.y;
    te[14] = position.z;
    te[15] = 1;
    return this;
  }

  decompose(position, quaternion, scale) {
    const te = this.elements;
    let sx = tmpV.set(te[0], te[1], te[2]).length();
    const sy = tmpV.set(te[4], te[5], te[6]).length();
    const sz = tmpV.set(te[8], te[9], te[10]).length();
    if (this.determinant() < 0) sx = -sx;
    position.set(te[12], te[13], te[14]);
    // eslint-disable-next-line no-use-before-define
    const unscaled = SCRATCH_M.copy(this);
    const me = unscaled.elements;
    const ix = 1 / sx; const iy = 1 / sy; const iz = 1 / sz;
    me[0] *= ix; me[1] *= ix; me[2] *= ix;
    me[4] *= iy; me[5] *= iy; me[6] *= iy;
    me[8] *= iz; me[9] *= iz; me[10] *= iz;
    quaternion.setFromRotationMatrix(unscaled);
    scale.set(sx, sy, sz);
    return this;
  }

  lookAt(eye, target, up) {
    const te = this.elements;
    tmpZ.subVectors(eye, target);
    if (tmpZ.lengthSq() === 0) tmpZ.z = 1;
    tmpZ.normalize();
    tmpX.crossVectors(up, tmpZ);
    if (tmpX.lengthSq() === 0) {
      if (Math.abs(up.z) === 1) tmpZ.x += 0.0001;
      else tmpZ.z += 0.0001;
      tmpZ.normalize();
      tmpX.crossVectors(up, tmpZ);
    }
    tmpX.normalize();
    tmpY.crossVectors(tmpZ, tmpX);
    te[0] = tmpX.x; te[4] = tmpY.x; te[8] = tmpZ.x;
    te[1] = tmpX.y; te[5] = tmpY.y; te[9] = tmpZ.y;
    te[2] = tmpX.z; te[6] = tmpY.z; te[10] = tmpZ.z;
    return this;
  }

  determinant() {
    const te = this.elements;
    const n11 = te[0]; const n12 = te[4]; const n13 = te[8]; const n14 = te[12];
    const n21 = te[1]; const n22 = te[5]; const n23 = te[9]; const n24 = te[13];
    const n31 = te[2]; const n32 = te[6]; const n33 = te[10]; const n34 = te[14];
    const n41 = te[3]; const n42 = te[7]; const n43 = te[11]; const n44 = te[15];
    return n41 * (n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33
        + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34)
      + n42 * (n11 * n23 * n34 - n11 * n24 * n33 + n14 * n21 * n33
        - n13 * n21 * n34 + n13 * n24 * n31 - n14 * n23 * n31)
      + n43 * (n11 * n24 * n32 - n11 * n22 * n34 - n14 * n21 * n32
        + n12 * n21 * n34 + n14 * n22 * n31 - n12 * n24 * n31)
      + n44 * (-n13 * n22 * n31 - n11 * n23 * n32 + n11 * n22 * n33
        + n13 * n21 * n32 - n12 * n21 * n33 + n12 * n23 * n31);
  }

  invert() {
    const te = this.elements;
    const n11 = te[0]; const n21 = te[1]; const n31 = te[2]; const n41 = te[3];
    const n12 = te[4]; const n22 = te[5]; const n32 = te[6]; const n42 = te[7];
    const n13 = te[8]; const n23 = te[9]; const n33 = te[10]; const n43 = te[11];
    const n14 = te[12]; const n24 = te[13]; const n34 = te[14]; const n44 = te[15];
    const t11 = n23 * n34 * n42 - n24 * n33 * n42 + n24 * n32 * n43 - n22 * n34 * n43
      - n23 * n32 * n44 + n22 * n33 * n44;
    const t12 = n14 * n33 * n42 - n13 * n34 * n42 - n14 * n32 * n43 + n12 * n34 * n43
      + n13 * n32 * n44 - n12 * n33 * n44;
    const t13 = n13 * n24 * n42 - n14 * n23 * n42 + n14 * n22 * n43 - n12 * n24 * n43
      - n13 * n22 * n44 + n12 * n23 * n44;
    const t14 = n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33 + n12 * n24 * n33
      + n13 * n22 * n34 - n12 * n23 * n34;
    const det = n11 * t11 + n21 * t12 + n31 * t13 + n41 * t14;
    if (det === 0) {
      te.fill(0);
      return this;
    }
    const d = 1 / det;
    te[0] = t11 * d;
    te[1] = (n24 * n33 * n41 - n23 * n34 * n41 - n24 * n31 * n43 + n21 * n34 * n43
      + n23 * n31 * n44 - n21 * n33 * n44) * d;
    te[2] = (n22 * n34 * n41 - n24 * n32 * n41 + n24 * n31 * n42 - n21 * n34 * n42
      - n22 * n31 * n44 + n21 * n32 * n44) * d;
    te[3] = (n23 * n32 * n41 - n22 * n33 * n41 - n23 * n31 * n42 + n21 * n33 * n42
      + n22 * n31 * n43 - n21 * n32 * n43) * d;
    te[4] = t12 * d;
    te[5] = (n13 * n34 * n41 - n14 * n33 * n41 + n14 * n31 * n43 - n11 * n34 * n43
      - n13 * n31 * n44 + n11 * n33 * n44) * d;
    te[6] = (n14 * n32 * n41 - n12 * n34 * n41 - n14 * n31 * n42 + n11 * n34 * n42
      + n12 * n31 * n44 - n11 * n32 * n44) * d;
    te[7] = (n12 * n33 * n41 - n13 * n32 * n41 + n13 * n31 * n42 - n11 * n33 * n42
      - n12 * n31 * n43 + n11 * n32 * n43) * d;
    te[8] = t13 * d;
    te[9] = (n14 * n23 * n41 - n13 * n24 * n41 - n14 * n21 * n43 + n11 * n24 * n43
      + n13 * n21 * n44 - n11 * n23 * n44) * d;
    te[10] = (n12 * n24 * n41 - n14 * n22 * n41 + n14 * n21 * n42 - n11 * n24 * n42
      - n12 * n21 * n44 + n11 * n22 * n44) * d;
    te[11] = (n13 * n22 * n41 - n12 * n23 * n41 - n13 * n21 * n42 + n11 * n23 * n42
      + n12 * n21 * n43 - n11 * n22 * n43) * d;
    te[12] = t14 * d;
    te[13] = (n13 * n24 * n31 - n14 * n23 * n31 + n14 * n21 * n33 - n11 * n24 * n33
      - n13 * n21 * n34 + n11 * n23 * n34) * d;
    te[14] = (n14 * n22 * n31 - n12 * n24 * n31 - n14 * n21 * n32 + n11 * n24 * n32
      + n12 * n21 * n34 - n11 * n22 * n34) * d;
    te[15] = (n12 * n23 * n31 - n13 * n22 * n31 + n13 * n21 * n32 - n11 * n23 * n32
      - n12 * n21 * n33 + n11 * n22 * n33) * d;
    return this;
  }

  getMaxScaleOnAxis() {
    const te = this.elements;
    const sx = te[0] * te[0] + te[1] * te[1] + te[2] * te[2];
    const sy = te[4] * te[4] + te[5] * te[5] + te[6] * te[6];
    const sz = te[8] * te[8] + te[9] * te[9] + te[10] * te[10];
    return Math.sqrt(Math.max(sx, sy, sz));
  }

  makePerspective(left, right, top, bottom, near, far) {
    const te = this.elements;
    te[0] = (2 * near) / (right - left);
    te[4] = 0;
    te[8] = (right + left) / (right - left);
    te[12] = 0;
    te[1] = 0;
    te[5] = (2 * near) / (top - bottom);
    te[9] = (top + bottom) / (top - bottom);
    te[13] = 0;
    te[2] = 0;
    te[6] = 0;
    te[10] = -(far + near) / (far - near);
    te[14] = (-2 * far * near) / (far - near);
    te[3] = 0;
    te[7] = 0;
    te[11] = -1;
    te[15] = 0;
    return this;
  }

  makeOrthographic(left, right, top, bottom, near, far) {
    const te = this.elements;
    const w = 1.0 / (right - left);
    const h = 1.0 / (top - bottom);
    const p = 1.0 / (far - near);
    te[0] = 2 * w; te[4] = 0; te[8] = 0; te[12] = -(right + left) * w;
    te[1] = 0; te[5] = 2 * h; te[9] = 0; te[13] = -(top + bottom) * h;
    te[2] = 0; te[6] = 0; te[10] = -2 * p; te[14] = -(far + near) * p;
    te[3] = 0; te[7] = 0; te[11] = 0; te[15] = 1;
    return this;
  }
}
const SCRATCH_M = new Matrix4();

const tmpEdge1 = new Vector3();
const tmpEdge2 = new Vector3();
const tmpNormal = new Vector3();
const tmpDiff = new Vector3();

export class Ray {
  constructor() {
    this.origin = new Vector3();
    this.direction = new Vector3(0, 0, -1);
  }

  copy(ray) {
    this.origin.copy(ray.origin);
    this.direction.copy(ray.direction);
    return this;
  }

  at(t, target) { return target.copy(this.origin).addScaledVector(this.direction, t); }

  applyMatrix4(m) {
    this.origin.applyMatrix4(m);
    this.direction.transformDirection(m);
    return this;
  }

  // three's `intersectSphere(sphere) !== null`: the sphere is hit at some t >= 0.
  hitsSphere(center, radius) {
    tmpV.subVectors(center, this.origin);
    const tca = tmpV.dot(this.direction);
    const d2 = tmpV.dot(tmpV) - tca * tca;
    const r2 = radius * radius;
    if (d2 > r2) return false;
    return tca + Math.sqrt(r2 - d2) >= 0;
  }

  intersectTriangle(a, b, c, backfaceCulling, target) {
    tmpEdge1.subVectors(b, a);
    tmpEdge2.subVectors(c, a);
    tmpNormal.crossVectors(tmpEdge1, tmpEdge2);
    let DdN = this.direction.dot(tmpNormal);
    let sign;
    if (DdN > 0) {
      if (backfaceCulling) return null;
      sign = 1;
    } else if (DdN < 0) {
      sign = -1;
      DdN = -DdN;
    } else {
      return null;
    }
    tmpDiff.subVectors(this.origin, a);
    const DdQxE2 = sign * this.direction.dot(tmpEdge2.crossVectors(tmpDiff, tmpEdge2));
    if (DdQxE2 < 0) return null;
    const DdE1xQ = sign * this.direction.dot(tmpEdge1.cross(tmpDiff));
    if (DdE1xQ < 0) return null;
    if (DdQxE2 + DdE1xQ > DdN) return null;
    const QdN = -sign * tmpDiff.dot(tmpNormal);
    if (QdN < 0) return null;
    return this.at(QdN / DdN, target);
  }
}

const bv0 = new Vector3();
const bv1 = new Vector3();
const bv2 = new Vector3();

// Triangle.getInterpolation for a Vector2 attribute (the hit uv).
export function interpolateUv(point, [a, b, c], [uvA, uvB, uvC], target) {
  bv0.subVectors(c, a);
  bv1.subVectors(b, a);
  bv2.subVectors(point, a);
  const dot00 = bv0.dot(bv0);
  const dot01 = bv0.dot(bv1);
  const dot02 = bv0.dot(bv2);
  const dot11 = bv1.dot(bv1);
  const dot12 = bv1.dot(bv2);
  const denom = dot00 * dot11 - dot01 * dot01;
  if (denom === 0) return target.set(0, 0);
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return target.set(0, 0)
    .addScaledVector(uvA, 1 - u - v)
    .addScaledVector(uvB, v)
    .addScaledVector(uvC, u);
}
