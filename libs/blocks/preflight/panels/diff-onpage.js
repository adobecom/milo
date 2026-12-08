import { createTag } from '../../../utils/utils.js';
import { normalizeText } from '../checks/diff/nodePath.js';
import { SIMILARITY_THRESHOLD, textSimilarity, diffWords } from '../checks/diff/diffContent.js';

const OVERLAY_CLASS = 'preflight-diff-overlay';
const OVERLAY_LAYER_CLASS = 'preflight-diff-overlay-layer';
const ANCHORED_OVERLAY_CLASS = 'preflight-diff-overlay-anchored';
const ADDED_MODIFIER = 'is-added';
const MODIFIED_MODIFIER = 'is-modified';
const RELATIVE_CLASS = 'preflight-diff-highlight-relative';
const ISOLATE_CLASS = 'preflight-diff-highlight-isolate';
const CONTROL_CLASS = 'preflight-diff-highlight-control';
const SR_ONLY_CLASS = 'preflight-diff-sr-only';
const INS_CLASS = 'preflight-diff-ins';
const DEL_CLASS = 'preflight-diff-del';

const SR_LABEL = {
  [ADDED_MODIFIER]: 'Unpublished — new',
  [MODIFIED_MODIFIER]: 'Unpublished — changed',
};

const CONTROL_LABEL_ON = 'Unpublished changes highlighted';
const CONTROL_LABEL_OFF = 'Unpublished changes not highlighted';

const ANCHORED_HOST_TAGS = new Set([
  'PICTURE', 'IMG', 'VIDEO', 'IFRAME', 'AUDIO', 'EMBED', 'OBJECT', 'CANVAS', 'INPUT',
]);
const INLINE_TAGS = new Set(['A', 'ABBR', 'B', 'CODE', 'EM', 'I', 'MARK', 'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'U']);

function parsePath(path) {
  if (!path) return [];
  return path.split('/')
    .filter(Boolean)
    .map((segment) => {
      const match = segment.match(/^([a-z0-9-]+)\[(\d+)\]$/i);
      if (!match) return null;
      return { tag: match[1].toUpperCase(), index: parseInt(match[2], 10) };
    })
    .filter(Boolean);
}

function directChildMatch(context, seg) {
  const siblings = [...context.children].filter((el) => el.tagName === seg.tag);
  return siblings[seg.index - 1] || null;
}

function descendantMatch(context, seg) {
  const found = context.querySelectorAll(seg.tag.toLowerCase());
  return found[seg.index - 1] || null;
}

function resolveBlock(root, blockName, expectedText) {
  if (!blockName || !expectedText) return null;
  let best = null;
  let bestScore = SIMILARITY_THRESHOLD;
  root.querySelectorAll(`.${CSS.escape(blockName)}`).forEach((block) => {
    const score = textSimilarity(normalizeText(block.textContent), expectedText);
    if (score >= bestScore) { best = block; bestScore = score; }
  });
  return best;
}

export function resolveOnPage(path, root, kind, expectedText, blockName) {
  if (!root) return null;
  if (kind === 'block') return resolveBlock(root, blockName, expectedText);
  const segments = parsePath(path);
  if (!segments.length) return null;

  let context = root;
  let matchedLevels = 0;
  let usedFallback = false;

  for (let i = 0; i < segments.length; i += 1) {
    const seg = segments[i];
    const direct = directChildMatch(context, seg);
    const match = direct || descendantMatch(context, seg);
    if (!match) break;
    if (!direct) usedFallback = true;
    context = match;
    matchedLevels += 1;
  }

  if (matchedLevels === 0) return null;

  if (usedFallback && expectedText && normalizeText(context.textContent)) {
    if (textSimilarity(normalizeText(context.textContent), expectedText) < SIMILARITY_THRESHOLD) {
      return null;
    }
  }
  return context;
}

function logUnmapped(change) {
  window.lana?.log?.(
    `[preflight][diff-onpage] could not map change to page: type=${change?.type} tag=${change?.tag} path=${change?.path}`,
    { tags: 'preflight', errorType: 'i' },
  );
}

const wordMarkUndos = new Set();
const layerCleanups = new Map();

function undoWordMarks(matches) {
  [...wordMarkUndos].filter(matches).forEach((undo) => {
    undo.originalText.forEach((data, node) => { node.data = data; });
    undo.originalChildren.forEach((children, parent) => parent.replaceChildren(...children));
    wordMarkUndos.delete(undo);
  });
}

function clearOverlays(root) {
  layerCleanups.get(root)?.();
  layerCleanups.delete(root);
  root.querySelectorAll(`.${OVERLAY_LAYER_CLASS}`).forEach((layer) => layer.remove());
  root.querySelectorAll(`.${OVERLAY_CLASS}`).forEach((overlay) => overlay.remove());
  root.querySelectorAll(`.${SR_ONLY_CLASS}`).forEach((el) => el.remove());
  root.querySelectorAll(`.${RELATIVE_CLASS}`).forEach((el) => el.classList.remove(RELATIVE_CLASS));
  root.querySelectorAll(`.${ISOLATE_CLASS}`).forEach((el) => el.classList.remove(ISOLATE_CLASS));
  undoWordMarks((undo) => root.contains(undo.el) || !undo.el.isConnected);
}

export function clearHighlights(root) {
  clearOverlays(root);
  document.querySelector(`.${CONTROL_CLASS}`)?.remove();
}

const frameKey = (el) => (el.tagName === 'IMG' && el.parentElement?.tagName === 'PICTURE'
  ? el.parentElement
  : el);

const measureTarget = (el) => (el.tagName === 'PICTURE' ? el.querySelector('img') || el : el);

const usesAnchoredOverlay = (el) => ANCHORED_HOST_TAGS.has(el.tagName)
  || Boolean(el.dataset?.pdfSrc);

function ensureOverlayHost(el) {
  if (window.getComputedStyle(el).position === 'static') {
    el.classList.add(RELATIVE_CLASS);
  }
  el.classList.add(ISOLATE_CLASS);
  return el;
}

function visibleRect(target) {
  if (window.getComputedStyle(target).visibility === 'hidden') return null;
  const rect = target.getBoundingClientRect();
  const box = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  let escapesStaticParents = window.getComputedStyle(target).position === 'absolute';
  for (let el = target.parentElement; el && el !== document.body; el = el.parentElement) {
    const { position, overflowX, overflowY } = window.getComputedStyle(el);
    if (!(escapesStaticParents && position === 'static')) {
      const clip = el.getBoundingClientRect();
      if (overflowX !== 'visible') {
        box.left = Math.max(box.left, clip.left);
        box.right = Math.min(box.right, clip.right);
      }
      if (overflowY !== 'visible') {
        box.top = Math.max(box.top, clip.top);
        box.bottom = Math.min(box.bottom, clip.bottom);
      }
      escapesStaticParents = position === 'absolute';
    }
  }
  const { left, top, right, bottom } = box;
  if (right <= left || bottom <= top) return null;
  return { left, top, width: right - left, height: bottom - top };
}

function createOverlayLayer(root) {
  const layer = createTag('span', { class: OVERLAY_LAYER_CLASS });
  const tracked = [];
  let rafId = null;

  const sync = () => {
    rafId = null;
    const origin = layer.getBoundingClientRect();
    tracked.forEach(({ target, overlay }) => {
      const rect = visibleRect(target);
      overlay.hidden = !rect;
      if (!rect) return;
      overlay.style.left = `${rect.left - origin.left}px`;
      overlay.style.top = `${rect.top - origin.top}px`;
      overlay.style.width = `${rect.width}px`;
      overlay.style.height = `${rect.height}px`;
    });
  };

  const scheduleSync = () => {
    if (rafId === null) rafId = window.requestAnimationFrame(sync);
  };

  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(sync) : null;
  observer?.observe(root);
  window.addEventListener('resize', scheduleSync);

  const loadCleanups = [];
  root.append(layer);
  layerCleanups.set(root, () => {
    observer?.disconnect();
    window.removeEventListener('resize', scheduleSync);
    if (rafId !== null) window.cancelAnimationFrame(rafId);
    loadCleanups.forEach((off) => off());
    layer.remove();
  });

  return {
    add(target, overlay) {
      overlay.classList.add(ANCHORED_OVERLAY_CLASS);
      layer.append(overlay);
      tracked.push({ target, overlay });
      observer?.observe(target);
      if (target.tagName === 'IMG' && !target.complete) {
        target.addEventListener('load', scheduleSync, { once: true });
        loadCleanups.push(() => target.removeEventListener('load', scheduleSync));
      }
    },
    sync,
  };
}

function wordSpots(el) {
  const spots = [];
  let current = null;
  const blockOf = (node) => {
    let block = node.parentElement;
    while (block !== el && INLINE_TAGS.has(block.tagName)) block = block.parentElement;
    return block;
  };
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      [...node.data.matchAll(/\S+|\s+/g)].forEach(({ 0: text, index }) => {
        if (!text.trim()) {
          current = null;
          return;
        }
        if (!current) {
          current = { text: '', pieces: [], block: blockOf(node) };
          spots.push(current);
        }
        current.text += text;
        current.pieces.push({ node, start: index, end: index + text.length });
      });
      return;
    }
    if (node.classList?.contains(SR_ONLY_CLASS)) return;
    const inline = INLINE_TAGS.has(node.tagName);
    if (!inline) current = null;
    node.childNodes.forEach(walk);
    if (!inline) current = null;
  };
  el.childNodes.forEach(walk);
  return spots;
}

const textOf = (spots) => spots.map(({ text }) => text).join(' ');
const firstPiece = ({ pieces }) => pieces[0];
const lastPiece = ({ pieces }) => pieces[pieces.length - 1];

function markWords(el, liveEl, previewEl) {
  const spots = wordSpots(el);
  const previewWords = textOf(wordSpots(previewEl));
  if (!previewWords || previewWords !== textOf(spots)) return;
  const liveSpots = wordSpots(liveEl);
  const wordDiff = diffWords(textOf(liveSpots), previewWords);
  if (!wordDiff) return;

  const edits = [];
  let removed = [];
  let removedBeforeNext;
  let removedBlock;
  let ins = null;
  let spot = 0;
  let live = 0;
  const pushRemoved = (beforeNext) => {
    if (!removed.length) return;
    const removedText = removed.join(' ');
    removed = [];
    if (beforeNext ? spot < spots.length : spot === 0) {
      const { node, start } = firstPiece(spots[spot]);
      const textWithSpaceAfter = `${removedText} `;
      edits.push({ node, start, end: start, del: textWithSpaceAfter });
    } else {
      const { node, end } = lastPiece(spots[spot - 1]);
      const textWithSpaceBefore = ` ${removedText}`;
      edits.push({ node, start: end, end, del: textWithSpaceBefore });
    }
  };
  wordDiff.forEach(({ type, text }) => {
    if (type === 'removed') {
      const word = liveSpots[live];
      if (removed.length && word.block !== removedBlock) pushRemoved(removedBeforeNext);
      if (!removed.length) {
        removedBlock = word.block;
        removedBeforeNext = !live || lastPiece(liveSpots[live - 1]).node !== firstPiece(word).node;
      }
      removed.push(text);
      live += 1;
      return;
    }
    pushRemoved(removedBeforeNext);
    if (type === 'same') {
      ins = null;
      live += 1;
    } else {
      spots[spot].pieces.forEach(({ node, start, end }) => {
        if (ins?.node === node) {
          ins.end = end;
        } else {
          ins = { node, start, end };
          edits.push(ins);
        }
      });
    }
    spot += 1;
  });
  pushRemoved(removedBeforeNext);

  const undo = { el, originalText: new Map(), originalChildren: new Map() };
  edits.forEach(({ node }) => {
    undo.originalText.set(node, node.data);
    undo.originalChildren.set(node.parentNode, [...node.parentNode.childNodes]);
  });
  wordMarkUndos.add(undo);
  edits.reverse().forEach(({ node, start, end, del }) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    if (del) range.insertNode(createTag('del', { class: DEL_CLASS }, [del]));
    else range.surroundContents(createTag('ins', { class: INS_CLASS }));
  });
}

const DISMISS_KEY = 'preflight-diff-hidden';
const readDismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; } };

let highlightsDismissed = readDismissed();
export const areHighlightsDismissed = () => highlightsDismissed;
export const setHighlightsDismissed = (value) => {
  highlightsDismissed = value;
  try { localStorage.setItem(DISMISS_KEY, value ? '1' : '0'); } catch { /* storage may be blocked */ }
};

function showHighlightControl(root, applyOverlays, forceHighlights, initiallyDismissed) {
  document.querySelector(`.${CONTROL_CLASS}`)?.remove();
  let dismissed = initiallyDismissed;
  const labelText = dismissed ? CONTROL_LABEL_OFF : CONTROL_LABEL_ON;
  const toggleText = dismissed ? 'Show' : 'Hide';
  const label = createTag('span', { class: 'preflight-diff-control-label', 'aria-live': 'polite' }, labelText);
  const toggle = createTag('button', { class: 'preflight-diff-control-hide' }, toggleText);
  const control = createTag(
    'div',
    { class: CONTROL_CLASS, role: 'region', 'aria-label': 'Unpublished content highlights' },
    [label, toggle],
  );
  control.dataset.dismissed = dismissed;
  toggle.addEventListener('click', () => {
    if (dismissed) {
      applyOverlays();
      toggle.textContent = 'Hide';
      label.textContent = CONTROL_LABEL_ON;
    } else {
      clearOverlays(root);
      toggle.textContent = 'Show';
      label.textContent = CONTROL_LABEL_OFF;
    }
    dismissed = !dismissed;
    control.dataset.dismissed = dismissed;
    if (!forceHighlights) setHighlightsDismissed(dismissed);
  });
  document.body.append(control);
}

export function highlightOnPage(diff, root, forceHighlights) {
  const hiddenByUser = document.querySelector(`.${CONTROL_CLASS}`)?.dataset.dismissed === 'true';
  clearHighlights(root);

  const applyOverlays = () => {
    clearOverlays(root);
    const resolve = (change, modifierClass) => {
      let el = null;
      try {
        el = resolveOnPage(
          change.path,
          change.scope || root,
          change.kind,
          change.previewText || change.liveText || '',
          change.blockName,
        );
      } catch {
        el = null;
      }
      if (!el) {
        logUnmapped(change);
        return null;
      }
      return { change, modifierClass, el };
    };
    const targets = [
      ...(diff?.added || []).map((change) => resolve(change, ADDED_MODIFIER)),
      ...(diff?.modified || []).map((change) => resolve(change, MODIFIED_MODIFIER)),
    ].filter(Boolean);
    const framed = new Set();
    let layer = null;
    targets.forEach(({ change, modifierClass, el }) => {
      const key = frameKey(el);
      if (framed.has(key)) return;
      framed.add(key);
      if (change.liveEl) {
        try {
          markWords(el, change.liveEl, change.previewEl);
        } catch (e) {
          undoWordMarks((undo) => undo.el === el);
          window.lana?.log?.(`[preflight][diff-onpage] word marks failed: ${e.message}`, { tags: 'preflight', errorType: 'i' });
        }
      }
      const kindClass = change.kind === 'block' ? ' is-block' : '';
      const overlay = createTag('span', { class: `${OVERLAY_CLASS} ${modifierClass}${kindClass}`, 'aria-hidden': 'true' });
      const srLabel = createTag('span', { class: `sr-only ${SR_ONLY_CLASS}` }, SR_LABEL[modifierClass]);
      if (usesAnchoredOverlay(el)) {
        if (!layer) layer = createOverlayLayer(root);
        layer.add(measureTarget(el), overlay);
        frameKey(el).after(srLabel);
      } else {
        ensureOverlayHost(el).append(overlay, srLabel);
      }
    });
    layer?.sync();
  };

  if (diff?.added?.length || diff?.modified?.length) {
    const dismissed = forceHighlights ? hiddenByUser : areHighlightsDismissed();
    if (!dismissed) applyOverlays();
    showHighlightControl(root, applyOverlays, forceHighlights, dismissed);
  }

  return function cleanup() {
    clearHighlights(root);
  };
}
