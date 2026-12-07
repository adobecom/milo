import { createTag } from '../../../utils/utils.js';
import { decorateBlockText, decorateViewportContent } from '../../../utils/decorate.js';

// Both authored shapes render the same: C2's content row (text | optional picture), or the
// one-column rows (an optional picture row, then the text). Viewport rows may precede either.
const isContentRow = (row) => row?.children.length > 1;
const hasPicture = (el) => !!el.querySelector('picture, img');

// Splits C2's content row into the one-column shape; a media cell without a picture is dropped.
function splitContentRow(row) {
  const media = row.children[1];
  media.remove();
  if (!hasPicture(media)) return null;
  const imageRow = createTag('div', null, media);
  row.before(imageRow);
  return imageRow;
}

function decorate(container) {
  const [first] = container.children;
  const imageRow = isContentRow(first) ? splitContentRow(first) : first;
  [...container.children].forEach((row) => {
    const isImage = row === imageRow && hasPicture(row);
    row.classList.add(isImage ? 'ai-summary-image' : 'ai-summary-content');
    if (!isImage) decorateBlockText(row, { heading: '5', body: 'lg' });
  });
}

export default function init(el) {
  decorateViewportContent(el, decorate);
}
