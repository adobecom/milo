// Plain-array math for the globes: vectors [x, y, z], quaternions [x, y, z, w] and column-major
// 4×4 matrices. Matrices and vectors come from twgl's m4/v3; quaternions and the pose helpers are
// written out here with three.js r160's algorithms (MIT) so results match the three variant.
import { m4, v3 } from '../../deps/twgl-math.js';

// Double precision, as three.js uses (twgl defaults to Float32Array).
m4.setDefaultType(Array);
v3.setDefaultType(Array);

export { m4, v3 };

export const set2 = (out, x, y) => {
  out[0] = x;
  out[1] = y;
  return out;
};

export const set3 = (out, x, y, z) => {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
};

export const copy3 = (out, a) => set3(out, a[0], a[1], a[2]);

export const copy4 = (out, a) => {
  [out[0], out[1], out[2], out[3]] = a;
  return out;
};

export const lerp3 = (out, a, b, t) => set3(
  out,
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
);

export const quatIdentity = (out = []) => copy4(out, [0, 0, 0, 1]);

function quatSet(out, x, y, z, w) {
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = w;
  return out;
}

function quatNormalize(out, q) {
  const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
  if (l === 0) return quatIdentity(out);
  return quatSet(out, q[0] / l, q[1] / l, q[2] / l, q[3] / l);
}

// Euler angles in 'XYZ' order.
export function quatFromEuler(out, x, y, z) {
  const c1 = Math.cos(x / 2);
  const c2 = Math.cos(y / 2);
  const c3 = Math.cos(z / 2);
  const s1 = Math.sin(x / 2);
  const s2 = Math.sin(y / 2);
  const s3 = Math.sin(z / 2);
  return quatSet(
    out,
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  );
}

export function quatFromAxisAngle(out, axis, angle) {
  const s = Math.sin(angle / 2);
  return quatSet(out, axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2));
}

// out = a · b (b applied first).
export function quatMultiply(out, a, b) {
  const [ax, ay, az, aw] = a;
  const [bx, by, bz, bw] = b;
  return quatSet(
    out,
    ax * bw + aw * bx + ay * bz - az * by,
    ay * bw + aw * by + az * bx - ax * bz,
    az * bw + aw * bz + ax * by - ay * bx,
    aw * bw - ax * bx - ay * by - az * bz,
  );
}

export function quatSlerp(out, a, b, t) {
  if (t === 0) return copy4(out, a);
  if (t === 1) return copy4(out, b);
  const [x, y, z, w] = a;
  let cosHalf = w * b[3] + x * b[0] + y * b[1] + z * b[2];
  const sign = cosHalf < 0 ? -1 : 1;
  cosHalf *= sign;
  const bx = b[0] * sign;
  const by = b[1] * sign;
  const bz = b[2] * sign;
  const bw = b[3] * sign;
  if (cosHalf >= 1.0) return quatSet(out, x, y, z, w);
  const sqrSinHalf = 1.0 - cosHalf * cosHalf;
  if (sqrSinHalf <= Number.EPSILON) {
    const s = 1 - t;
    return quatNormalize(out, [s * x + t * bx, s * y + t * by, s * z + t * bz, s * w + t * bw]);
  }
  const sinHalf = Math.sqrt(sqrSinHalf);
  const half = Math.atan2(sinHalf, cosHalf);
  const ra = Math.sin((1 - t) * half) / sinHalf;
  const rb = Math.sin(t * half) / sinHalf;
  return quatSet(out, x * ra + bx * rb, y * ra + by * rb, z * ra + bz * rb, w * ra + bw * rb);
}

export function quatFromUnitVectors(out, from, to) {
  const r = v3.dot(from, to) + 1;
  if (r < Number.EPSILON) {
    if (Math.abs(from[0]) > Math.abs(from[2])) quatSet(out, -from[1], from[0], 0, 0);
    else quatSet(out, 0, -from[2], from[1], 0);
  } else {
    quatSet(
      out,
      from[1] * to[2] - from[2] * to[1],
      from[2] * to[0] - from[0] * to[2],
      from[0] * to[1] - from[1] * to[0],
      r,
    );
  }
  return quatNormalize(out, out);
}

// Upper 3×3 must be a pure rotation.
export function quatFromRotation(out, m) {
  const [m11, m21, m31, , m12, m22, m32, , m13, m23, m33] = m;
  const trace = m11 + m22 + m33;
  if (trace > 0) {
    const s = 0.5 / Math.sqrt(trace + 1.0);
    return quatSet(out, (m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
  }
  if (m11 > m22 && m11 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m11 - m22 - m33);
    return quatSet(out, 0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
  }
  if (m22 > m33) {
    const s = 2.0 * Math.sqrt(1.0 + m22 - m11 - m33);
    return quatSet(out, (m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
  }
  const s = 2.0 * Math.sqrt(1.0 + m33 - m11 - m22);
  return quatSet(out, (m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
}

// Rotates v by unit quaternion q.
export function applyQuat(out, v, q) {
  const [vx, vy, vz] = v;
  const [qx, qy, qz, qw] = q;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return set3(
    out,
    vx + qw * tx + qy * tz - qz * ty,
    vy + qw * ty + qz * tx - qx * tz,
    vz + qw * tz + qx * ty - qy * tx,
  );
}

function compose(out, pos, q, scale) {
  const [x, y, z, w] = q;
  const x2 = x + x;
  const y2 = y + y;
  const z2 = z + z;
  const xx = x * x2;
  const xy = x * y2;
  const xz = x * z2;
  const yy = y * y2;
  const yz = y * z2;
  const zz = z * z2;
  const wx = w * x2;
  const wy = w * y2;
  const wz = w * z2;
  const [sx, sy, sz] = scale;
  out[0] = (1 - (yy + zz)) * sx;
  out[1] = (xy + wz) * sx;
  out[2] = (xz - wy) * sx;
  out[3] = 0;
  out[4] = (xy - wz) * sy;
  out[5] = (1 - (xx + zz)) * sy;
  out[6] = (yz + wx) * sy;
  out[7] = 0;
  out[8] = (xz + wy) * sz;
  out[9] = (yz - wx) * sz;
  out[10] = (1 - (xx + yy)) * sz;
  out[11] = 0;
  [out[12], out[13], out[14]] = pos;
  out[15] = 1;
  return out;
}

const unscaled = [];

// twgl's m4 has no determinant; three's expansion.
export function determinant(te) {
  const [n11, n21, n31, n41, n12, n22, n32, n42, n13, n23, n33, n43, n14, n24, n34, n44] = te;
  return n41 * (n14 * n23 * n32 - n13 * n24 * n32 - n14 * n22 * n33
      + n12 * n24 * n33 + n13 * n22 * n34 - n12 * n23 * n34)
    + n42 * (n11 * n23 * n34 - n11 * n24 * n33 + n14 * n21 * n33
      - n13 * n21 * n34 + n13 * n24 * n31 - n14 * n23 * n31)
    + n43 * (n11 * n24 * n32 - n11 * n22 * n34 - n14 * n21 * n32
      + n12 * n21 * n34 + n14 * n22 * n31 - n12 * n24 * n31)
    + n44 * (-n13 * n22 * n31 - n11 * n23 * n32 + n11 * n22 * n33
      + n13 * n21 * n32 - n12 * n21 * n33 + n12 * n23 * n31);
}

// Matrix → pos/quat/scale, as three's Matrix4.decompose.
export function decompose(m, pos, q, scale) {
  const len = (i) => Math.sqrt(m[i] * m[i] + m[i + 1] * m[i + 1] + m[i + 2] * m[i + 2]);
  let sx = len(0);
  const sy = len(4);
  const sz = len(8);
  if (determinant(m) < 0) sx = -sx;
  set3(pos, m[12], m[13], m[14]);
  m4.copy(m, unscaled);
  [0, 1, 2].forEach((i) => {
    unscaled[i] /= sx;
    unscaled[4 + i] /= sy;
    unscaled[8 + i] /= sz;
  });
  quatFromRotation(q, unscaled);
  set3(scale, sx, sy, sz);
}

// A drawable's transform: local pose plus the world matrix it was last drawn with.
export function createNode(props = {}) {
  return {
    pos: [0, 0, 0],
    quat: [0, 0, 0, 1],
    scale: [1, 1, 1],
    world: m4.identity(),
    visible: true,
    order: 0,
    ...props,
  };
}

// world = parentWorld · local; returns the node.
export function updateWorld(node, parentWorld) {
  compose(node.world, node.pos, node.quat, node.scale);
  if (parentWorld) m4.multiply(parentWorld, node.world, node.world);
  return node;
}

// Cameras sit on the z axis looking down −z, so world is a translation and view its inverse.
export function createCamera(props) {
  return {
    pos: [0, 0, 0],
    viewOffsetY: 0,
    viewH: 1,
    proj: m4.identity(),
    projInv: m4.identity(),
    world: m4.identity(),
    view: m4.identity(),
    ...props,
  };
}

export function updateProjection(cam) {
  if (cam.ortho) {
    m4.ortho(cam.left, cam.right, cam.bottom, cam.top, cam.near, cam.far, cam.proj);
  } else {
    m4.perspective((cam.fov * Math.PI) / 180, cam.aspect, cam.near, cam.far, cam.proj);
    // three's setViewOffset(W, H, 0, -offY, W, H): a vertical projection skew.
    if (cam.viewOffsetY) cam.proj[9] = (2 * cam.viewOffsetY) / cam.viewH;
  }
  m4.inverse(cam.proj, cam.projInv);
  return cam;
}

export function setViewOffsetY(cam, offY, H) {
  cam.viewOffsetY = offY;
  cam.viewH = H;
  return updateProjection(cam);
}

export function updateView(cam) {
  m4.translation(cam.pos, cam.world);
  m4.inverse(cam.world, cam.view);
  return cam;
}

// three's Vector3.project: world → normalized device coordinates.
export function project(cam, v, out = []) {
  return m4.transformPoint(cam.proj, m4.transformPoint(cam.view, v, out), out);
}
