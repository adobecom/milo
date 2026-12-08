# hero-c2

## Authoring

Two rows, read by position. The left cell is merged down across both rows and split by lines containing only `+++`.

```
| text   | media-bg |
| +++    |----------|
| widget | media    |
| +++    |          |
| footer |          |
```

- **text**: eyebrow paragraph, heading, body. The eyebrow is the paragraph directly before the heading and may include an SVG product icon link. The heading comes first in the DOM; `order: -1` shows the eyebrow above it.
- **widget**: optional, after the first `+++`. Plain text and buttons by default. The `merch` variant builds merch content with `libs/c2/utils/merch-widget`; the `event` variant lays out dates (below).
- **footer**: optional paragraphs below the widget, after the second `+++`.
- **media-bg**: image, video, or a CSS color/gradient as plain text. It fills the media area.
- **media**: optional image or video, centered over the media-bg. It is the last cell of the second row.

The media comes before the media-bg in the DOM, so keyboard focus reaches the media first. A video media-bg keeps its pause button above the media, and `media-v-end` and the bleeding variants move that button to the top left.

Empty cells render nothing.

## Variants

- `short`: from 900px, the block is at least 600px tall instead of 820px. It still grows with its content.
- `content-sm`, `content-md`, `content-lg`: the content takes 4, 5, or 6 columns; the media area takes the rest after a 1-column gap. `content-md` is the default.
- Media-bg layout: contained by default, with rounded corners. The others have square corners.
  - `media-bg-full-height`: from 900px, the media-bg runs from the top of the screen, behind the nav, to the bottom of the block, and to the edge of the block's grid. The media stays below the nav.
  - `media-bg-full-width`: like `media-bg-full-height`, but the media-bg always runs to the right edge of the screen.
  - `media-bg-bleeding-right`: the media-bg keeps its own aspect ratio and runs past the right edge of the screen.
  - `media-bg-bleeding-bottom-right`: like `media-bg-bleeding-right`, and also past the bottom of the block.
- `media-md`, `media-lg`, `media-xl`, `media-full`: the media is 33% (`media-md`, the default, same as no variant), 50%, 75%, or 100% of the media area wide, and at least 250px (never wider than the media area). The media never grows the media area: a media taller than the area scales down to fit it and stays against the edge set by its placement variants.
- `media-v-start`, `media-v-end`, `media-h-start`, `media-h-end`: place the media at the start or end of the media-bg, vertically or horizontally. Combine one of each for a corner. The media is centered on any axis without a variant.
- `headline-wrap-balance`, `headline-wrap-pretty`, `subcopy-wrap-balance`, `subcopy-wrap-pretty`: set `text-wrap` on the heading or the subcopy (the paragraphs of the text cell other than the eyebrow). Without them the heading balances and the subcopy is pretty.
- `headline-char-12`, `headline-char-16`, `headline-char-32`: cap the heading at 12, 16, or 32ch instead of the default 24ch. `subcopy-char-48`, `subcopy-char-64`: cap the subcopy at 48 or 64ch instead of the default 56ch. The cap sits inside the content column, so the text is as wide as the smaller of the two.
- `glassy`: puts a contained or bleeding media-bg in a translucent, blurred frame with a thin edge, shadow and rounded corners.
- `merch`, `event`: block-level only. Set them on the block name, not on a viewport marker.

### Event widget

Each bold-only paragraph starts a date; the paragraphs after it, up to the next bold date or the buttons, are its details. Dates sit side by side and wrap when there is no room.
