import {
  CAM_FOV, CARD_ASPECT, COLUMN_EPS, GLOBE_SEED, MAX_VEL, TAN_HALF_FOV, WORLD_UP, YAW_ONLY_GEOMETRY,
  camZAtT, capDpr, clamp, clamp01, coverFit, cssNumber, createDisposer, cylinderMasonryLayout,
  decayToZero, dropTravel, easeInOutCubic, easeOutCubic, fibSpherePos, lerpN, logGlobe, planeAspect,
  prefersReducedMotion, resolveBP, seededRandom, smoothstep01, sphereCardScale, stopInertia,
  tAtCamZ, usesCylinderGeometry, wrapAngle,
} from './core.js';
import {
  createCardMaterial, createClickDragTexture, createPlaceholderTexture, createTextMaterial,
  loadCardTextures, loadHintFont, loadModalTexture,
} from './gl.js';
import { createMesh, createRenderer, disposeGeometry, disposeTexture, planeGeometry } from './draw.js';
import {
  applyQuat, copy3, copy4, createCamera, createNode, lerp3, m4, project, quatFromAxisAngle,
  quatFromEuler, quatFromRotation, quatFromUnitVectors, quatIdentity, quatMultiply, quatSlerp,
  set2, set3, setViewOffsetY, updateProjection, updateView, updateWorld,
} from './math.js';
import createGlobeModal from './modal.js';
import createInteraction, { createCursor, createGalleryA11y, createGlobeControls } from './interaction.js';
import { loadGlobeStyles, onRemoved, scatterCards } from './authoring.js';
import { createPullQuote } from './quote-particles.js';

const Z_UNIT = [0, 0, 1];

const LENIS_TRUST_PX = 2;
const SCROLL_LAG_PX = 8;
const SCROLL_JUMP_PX = 100;

// Rates are per 60fps frame; scale them by frame.dtScale at the use site.
const DRAG_FRICTION = 0.94;
const DRAG_CATCHUP = 0.5;
const AUTO_ROT_SPEED = 0.0005;
const KEY_PITCH_CAP = (85 * Math.PI) / 180;
const RESTING_PITCH = Math.PI / 3;
const PITCH_RELAX = 0.85;
const KEY_BROWSE_FRAMES = 90;
const KEY_MODAL_FRAMES = 20;
const ROTATE_STEP_FRAMES = 34;
const ROTATE_DEADZONE = 0.15;

const SPHERE_DRAG_WARP_BASELINE = 0.05;
const SPHERE_DRAG_WARP_VEL = 3.5;
const SPHERE_DRAG_WARP_MAX = 0.25;
const SPHERE_DRAG_WARP_EASE = 0.20;

const SCROLL_VEL_MAX = 18;
const HOVER_CA = 0.0125;
const SPHERE_DRAG_CA_MUL = 0.2;

const HOVER_WARP = 0.4;
export const HOVER_SCALE = 0.25;
const HOVER_RATE = 0.15;

const REVEAL_RATE = 0.06;
const MASONRY_MORPH_RATE = 0.05;

const FACING_EDGE_ON_BAND = 0.25;
const DRAG_FLIP_MAX_CAM_FRAC = 0.95;

const CARD_ORDER_STEPS = 1000;
export const CARD_ORDER_BASE = -(CARD_ORDER_STEPS + 8);
const HOVER_ORDER_STEPS = 7;
const TEXT_ORDER = CARD_ORDER_BASE - CARD_ORDER_STEPS - 8;

const TEXT_REBUILD_DEBOUNCE_MS = 150;
const TEXT_BEHIND_GAP = 15;
const TEXT_WARP_ENTER_MAX = 4.50;
const TEXT_OPACITY_PEAK = 0.15;
const TEXT_OPACITY_RESTING = 0.06;
const TEXT_WARP_OVERFLOW = 0.6;
const TEXT_CA_WARP_MUL = 0.75;
const HINT_EXIT_RATE = 0.007;

// Card caps are on texture HEIGHT; modal caps are on the longest side.
const BAND_RENDER = {
  sm: { CARD_TEX: 384, MODAL_TEX: 1024, ANTIALIAS: false, CA_MOTION_CAP: 0.01 },
  md: { CARD_TEX: 768, MODAL_TEX: 2048, ANTIALIAS: true, CA_MOTION_CAP: 0.03 },
};

// Shared by every globe block; a block's own breakpoint config overrides them.
const BAND_DEFAULTS = {
  sm: {
    NEAR_FADE_START: 2.0,
    NEAR_FADE_END: 1.5,
    CARD_ROLL_JITTER: 0.18,
    CYL_COLS_FIT: 0.65,
    DRAG_GEARING: 0.53, // fraction of 1:1 surface tracking
  },
  md: {
    NEAR_FADE_START: 2.0,
    NEAR_FADE_END: 1.6,
    CARD_ROLL_JITTER: 0.5, // per-card random roll: ±half this, in radians
    DRAG_GEARING: 0.6,
  },
};

const RM_GLOBE_SCALE_MD = 0.9; // sm stays at 1

const CANVAS_HIDE_MARGIN_T = 0.05;

export function createScrollReader() {
  let smoothY = window.scrollY;

  function deQuantize(y) {
    const err = y - smoothY;
    const mag = Math.abs(err);
    smoothY = mag > SCROLL_JUMP_PX ? y : smoothY + err * (mag / (mag + SCROLL_LAG_PX));
    return smoothY;
  }

  return function readScrollY() {
    const domY = window.scrollY;
    if (!window.lenis?.isSmooth) return deQuantize(domY);
    const lenisY = window.lenis.animatedScroll;
    const trusted = Number.isFinite(lenisY) && Math.abs(lenisY - domY) <= LENIS_TRUST_PX;
    if (!trusted) return deQuantize(domY);
    smoothY = lenisY;
    return lenisY;
  };
}

export function createOrientationState() {
  return {
    // x = pitch, y = yaw, z = keyboard-uprighting roll.
    orient: { x: 0, y: 0, z: 0 },
    // pendingX/Y: exact unapplied travel (rad). velX/Y: smoothed velocity per 60fps frame.
    drag: { isDragging: false, velX: 0, velY: 0, pendingX: 0, pendingY: 0 },
    nudge: {
      active: false,
      kind: '', // 'browse' | 'modal' | 'rotate' — who armed it; see the browse-exit edge + rotateStep
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      startX: 0,
      startY: 0,
      startZ: 0,
      frame: 0,
      frames: 0,
    },
    pitchReleaseCap: RESTING_PITCH,
    warp: 0,
    wasBrowsing: false,
    inside: false,
  };
}

const isRotated = ({ x, y, z }) => x !== 0 || y !== 0 || z !== 0;

// Does NOT touch drag velocity or warp.
function resetOrient(state) {
  state.orient.x = 0;
  state.orient.y = 0;
  state.orient.z = 0;
  state.pitchReleaseCap = RESTING_PITCH;
  state.nudge.active = false;
}

// One frame of sphere rotation. Mutates state in place; no THREE, no DOM. Returns whether the
// orientation is non-identity, so callers can skip the rotation math when upright.
export function stepOrientation(state, {
  dtScale, interactive, orientReset, frozen, browsing, spinEnabled, quoteOwnsCards, restK,
}) {
  const { orient, drag, nudge } = state;

  // Cancel browse's own tween so it stops fighting resumed auto-spin. A rotate press collapses
  // browse (focusout) in the same turn it arms its nudge — don't eat that.
  if (state.wasBrowsing && !browsing && nudge.kind === 'browse') nudge.active = false;
  state.wasBrowsing = browsing;

  if (quoteOwnsCards) {
    dropTravel(drag);
    nudge.active = false;
    state.warp = 0;
    return isRotated(orient);
  }

  if (nudge.active) {
    nudge.frame += dtScale;
    const e = easeInOutCubic(Math.min(1, nudge.frame / nudge.frames));
    orient.y = lerpN(nudge.startY, nudge.targetY, e);
    orient.x = lerpN(nudge.startX, nudge.targetX, e);
    orient.z = lerpN(nudge.startZ, nudge.targetZ, e);
    if (e >= 1) nudge.active = false;
  }
  // frozen (modal open): holds its rotation. !interactive (still folding): no new drag and no
  // auto-spin, but inertia keeps coasting.
  // Consume the banked travel; anything but held-and-live drops it (no pooling on resume).
  const holding = drag.isDragging && !frozen && interactive;
  let stepX = 0;
  let stepY = 0;
  if (holding) {
    // Jerk limiter: under one frame's rotation passes through exactly; past it the step is
    // capped then eased and the rest stays banked.
    const maxStep = MAX_VEL * dtScale;
    const catchup = 1 - (1 - DRAG_CATCHUP) ** dtScale;
    const limit = (v) => (Math.abs(v) <= maxStep ? v : clamp(v * catchup, -maxStep, maxStep));
    stepX = limit(drag.pendingX);
    stepY = limit(drag.pendingY);
    drag.pendingX -= stepX;
    drag.pendingY -= stepY;
  } else {
    drag.pendingX = 0;
    drag.pendingY = 0;
  }
  if (!frozen) {
    // Inside the globe the far wall moves opposite, so negate to track the visible surface.
    const dragDir = state.inside ? -1 : 1;
    if (drag.isDragging) {
      orient.y += stepX * dragDir;
      orient.x += stepY * dragDir;
      if (!interactive) stopInertia(drag);
    } else {
      const friction = DRAG_FRICTION ** dtScale;
      drag.velX *= friction;
      drag.velY *= friction;
      // Ambient spin stays OUT of velX (a bias in it decays asymmetrically by direction).
      const spin = interactive && spinEnabled && !browsing ? AUTO_ROT_SPEED : 0;
      orient.y += (drag.velX + spin) * dtScale * dragDir;
      orient.x += drag.velY * dtScale * dragDir;
    }
    if (browsing) {
      orient.x = clamp(orient.x, -KEY_PITCH_CAP, KEY_PITCH_CAP);
      state.pitchReleaseCap = Math.max(RESTING_PITCH, Math.abs(orient.x));
    } else {
      orient.x = clamp(orient.x, -state.pitchReleaseCap, state.pitchReleaseCap);
      const relax = PITCH_RELAX ** dtScale;
      const extraPitch = state.pitchReleaseCap - RESTING_PITCH;
      state.pitchReleaseCap = RESTING_PITCH + decayToZero(extraPitch, relax);
      orient.z = decayToZero(orient.z, relax);
    }
  }

  let warpTarget = 0;
  if (!frozen && interactive) {
    const dragSpeed = Math.hypot(drag.velX, drag.velY);
    const baseline = drag.isDragging ? SPHERE_DRAG_WARP_BASELINE : 0;
    warpTarget = Math.min(SPHERE_DRAG_WARP_MAX, baseline + dragSpeed * SPHERE_DRAG_WARP_VEL);
  }
  state.warp += (warpTarget * restK - state.warp) * (1 - (1 - SPHERE_DRAG_WARP_EASE) ** dtScale);
  state.warp = Math.min(state.warp, SPHERE_DRAG_WARP_MAX * restK);
  if (Math.abs(state.warp) < 0.001) state.warp = 0;

  // Full reset only at the very top — a dip mid-scroll keeps orientation and inertia.
  if (orientReset) {
    resetOrient(state);
    stopInertia(drag);
  }

  return isRotated(orient);
}

// Euler order 'XYZ' is load-bearing.
function createOrientation(ctx) {
  const state = createOrientationState();
  const { orient, drag, nudge } = state;
  const rotQuat = quatIdentity();
  const screenRollQuat = quatIdentity();
  const targetQuat = quatIdentity();
  const cardUp = [0, 0, 0];

  function refreshQuat() {
    quatFromEuler(rotQuat, orient.x, orient.y, 0);
    if (orient.z !== 0) {
      quatFromAxisAngle(screenRollQuat, Z_UNIT, orient.z);
      quatMultiply(rotQuat, screenRollQuat, rotQuat);
    }
  }

  // Shortest signed yaw bringing a slot front-centre. Scale-invariant, so on the barrel it
  // depends only on the column — rotateStep relies on that.
  function yawDeltaToCenter(spherePos, fromYaw = orient.y, inside = state.inside) {
    const cy = Math.cos(fromYaw);
    const sy = Math.sin(fromYaw);
    const [sx, , sz] = spherePos;
    const px = sx * cy + sz * sy;
    const pz = -sx * sy + sz * cy;
    return wrapAngle(-Math.atan2(px, pz) + (inside ? Math.PI : 0));
  }

  function cardCenterYawPitch(idx, pitchCap, yawOnly, inside = state.inside) {
    const { spherePos } = ctx.cards[idx];
    const targetYaw = orient.y + yawDeltaToCenter(spherePos, orient.y, inside);
    if (yawOnly) return { targetYaw, targetPitch: orient.x };
    const h = Math.hypot(spherePos[0], spherePos[2]);
    const pitchMag = Math.atan2(spherePos[1], h);
    const targetPitch = clamp(inside ? -pitchMag : pitchMag, -pitchCap, pitchCap);
    return { targetYaw, targetPitch };
  }

  function armNudge(kind, frames, targetX, targetY, targetZ) {
    nudge.targetX = targetX;
    nudge.targetY = targetY;
    nudge.targetZ = targetZ;
    nudge.startX = orient.x;
    nudge.startY = orient.y;
    nudge.startZ = orient.z;
    nudge.frames = frames;
    nudge.frame = ctx.reducedMotion ? frames : 0;
    nudge.kind = kind;
    nudge.active = true;
  }

  function centerModalCard(idx) {
    const { targetYaw, targetPitch } = cardCenterYawPitch(idx, RESTING_PITCH, ctx.bp.CYLINDER);
    armNudge('modal', KEY_MODAL_FRAMES, targetPitch, targetYaw, orient.z);
  }

  // Ease to the next column BOUNDARY (never `y += pitch`); dir −1 = surface travels screen-left.
  function rotateStep(dir) {
    // Measure from where the last press is HEADED, so taps queue instead of re-targeting.
    const from = nudge.active && nudge.kind === 'rotate' ? nudge.targetY : orient.y;
    const deltas = [];
    ctx.cards.forEach((card) => {
      // Mid-morph spherePos has no column structure yet — read the target.
      const slot = card.morph?.posTo ?? card.spherePos;
      const d = yawDeltaToCenter(slot, from);
      if (!deltas.some((seen) => Math.abs(seen - d) < COLUMN_EPS)) deltas.push(d);
    });
    if (!deltas.length) return;
    const deadzone = ((2 * Math.PI) / deltas.length) * ROTATE_DEADZONE;
    const ahead = deltas.filter((d) => d * (state.inside ? -dir : dir) > deadzone);
    if (!ahead.length) return;
    const delta = ahead.reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b));
    armNudge('rotate', ROTATE_STEP_FRAMES, orient.x, from + delta, orient.z);
    stopInertia(drag);
  }

  // snapPending: focus is about to scroll to the formed position, where the camera is outside.
  function centerCardOnScreen(idx, snapPending = false) {
    const card = ctx.cards[idx];
    const inside = !snapPending && state.inside;
    const yawOnly = ctx.bp.CYLINDER;
    const { targetYaw, targetPitch } = cardCenterYawPitch(idx, KEY_PITCH_CAP, yawOnly, inside);
    quatFromEuler(targetQuat, targetPitch, targetYaw, 0);
    quatMultiply(targetQuat, targetQuat, card.sphereQuat);
    applyQuat(cardUp, [0, 1, 0], targetQuat);
    const rollTarget = Math.atan2(cardUp[0], cardUp[1]);
    const dRoll = wrapAngle(rollTarget - orient.z);
    armNudge('browse', KEY_BROWSE_FRAMES, targetPitch, targetYaw, orient.z + dRoll);
    stopInertia(drag);
  }

  return {
    drag,
    rotQuat,
    isRotated: () => isRotated(orient),
    refreshQuat,
    setInside(inside) { state.inside = inside; },
    warp: () => state.warp,
    centerModalCard,
    rotateStep,
    centerCardOnScreen,
    dropTravel: () => dropTravel(drag),
    update(input) {
      const active = stepOrientation(state, input);
      refreshQuat();
      return active;
    },
    reset() {
      resetOrient(state);
      state.warp = 0;
      state.wasBrowsing = false;
      state.inside = false;
      drag.isDragging = false;
      dropTravel(drag);
    },
  };
}

// lookAt target is INSIDE the surface so local +Z points out.
const facingOut = (pos, inward) => quatFromRotation([], m4.lookAt(pos, inward, WORLD_UP));

function sphereSlots(bp, count) {
  const rollRandom = seededRandom(GLOBE_SEED);
  const center = [0, 0, 0];
  const { SPHERE_R, CARD_ROLL_JITTER, CARD_H_SPHERE } = bp;
  return Array.from({ length: count }, (unused, k) => fibSpherePos(k, count, SPHERE_R))
    .sort((a, b) => a[2] - b[2])
    .map((pos) => {
      const roll = quatFromAxisAngle([], Z_UNIT, (rollRandom() - 0.5) * CARD_ROLL_JITTER);
      const facing = facingOut(pos, center);
      const quat = quatMultiply(facing, facing, roll);
      return { pos, quat, sX: 1, sY: 1, worldH: CARD_H_SPHERE };
    });
}

function barrelSlots(bp, aspects) {
  return cylinderMasonryLayout({
    aspects,
    radius: bp.SPHERE_R,
    frustumH: bp.CYL_FRUSTUM_H,
    colsFit: bp.CYL_COLS_FIT,
    colGapRatio: bp.CYL_COL_GAP_RATIO,
    rowGapRatio: bp.CYL_ROW_GAP_RATIO,
    aspectCap: bp.CYL_ASPECT_CAP,
    bulge: bp.CYL_BULGE,
  }).map((mas) => ({
    pos: mas.pos,
    quat: facingOut(mas.pos, mas.pos.map((p, k) => p - mas.normal[k])),
    sX: mas.w / bp.CARD_W_SPHERE,
    sY: mas.h / bp.CARD_H_SPHERE,
    worldH: mas.h,
  }));
}

function createCardField({ ctx, frame, orientation, pullQuote, easePow }) {
  const { drag, rotQuat } = orientation;
  const masonryMorph = { active: false, t: 0 };
  let fadeRefH = 0; // wall-wide card height the near-camera fade bands off; recomputeDragFlip
  let dragFlipZ = 0; // camera z at which drag inverts; set once cards are built
  let pqAppearT = 1; // scrollT the last card leaves the screen at; see publishCue

  const cardNormal = [0, 0, 0];
  const facingTarget = [0, 0, 0];
  const facingAlign = quatIdentity();
  const facingPartial = quatIdentity();
  const IDENTITY_QUAT = quatIdentity();
  const tmpVec3 = [0, 0, 0];
  const uvScratch = {};

  // Depth (world units, from the camera) at which a card has faded out completely. placeSphereCard
  // owns the rule; dragFlipZ and the pull-quote cue are both anchored to it. NOTE: those two apply
  // the sphere group's scale differently — see the call sites.
  const cardVanishDepth = () => ctx.bp.NEAR_FADE_END * fadeRefH;

  // The cue is where the last card leaves the SCREEN, not where the camera clears the shell:
  // placeSphereCard hides a card bp.NEAR_FADE_END card-heights out, and the deepest card centre
  // sits at -SPHERE_R under any rotation. fadeRefH 0 falls back to -SPHERE_R, which errs late.
  function publishCue() {
    const { bp } = ctx;
    const clearZ = -bp.SPHERE_R + cardVanishDepth();
    pqAppearT = tAtCamZ(clearZ, bp.CAM_Z_SPHERE, bp.CAM_Z_END, easePow);
    pullQuote.setCue(pqAppearT);
  }

  // Camera z below which drag inverts, anchored to where cards VANISH. Sole writer of fadeRefH.
  // Rerun once textures land (sphereWorldH starts as a placeholder).
  function recomputeDragFlip() {
    const { cards } = ctx;
    const groupScale = ctx.sphereGroup.scale[0];
    const maxRadial = cards.reduce(
      (m, c) => Math.max(m, Math.hypot(c.spherePos[0], c.spherePos[2])),
      0,
    ) * groupScale;
    fadeRefH = cards.reduce((s, c) => s + c.sphereWorldH, 0) / cards.length;
    dragFlipZ = Math.min(
      maxRadial + cardVanishDepth() * groupScale,
      ctx.bp.CAM_Z_SPHERE * DRAG_FLIP_MAX_CAM_FRAC,
    );
    publishCue();
  }

  function updateCardSphereSizing(card, srcAspect) {
    const { sX, sY } = sphereCardScale(srcAspect);
    card.sphereScaleSX = sX;
    card.sphereScaleSY = sY;
    card.sphereWorldH = ctx.bp.CARD_H_SPHERE * sY;
  }

  function resolveMasonryLayout() {
    const { cards } = ctx;
    const slots = barrelSlots(ctx.bp, cards.map((card) => card.srcAspect));
    cards.forEach((card, i) => {
      const slot = slots[i];
      card.morph = {
        posFrom: [...card.spherePos],
        posTo: slot.pos,
        quatFrom: [...card.sphereQuat],
        quatTo: slot.quat,
        ssxFrom: card.sphereScaleSX,
        ssxTo: slot.sX,
        ssyFrom: card.sphereScaleSY,
        ssyTo: slot.sY,
        swhFrom: card.sphereWorldH,
        swhTo: slot.worldH,
      };
    });
    masonryMorph.active = true;
    masonryMorph.t = 0;
  }

  // Tilts limb cards toward the camera; MUTATES the quat in place. Target is sign(n.z) × view
  // dir so back cards keep facing away.
  function applySphereFacing(quat, amount = 1) {
    let k = ctx.bp.CARD_FACE_CAMERA * amount;
    if (!k) return;
    applyQuat(cardNormal, Z_UNIT, quat);
    // Fade out around edge-on, else the target's sign flip teleports the card.
    const edgeOnT = Math.min(1, Math.abs(cardNormal[2]) / FACING_EDGE_ON_BAND);
    k *= smoothstep01(edgeOnT);
    if (k < 1e-6) return;
    set3(facingTarget, 0, 0, cardNormal[2] < 0 ? -1 : 1);
    quatFromUnitVectors(facingAlign, cardNormal, facingTarget);
    quatSlerp(facingPartial, IDENTITY_QUAT, facingAlign, k);
    quatMultiply(quat, facingPartial, quat);
  }

  const applyCardFacing = (mesh, amount = 1) => applySphereFacing(mesh.quat, amount);

  function slotPose(card, rotated, pos, quat) {
    copy3(pos, card.spherePos);
    copy4(quat, card.sphereQuat);
    if (!rotated) return;
    applyQuat(pos, pos, rotQuat);
    quatMultiply(quat, rotQuat, quat);
  }

  // Sphere slot with the live drag rotation baked in, so a reparent can't flash it unrotated.
  function snapCardToSphereSlot(card) {
    const rotated = orientation.isRotated();
    if (rotated) orientation.refreshQuat();
    slotPose(card, rotated, card.mesh.pos, card.mesh.quat);
    applyCardFacing(card.mesh); // match placeSphereCard's tilt (else a one-frame flash)
    set3(card.mesh.scale, card.sphereScaleSX, card.sphereScaleSY, 1);
    card.hoverTarget = 0;
    card.hoverT = 0;
  }

  function applyMotionCA(mesh, dx, dy, ampOverride) {
    const { bp } = ctx;
    const s = bp.CA_MOTION_CAP;
    const sX = Math.max(mesh.scale[0], 0.01);
    const sY = Math.max(mesh.scale[1], 0.01);
    const dt = frame.dtScale;
    const uvDX = dx / (bp.CARD_W_SPHERE * sX * dt);
    const uvDY = dy / (bp.CARD_H_SPHERE * sY * dt);
    const dragSpeed = Math.hypot(drag.velX, drag.velY);
    const ampRaw = Math.min(1.0, Math.max(frame.scrollVel / SCROLL_VEL_MAX, dragSpeed / MAX_VEL));
    const amp = ampOverride ?? Math.sqrt(ampRaw);
    const { uRepeat, uMotionDir } = mesh.material.uniforms;
    const mx = clamp(uvDX * amp, -s, s) * uRepeat[0];
    const my = clamp(uvDY * amp, -s, s) * uRepeat[1];
    set2(uMotionDir, mx, my);
  }

  function applyCardFit(mesh, card, fixedAspect) {
    const aspect = fixedAspect ?? planeAspect(mesh.scale);
    const uv = coverFit(card.srcAspect, aspect, uvScratch);
    const u = mesh.material.uniforms;
    set2(u.uRepeat, uv.rx, uv.ry);
    set2(u.uOffset, uv.ox, uv.oy);
    u.uAspect = aspect;
  }

  function advanceCard(card, dtScale) {
    if (card.hasTexture) card.revealT = Math.min(1, card.revealT + REVEAL_RATE * dtScale);
    if (masonryMorph.active && card.morph) {
      const e = easeInOutCubic(masonryMorph.t);
      const mo = card.morph;
      lerp3(card.spherePos, mo.posFrom, mo.posTo, e);
      quatSlerp(card.sphereQuat, mo.quatFrom, mo.quatTo, e);
      card.sphereScaleSX = lerpN(mo.ssxFrom, mo.ssxTo, e);
      card.sphereScaleSY = lerpN(mo.ssyFrom, mo.ssyTo, e);
      card.sphereWorldH = lerpN(mo.swhFrom, mo.swhTo, e);
    }
  }

  // Gates on the GLOBAL live predicate, not per-card progress. Must match interaction.js:
  // hoverTarget is only rewritten on pointermove, so a pointer parked over a card while the page
  // scrolls past the cue would otherwise hold its hover.
  function updateCardHover(card, { dtScale, scrollT }, live) {
    if (!live || ctx.reducedMotion) card.hoverTarget = 0;
    card.hoverT += (card.hoverTarget - card.hoverT) * (1 - (1 - HOVER_RATE) ** dtScale);
    card.hoverT = Math.min(card.hoverT, pullQuote.handoffEase(scrollT));
  }

  // Applied per card, not in placeSphereCard: the hover gate is global but sphere placement can be
  // per-card, so a card still folding at 0.999 would raise hoverT and render nothing.
  function applyCardCA(card, mesh, baseCA = 0) {
    const { uniforms } = mesh.material;
    uniforms.uCA = baseCA + card.hoverT * HOVER_CA + orientation.warp() * SPHERE_DRAG_CA_MUL;
    uniforms.uWarp = card.hoverT * HOVER_WARP;
    if (card.hoverT > 0.01) set2(uniforms.uHoverPos, card.hoverUV[0], card.hoverUV[1]);
    else set2(uniforms.uHoverPos, 0.5, 0.5);
  }

  function placeSphereCard(card, mesh, { sphereRotActive, sphGroupZ }) {
    const { bp } = ctx;
    const hs = 1 + card.hoverT * HOVER_SCALE;
    slotPose(card, sphereRotActive, mesh.pos, mesh.quat);
    const depth = ctx.camera.pos[2] - (sphGroupZ + mesh.pos[2]);
    const fadeEnd = cardVanishDepth();
    const fadeStart = bp.NEAR_FADE_START * fadeRefH;
    const proxFade = pullQuote.isOn() && mesh.pos[2] < 0
      ? 1
      : clamp01((depth - fadeEnd) / (fadeStart - fadeEnd));
    mesh.visible = proxFade > 0;
    set3(mesh.scale, card.sphereScaleSX * hs, card.sphereScaleSY * hs, hs);
    applyCardFit(mesh, card);
    applyCardFacing(mesh);
    if (depth <= 0) {
      mesh.visible = false;
      return;
    }
    if (pullQuote.takeNear(card, proxFade)) mesh.visible = false;
    const u = mesh.material.uniforms;
    u.uOpacity = Math.min(proxFade, card.revealT);
    u.uDissolve = 1 - card.revealT;
    u.uReveal = card.revealT;
    u.uContourFade = proxFade;
    u.uWarp = card.hoverT * HOVER_WARP + orientation.warp();
    applyMotionCA(
      mesh,
      card.spherePos[2] * drag.velX * frame.dtScale,
      -card.spherePos[2] * drag.velY * frame.dtScale,
    );
  }

  function applyDepthOrder(card, mesh, { sphereRotActive }) {
    copy3(tmpVec3, card.spherePos);
    if (sphereRotActive) applyQuat(tmpVec3, tmpVec3, rotQuat);
    const n = clamp(tmpVec3[2] / ctx.bp.SPHERE_R, -1, 1);
    let order = CARD_ORDER_BASE + Math.round(n * CARD_ORDER_STEPS);
    if (n >= 0 && card.hoverT > 0.01) {
      order = CARD_ORDER_BASE + CARD_ORDER_STEPS + 1 + Math.round(card.hoverT * HOVER_ORDER_STEPS);
    }
    mesh.order = order;
  }

  function updateAll(currentFrame, updateCard) {
    if (masonryMorph.active) {
      masonryMorph.t = Math.min(1, masonryMorph.t + MASONRY_MORPH_RATE * currentFrame.dtScale);
    }
    for (let i = 0; i < ctx.count; i += 1) updateCard(i, currentFrame);
    if (masonryMorph.active && masonryMorph.t >= 1) {
      masonryMorph.active = false;
      ctx.cards.forEach((card) => { card.morph = null; });
      recomputeDragFlip();
    }
  }

  return {
    publishCue,
    recomputeDragFlip,
    updateCardSphereSizing,
    resolveMasonryLayout,
    applySphereFacing,
    applyCardFacing,
    slotPose,
    snapCardToSphereSlot,
    applyMotionCA,
    applyCardFit,
    advanceCard,
    updateCardHover,
    applyCardCA,
    placeSphereCard,
    applyDepthOrder,
    updateAll,
    pqAppearT: () => pqAppearT,
    dragFlipZ: () => dragFlipZ,
  };
}

function createHintText({ ctx, frame, text, getCueT }) {
  let mesh = null;
  let retired = false;
  let exitT = 0;
  let rebuildTimer = 0;

  const restDist = () => ctx.bp.CAM_Z_SPHERE + ctx.bp.SPHERE_R + TEXT_BEHIND_GAP;

  function disposeMesh() {
    if (!mesh) return;
    disposeGeometry(mesh.geometry);
    disposeTexture(mesh.material.textures.uMap);
    mesh = null;
  }

  // See README (Hint plane).
  function build() {
    const replacing = !!mesh;
    disposeMesh();
    const targetGroup = ctx.sphereGroup; // the build this mesh belongs to
    const create = () => {
      if (ctx.sphereGroup !== targetGroup) return;
      if (!replacing && !ctx.reducedMotion && frame.hintEntryT > 0) return;
      const { W, H } = ctx;
      const { aspect } = ctx.camera;
      const texture = createClickDragTexture(aspect, text);
      if (!texture) return;
      const dpr = capDpr();
      const h = 2 * TAN_HALF_FOV * restDist();
      const mat = createTextMaterial({
        texture,
        aspect,
        resolution: { x: W * dpr, y: H * dpr },
      });
      mesh = createMesh(planeGeometry(h * aspect, h), mat, {
        pos: [0, 0, -(ctx.bp.SPHERE_R + TEXT_BEHIND_GAP)],
        order: TEXT_ORDER,
        visible: false, // the tick stage reveals it once the entry is underway
      });
    };
    // Two-arg then, NOT .then().catch(): a throw inside create must not re-run create and
    // orphan the mesh it already added.
    Promise.all([document.fonts?.ready, loadHintFont(text)]).then(create, () => {});
  }

  // Deferred only while off-screen.
  function onResize() {
    if (!mesh) return;
    clearTimeout(rebuildTimer);
    rebuildTimer = 0;
    if (mesh.visible) {
      build();
    } else {
      rebuildTimer = setTimeout(() => {
        rebuildTimer = 0;
        if (mesh) build();
      }, TEXT_REBUILD_DEBOUNCE_MS);
    }
  }

  // sphereDist: the live camera↔sphere distance, which the plane's scale tracks.
  function update({ dtScale, scrollT, hintEntryT }, sphereDist) {
    if (retired) exitT = Math.min(1, exitT + dtScale * HINT_EXIT_RATE);
    if (!mesh) return;
    const { uniforms } = mesh.material;

    if (ctx.reducedMotion) {
      mesh.visible = true;
      uniforms.uOpacity = TEXT_OPACITY_RESTING;
      return;
    }
    if (hintEntryT <= 0) {
      mesh.visible = false;
      set3(mesh.scale, 1, 1, 1); // plane is viewport-sized; the warp does the entrance
      return;
    }

    const txtT = easeOutCubic(hintEntryT);
    const txtWarpEntrance = lerpN(TEXT_WARP_ENTER_MAX, 0, hintEntryT * hintEntryT);
    // Fill the viewport at the current camera distance + warp-proportional overflow.
    const currDist = sphereDist + ctx.bp.SPHERE_R + TEXT_BEHIND_GAP;
    const s = currDist / restDist() + txtWarpEntrance * TEXT_WARP_OVERFLOW;
    set3(mesh.scale, s, s, s);
    const txtOp = lerpN(TEXT_OPACITY_PEAK, TEXT_OPACITY_RESTING, txtT)
      * (1 - clamp01(scrollT / getCueT()));

    mesh.visible = txtOp > 0.001 && exitT < 1;
    uniforms.uOpacity = txtOp;
    uniforms.uZoom = scrollT;
    uniforms.uWarp = txtWarpEntrance;
    uniforms.uExitP = exitT;

    uniforms.uCA = txtWarpEntrance * TEXT_CA_WARP_MUL;
  }

  function dispose() {
    clearTimeout(rebuildTimer);
    disposeMesh();
  }

  function setup() {
    ctx.disposer.add(dispose);
    if (!ctx.bp.CYLINDER) build();
  }

  return {
    setup,
    onResize,
    update,
    retire() { retired = true; },
    isRetired: () => retired,
    mesh: () => mesh, // drawn in the sphere group's space
  };
}

function createGlobeRuntime(spec, {
  cards: CARD_CONTENT, hintText, instructions, root, gid, labels,
}) {
  const { name, breakpoints, timeline } = spec;
  const easePow = timeline.TRAVEL_EASE_POW;
  const { hoistToBody = false } = spec.modal;
  const q = (sel) => root.querySelector(sel);

  const authoredIdx = (i) => CARD_CONTENT[i].authoredIndex;

  const AUTHORED_ORDER = [];
  CARD_CONTENT.forEach((_, i) => { AUTHORED_ORDER[authoredIdx(i)] = i; });

  const cardMeta = (i) => CARD_CONTENT[i];
  const authoredNo = (i) => authoredIdx(i) + 1;

  function stepCard(i, dir) {
    const n = AUTHORED_ORDER.length;
    return AUTHORED_ORDER[(authoredIdx(i) + dir + n) % n];
  }

  let reducedMotion = false;

  // Frozen within a band; rebuilt on a crossing. null until initRuntime runs.
  let bp = null;

  function resolveBpProfile(bandName, cfg, cylinder) {
    return Object.freeze({
      ...YAW_ONLY_GEOMETRY,
      ...BAND_DEFAULTS[bandName],
      ...cfg,
      name: bandName,
      CYLINDER: cylinder,
      ...BAND_RENDER[bandName],
      CARD_W_SPHERE: cfg.CARD_H_SPHERE * CARD_ASPECT,
      // 0 = radially outward (true sphere)
      CARD_FACE_CAMERA: cylinder ? YAW_ONLY_GEOMETRY.CARD_FACE_CAMERA : cfg.CARD_FACE_CAMERA ?? 0,
      // Frustum height at the cylinder's centre plane — the column solve's vertical budget.
      CYL_FRUSTUM_H: 2 * TAN_HALF_FOV * cfg.CAM_Z_SPHERE,
      ...spec.bpExtras?.(cfg, CARD_CONTENT.length),
    });
  }

  let build = null;

  let renderer = null;
  const rendererDisposer = createDisposer();
  const contextLoss = { active: false, rebuildPending: false };
  const contextLost = () => contextLoss.active || !!renderer?.gl.isContextLost();

  let blockDocTop = 0;
  let blockHeight = 0;
  let formationVh = 0; // from --globe-formation-vh, where a block has one (see readCssVars)
  let W = 0;
  let H = 0;
  let navH = 0; // --globe-nav-h; see README (The nav band)

  const worldEl = q('.globe-world');

  function formedScrollPx() {
    return Math.min((formationVh / 100) * H, blockHeight);
  }

  const ctx = {
    q,
    root,
    worldEl,
    formedScrollPx,
    get bp() { return bp; },
    get W() { return W; },
    get H() { return H; },
    get navH() { return navH; },
    get cards() { return build.cards; },
    get renderer() { return renderer; },
    get camera() { return build.camera; },
    get sphereGroup() { return build.sphereGroup; },
    // eslint-disable-next-line no-use-before-define -- defined with the frame loop below
    meshWorld: (mesh) => meshWorld(mesh),
    get field() { return build.field; },
    get disposer() { return build.disposer; },
    get frameInput() { return build.frameInput; },
    get blockDocTop() { return blockDocTop; },
    get formationVh() { return formationVh; },
    get reducedMotion() { return reducedMotion; },
    get dragSensitivity() {
      const radiusPx = (bp.SPHERE_R * H) / bp.CYL_FRUSTUM_H;
      return ((Math.PI / 2) * bp.DRAG_GEARING) / Math.max(1, radiusPx);
    },
    count: CARD_CONTENT.length,
    cardOrder: AUTHORED_ORDER,
    cardMeta,
    authoredNo,
    stepCard,
  };

  const orientation = createOrientation(ctx);
  ctx.drag = orientation.drag;

  let modal;
  let a11y;

  let suppressFocusSnap = false;

  function measureBlock() {
    blockDocTop = root.getBoundingClientRect().top + window.scrollY;
    blockHeight = root.offsetHeight;
  }

  const pullQuote = createPullQuote(ctx, {
    ...spec.pullQuote,
    easePow,
    isCardManaged: (card) => modal.isCardManaged(card),
    onHeightChange: measureBlock,
  });

  function createBuild() {
    // The single source for the clocks — never cache them.
    const frame = timeline.createFrame();
    const field = createCardField({ ctx, frame, orientation, pullQuote, easePow });
    const hint = createHintText({ ctx, frame, text: hintText, getCueT: field.pqAppearT });
    return {
      disposer: createDisposer(),
      camera: null,
      sphereGroup: null,
      cards: [],
      textures: [],
      frame,
      frameInput: timeline.createFrameInput(),
      field,
      hint,
      hooks: spec.createHooks(ctx),
      renderReady: false,
      onScreen: true, // assume visible until the observer's first callback corrects it
      canvasHidden: false, // set by updateCanvasVisibility; also skips the scene draw
      appliedDpr: 0,
      appliedViewOffsetY: null, // W and H are baked into the call; null on any change to either
    };
  }
  build = createBuild();

  function buildCards() {
    const { CARD_W_SPHERE, CARD_H_SPHERE } = bp;
    const { cards, textures, disposer, field, hooks } = build;
    const placeholderTex = createPlaceholderTexture();
    // Materials are plain objects; only GPU-backed geometry and textures need freeing.
    disposer.add(() => {
      cards.forEach(({ mesh }) => disposeGeometry(mesh.geometry));
      textures.forEach(disposeTexture);
      disposeTexture(placeholderTex);
    });
    const { sphereGroup } = build;
    if (reducedMotion && bp.name !== 'sm') sphereGroup.scale.fill(RM_GLOBE_SCALE_MD);

    const slots = bp.CYLINDER
      ? barrelSlots(bp, CARD_CONTENT.map(() => CARD_ASPECT))
      : sphereSlots(bp, CARD_CONTENT.length);
    slots.forEach((slot) => {
      const mat = createCardMaterial({
        texture: placeholderTex,
        aspect: CARD_ASPECT,
      });
      // `space`: drawn in the sphere group ('sphere'), the world ('scene') or the modal canvas.
      const mesh = createMesh(planeGeometry(CARD_W_SPHERE, CARD_H_SPHERE), mat, { space: 'sphere' });
      cards.push({
        mesh,
        spherePos: slot.pos,
        sphereQuat: slot.quat,
        srcAspect: CARD_ASPECT,
        sphereScaleSX: slot.sX,
        sphereScaleSY: slot.sY,
        sphereWorldH: slot.worldH,
        hoverT: 0,
        hoverTarget: 0,
        hoverUV: [0.5, 0.5],
        hasTexture: false,
        revealT: 0,
        morph: null,
      });
    });
    field.recomputeDragFlip();
    hooks.onCardsBuilt?.();
  }

  modal = createGlobeModal(ctx, {
    ...spec.modal,
    name,
    cardLabel: labels.cardLabel,
    // Returns the pending Image (cancellable), or null when the base cap already meets it.
    loadModalUpgrade: (idx, onReady, onError) => {
      const maxTex = bp.MODAL_TEX;
      if (maxTex <= bp.CARD_TEX) return null;
      const meta = cardMeta(idx);
      const { crossOrigin } = meta;
      const src = spec.modalImageUrl(meta, maxTex);
      return loadModalTexture({ src, maxTex, crossOrigin, name }, onReady, onError);
    },
    requestNavNudge: (idx) => {
      if (a11y.isBrowsing()) orientation.centerCardOnScreen(idx);
      else orientation.centerModalCard(idx);
    },
    restoreFocusOnClose: (idx) => a11y.focusCard(idx),
  });

  function readCssVars() {
    formationVh = cssNumber(root, '--globe-formation-vh', formationVh);
    navH = cssNumber(root, '--globe-nav-h', navH);
  }

  const measureViewportH = () => Math.max(1, worldEl.offsetHeight);

  function snapToBrowseView() {
    if (suppressFocusSnap) return;
    const top = build.hooks.browseScrollTop();
    if (window.lenis?.scrollTo) window.lenis.scrollTo(top, { force: true, immediate: true });
    else window.scrollTo(0, top);
  }

  // Armed on blur/hidden, disarmed a frame after focus, so a tab-return can't re-snap.
  const armFocusGuard = () => { suppressFocusSnap = true; };
  const disarmFocusGuard = () => { requestAnimationFrame(() => { suppressFocusSnap = false; }); };
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') armFocusGuard();
    else disarmFocusGuard();
  };

  const retireHint = () => { if (build.frame.hintRetirable) build.hint.retire(); };

  const openModalAndDismissHint = (idx, x, y) => {
    retireHint();
    modal.open(idx, x, y);
  };

  // Canvas taps only — the keyboard path reports itself.
  const openModalFromCanvas = (idx, x, y) => {
    openModalAndDismissHint(idx, x, y);
    if (modal.getModalIdx() >= 0) a11y.trackCardOpen(idx);
  };

  // The globe is on screen and nothing is covering it. The keyboard path stays on THIS even past
  // the pull-quote cue: focusing a card runs snapToBrowseView, which scrolls back into range, so
  // retiring the tab stops early would remove the entry point before the snap could use it.
  const globeFormed = () => build.frame.interactive && modal.getModalIdx() < 0;

  // Live to the pointer: drag, tap-to-open, canvas cursor and the on-canvas controls all retire
  // together. Interactivity saturates for the whole travel tail, so the pull-quote cue is what
  // actually ends the pointer-interactive stretch.
  const globeLive = () => globeFormed() && build.frame.scrollT < pullQuote.liveUntil();

  a11y = createGalleryA11y(ctx, {
    name,
    getModalIdx: modal.getModalIdx,
    isGlobeFormed: globeFormed,
    // A focus snap follows unless it is suppressed (tab-return): solve for where the camera lands.
    centerCard: (i) => orientation.centerCardOnScreen(i, !suppressFocusSnap),
    openCard: (i) => openModalAndDismissHint(i, W / 2, H / 2),
    onFocus: snapToBrowseView,
    galleryInstructions: instructions,
    gid,
  });

  const controls = createGlobeControls(ctx, {
    name,
    labels,
    getVisible: globeLive,
    getHintDismissed: () => build.hint.isRetired(),
    rotate: (dir) => {
      retireHint();
      orientation.rotateStep(dir);
    },
  });

  const cursor = createCursor(ctx, {
    getGlobeLive: globeFormed,
    getCursorRetired: () => build.hint.isRetired() || build.frame.scrollT >= pullQuote.liveUntil(),
    labelText: hintText,
  });

  const interaction = createInteraction(ctx, {
    openModal: openModalFromCanvas,
    isGlobeLive: globeLive,
    onDrag: retireHint,
  });

  const readScrollY = createScrollReader();

  function computeFrame(now) {
    const { frame, frameInput, hooks } = build;
    frameInput.scrollY = readScrollY();
    frameInput.reducedMotion = reducedMotion;
    frameInput.blockDocTop = blockDocTop;
    frameInput.blockHeight = blockHeight;
    frameInput.formPx = formedScrollPx();
    frameInput.travelPx = pullQuote.travelPx();
    frameInput.viewportH = H;
    hooks.fillFrameInput?.(frameInput);
    frameInput.now = now || performance.now();
    timeline.deriveFrame(frame, frameInput);
    frameInput.prevScrollY = frame.scrollY;
    frameInput.prevNow = frameInput.now;
    return frame;
  }

  function applyCentringOffset(offY) {
    if (offY === build.appliedViewOffsetY) return;
    build.appliedViewOffsetY = offY;
    setViewOffsetY(build.camera, offY, H);
  }

  function updateActiveCamera(frame) {
    const { sphereFormT, scrollT } = frame;
    const { CAM_Z_SPHERE, CAM_Z_END } = bp;
    const { camera, field, hooks } = build;
    camera.pos[2] = scrollT === 0
      ? lerpN(hooks.entryCamZ(), CAM_Z_SPHERE, sphereFormT ** 3)
      : camZAtT(scrollT, CAM_Z_SPHERE, CAM_Z_END, easePow);
    applyCentringOffset(hooks.viewOffsetY(frame));
    // Flip the drag once the camera is INSIDE; the threshold is dragFlipZ, not SPHERE_R.
    orientation.setInside(scrollT > 0 && Math.abs(camera.pos[2]) < field.dragFlipZ());
    return hooks.activeCamera?.(frame) ?? camera;
  }

  function updateSphereRotation(frame) {
    return orientation.update({
      dtScale: frame.dtScale,
      interactive: frame.interactive,
      orientReset: frame.orientReset,
      frozen: modal.getModalIdx() >= 0,
      browsing: a11y.isBrowsing(),
      spinEnabled: !reducedMotion && !controls.isSpinPaused(),
      quoteOwnsCards: pullQuote.ownsCards(),
      restK: pullQuote.handoffEase(frame.scrollT),
    });
  }

  // A card's current world matrix (the sphere group's transform applied unless it left it).
  function meshWorld(mesh) {
    if (mesh.space !== 'sphere') return updateWorld(mesh).world;
    return updateWorld(mesh, updateWorld(build.sphereGroup).world).world;
  }

  const ringWorld = [0, 0, 0];
  const ringEdge = [0, 0, 0];
  function updateA11yFocusRing() {
    const { camera, canvasHidden, cards, sphereGroup } = build;
    const idx = a11y.getFocusedIdx();
    if (idx < 0) return;
    const { mesh } = cards[idx];
    m4.getTranslation(meshWorld(mesh), ringWorld);
    if (canvasHidden || !mesh.visible || camera.pos[2] - ringWorld[2] <= 0.01) {
      a11y.setFocusRect(0, 0, 0, 0);
      return;
    }
    const groupScale = sphereGroup.scale[0];
    set3(
      ringEdge,
      ringWorld[0] + 0.5 * bp.CARD_W_SPHERE * mesh.scale[0] * groupScale,
      ringWorld[1] + 0.5 * bp.CARD_H_SPHERE * mesh.scale[1] * groupScale,
      ringWorld[2],
    );
    updateView(camera);
    project(camera, ringWorld, ringWorld);
    project(camera, ringEdge, ringEdge);
    const cx = (ringWorld[0] * 0.5 + 0.5) * W;
    const cy = (-ringWorld[1] * 0.5 + 0.5) * H;
    const wPx = Math.abs(ringEdge[0] - ringWorld[0]) * W;
    const hPx = Math.abs(ringEdge[1] - ringWorld[1]) * H;
    a11y.setFocusRect(cx, cy, wPx, hPx);
  }

  function updateCanvasVisibility({ scrollY, scrollT, beforeEntry }) {
    const pastEnd = pullQuote.isOn()
      ? pullQuote.isDone(scrollY)
      : scrollT >= build.field.pqAppearT() + CANVAS_HIDE_MARGIN_T;
    // The modal's backdrop blurs this canvas, so it stays shown while open.
    build.canvasHidden = !reducedMotion && modal.getModalIdx() < 0 && (beforeEntry || pastEnd);
    renderer.canvas.style.display = build.canvasHidden ? 'none' : 'block';
  }

  // Everything the page canvas draws this frame; the renderer sorts it.
  function mainDrawList(includeHidden = false) {
    const { sphereGroup, cards, hint } = build;
    const groupWorld = updateWorld(sphereGroup).world;
    const items = [];
    const hintMesh = hint.mesh();
    if (hintMesh) items.push(updateWorld(hintMesh, groupWorld));
    cards.forEach(({ mesh }) => {
      if (mesh.space === 'sphere') items.push(updateWorld(mesh, groupWorld));
      else if (mesh.space === 'scene') items.push(updateWorld(mesh));
    });
    pullQuote.addDrawItems(items, includeHidden);
    return items;
  }

  function renderScene(activeCamera) {
    if (!build.canvasHidden) renderer.draw(mainDrawList(), updateView(activeCamera));
    modal.render();
  }

  function updateCardTransform(i, frame) {
    const { cards, field, hooks } = build;
    const card = cards[i];
    const { mesh } = card;

    if (modal.isCardManaged(card)) return;

    // Both BEFORE the placement reads them.
    field.advanceCard(card, frame.dtScale);
    const phase = hooks.cardPhase?.(card, i, frame);

    field.updateCardHover(card, frame, globeLive());
    field.applyCardCA(card, mesh, phase?.baseCA);

    if (hooks.placeCard) {
      hooks.placeCard(card, mesh, i, frame, phase);
    } else {
      field.placeSphereCard(card, mesh, frame);
      field.applyDepthOrder(card, mesh, frame);
    }
  }

  // Stage order is load-bearing.
  function tick(now) {
    const { camera, field, hint, hooks } = build;
    const frame = computeFrame(now);
    hooks.beforeFrame?.(frame);

    a11y.updateTabStops();
    pullQuote.update(frame, frame.scrollY);
    frame.activeCamera = updateActiveCamera(frame);
    frame.sphereRotActive = updateSphereRotation(frame);
    modal.updateAnimation(frame.sphereRotActive, frame.dtScale);
    modal.updateCrossNav();
    updateCanvasVisibility(frame);

    hooks.beforeCards?.(frame);
    field.updateAll(frame, updateCardTransform);
    pullQuote.afterCards();
    updateA11yFocusRing(); // after card transforms — reads the meshes' fresh world positions
    hint.update(
      frame,
      hooks.hintSphereDist?.(frame) ?? Math.max(camera.pos[2], bp.CAM_Z_SPHERE),
    );
    cursor.update();
    interaction.applyCursor();
    controls.update();
    hooks.afterFrame?.(frame);
    renderScene(frame.activeCamera);
  }

  let rafId = 0;
  function rafLoop(now) {
    rafId = requestAnimationFrame(rafLoop);
    if (contextLost()) return;
    tick(now);
  }
  function startTicker() {
    if (rafId) return;
    // Re-baseline scroll and the frame clock; the parked interval isn't a dt.
    build.frameInput.prevScrollY = readScrollY();
    build.frameInput.prevNow = 0;
    rafId = requestAnimationFrame(rafLoop);
  }
  function stopTicker() {
    if (!rafId) return;
    cancelAnimationFrame(rafId);
    rafId = 0;
    // Inertia can't coast while the loop is parked — retire it.
    orientation.dropTravel();
  }
  function syncTicker() {
    if (build.renderReady && build.onScreen) {
      startTicker();
    } else {
      stopTicker();
      if (renderer) renderer.canvas.style.display = 'none';
    }
  }

  function collapse() {
    root.classList.add('globe-empty');
    return false;
  }

  function teardownBuild() {
    stopTicker();
    build.disposer.dispose();
    build = createBuild();
    orientation.reset();
  }

  // finalize also removes a modal hoisted out of the block.
  function destroy(finalize = hoistToBody) {
    teardownBuild();
    modal.destroy(finalize);
    rendererDisposer.dispose();
  }

  function rebuild() {
    teardownBuild();
    modal.reset();
    // `bp` survives: doLayout compares against it.
    // eslint-disable-next-line no-use-before-define -- initRuntime closes over rebuild
    initRuntime();
  }

  function onContextLost(e) {
    e.preventDefault();
    contextLoss.active = true;
    build.renderReady = false;
    syncTicker();
  }
  function onContextRestored() {
    contextLoss.active = false;
    if (contextLoss.rebuildPending) {
      contextLoss.rebuildPending = false;
      rebuild();
      return;
    }
    if (!build.sphereGroup) return;
    build.hint.onResize();
    build.renderReady = true;
    syncTicker();
  }

  function doLayout({ fromResize = false } = {}) {
    readCssVars();
    measureBlock();
    pullQuote.syncHeight();
    const nextW = window.innerWidth;
    const nextH = measureViewportH();
    if (fromResize && nextW === W && nextH === H) {
      pullQuote.layout(); // the quote box can change width without the viewport doing so
      return;
    }
    W = nextW;
    H = nextH;
    build.appliedViewOffsetY = null;

    // A band crossing or RM toggle rebuilds (geometry is baked at build time); resizing
    // within a band takes the cheap path.
    const nextBand = resolveBP(breakpoints, W);
    if (nextBand.name !== bp.name || prefersReducedMotion() !== reducedMotion) {
      rebuild();
      return;
    }
    const { camera, hooks, hint } = build;
    const dpr = capDpr();
    if (dpr !== build.appliedDpr) {
      build.appliedDpr = dpr;
      renderer.setPixelRatio(dpr);
    }
    renderer.setSize(W, H);
    modal.resize(W, H);
    camera.aspect = W / H;
    updateProjection(camera);
    hooks.onResize?.();
    hint.onResize();
    pullQuote.layout();
  }

  function loadTextures() {
    const owner = build;
    const { cards, textures, field } = owner;
    const maxTexH = bp.CARD_TEX;
    loadCardTextures({
      count: CARD_CONTENT.length,
      // Ask at the cap, by HEIGHT, matching fitCardDims.
      getSrc: (i) => spec.cardImageUrl(cardMeta(i), maxTexH),
      maxTexH,
      name,
      getCrossOrigin: (i) => cardMeta(i).crossOrigin,
    }, (i, tex, srcAspect) => {
      if (owner !== build) {
        disposeTexture(tex);
        return;
      }
      textures[i] = tex;
      const card = cards[i];
      card.mesh.material.textures.uMap = tex;
      if (!contextLost()) renderer.upload(tex);
      card.srcAspect = srcAspect; // every phase's fit derives from it; the modal falls back to it
      // md sizes per-card in place; sm re-solves its packing in onDone.
      if (!bp.CYLINDER) field.updateCardSphereSizing(card, srcAspect);
      card.hasTexture = true;
    }, () => {
      if (owner !== build) return;
      if (bp.CYLINDER) field.resolveMasonryLayout();
      else field.recomputeDragFlip();
    });
  }

  function ensureRenderer(canvas) {
    if (renderer) return true;
    try {
      renderer = createRenderer(canvas, bp.ANTIALIAS);
    } catch (e) {
      logGlobe(name, `WebGL renderer creation failed: ${e?.message || e}`);
      return false;
    }
    rendererDisposer.add(() => {
      renderer.dispose();
      renderer = null;
      contextLoss.active = false;
      contextLoss.rebuildPending = false;
    });
    rendererDisposer.listen(canvas, 'webglcontextlost', onContextLost);
    rendererDisposer.listen(canvas, 'webglcontextrestored', onContextRestored);
    return true;
  }

  function initRuntime() {
    const canvas = q('.globe-canvas');
    if (!canvas) return collapse();
    const { disposer, field, hint, hooks } = build;

    if (contextLost()) {
      contextLoss.rebuildPending = true;
      return undefined;
    }

    // See README (Zero-box gate).
    if (root.offsetHeight <= 0) {
      const layoutWaitObs = new ResizeObserver(() => {
        if (root.offsetHeight <= 0) return;
        layoutWaitObs.disconnect();
        initRuntime();
      });
      layoutWaitObs.observe(root);
      disposer.add(() => layoutWaitObs.disconnect());
      return undefined;
    }

    reducedMotion = prefersReducedMotion();
    root.classList.toggle('globe-reduced', reducedMotion);
    hooks.beforeBuild?.(canvas);

    W = window.innerWidth;
    H = measureViewportH();

    const band = resolveBP(breakpoints, W);
    bp = resolveBpProfile(band.name, band.cfg, usesCylinderGeometry(band.name));
    field.publishCue();

    if (!ensureRenderer(canvas)) return collapse();
    disposer.add(() => { canvas.style.display = 'none'; });

    build.sphereGroup = createNode();

    const camera = updateProjection(createCamera({
      fov: CAM_FOV,
      aspect: W / H,
      near: 0.1,
      far: 5000,
    }));
    build.camera = camera;
    camera.pos[2] = hooks.entryCamZ();
    hooks.onCameraReady?.();

    pullQuote.setup();
    doLayout();
    // A webfont landing after first layout retypesets the quote.
    const afterFonts = () => pullQuote.layout(true);
    document.fonts?.ready.then(afterFonts, afterFonts);
    disposer.listen(window, 'resize', () => doLayout({ fromResize: true }), { passive: true });

    // RM can toggle mid-session without a resize.
    const reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    disposer.listen(reducedMotionMQ, 'change', () => doLayout());

    // Page height changes shift offsetTop with no window resize behind them.
    const layoutObs = new ResizeObserver(() => doLayout({ fromResize: true }));
    layoutObs.observe(document.body);
    disposer.add(() => layoutObs.disconnect());

    const intersectionObs = new IntersectionObserver(([entry]) => {
      build.onScreen = entry.isIntersecting;
      syncTicker();
    }, { rootMargin: '100% 0px 100% 0px' });
    intersectionObs.observe(root);
    disposer.add(() => intersectionObs.disconnect());

    interaction.setup(canvas);
    if (!bp.CYLINDER && !reducedMotion) cursor.setup(canvas);
    root.classList.toggle('globe-barrel', bp.CYLINDER);

    disposer.listen(window, 'blur', armFocusGuard);
    disposer.listen(window, 'focus', disarmFocusGuard);
    disposer.listen(document, 'visibilitychange', onVisibilityChange);

    canvas.style.display = 'block';

    modal.setup();

    buildCards();

    hint.setup();
    renderer.warm(mainDrawList(true)); // compile now rather than on the first visible frame
    a11y.setup();
    controls.setup();

    build.renderReady = true;
    syncTicker();

    loadTextures();
    return true;
  }

  return { init: initRuntime, destroy };
}

// A block's `init`. parseContent runs before buildDom replaces the rows; both before any await.
export async function initGlobeBlock(el, spec) {
  const styles = loadGlobeStyles();
  el.classList.toggle('globe-reduced', prefersReducedMotion());

  const content = spec.parseContent(el);
  const gid = spec.buildDom(el, content);
  const authored = await spec.loadCards(content);
  await styles;
  if (!authored?.length) {
    el.classList.add('globe-empty');
    return el;
  }
  const cards = scatterCards(authored);
  const runtime = createGlobeRuntime(spec, { ...content, gid, cards, root: el });
  if (runtime.init() === false) return el;
  el.globeRuntime = runtime;

  onRemoved(el, () => runtime.destroy());

  return el;
}
