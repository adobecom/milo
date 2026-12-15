# Marquee dual card

A centered offer, two promotional cards, and optional footer links.
The block requires `foundation: c2` metadata.

Author a two-column table with a `marquee-dual-card` header:

1. Introduction text and CTAs | background color.
2. Primary card icon, product name, heading, body, CTA, and optional feature list | background color.
3. Empty (merge with the primary text cell above) | primary artwork.
4. Secondary card icon, product name, heading, body, and CTA | background color.
5. Empty (merge with the secondary text cell above) | secondary artwork.
6. Footer links | empty.

Artwork rows and the footer are optional. EDS emits each merged media
sub-row as a single-cell row. Icons use the standard authored SVG-link
pattern. CTAs use `strong` for filled and `em` for outlined links.
The secondary card uses the C2 dark theme and a filled inverse CTA.
Headings retain their authored semantic levels; the introduction uses
`heading-2` styling and card titles use `heading-6`.

The supplied Figma frame is 1920px wide. Cards are stacked below 1280px
and displayed in a 2:1 grid above that width. Smaller viewports use the
same content, with artwork below the copy, not inferred viewport-specific
copy or assets.

Local code must be served with the draft content to test this block.
Uploading or previewing the content alone does not deploy its JavaScript
or CSS.
