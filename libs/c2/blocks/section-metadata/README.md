# C2 section metadata: product bento

The opt-in `product-bento` style composes existing C2 blocks for a product offer:
a centered introduction, a wide product card, a narrow dark card, and optional
plan links. It does not register a new block or change existing bento sections.
The page must use `foundation: c2`.

## Authoring

Place the following content in one section, in this order:

1. **Rich Content (center, bento-intro)**: eyebrow, semantic H2, offer copy, and
   primary/secondary CTA links.
2. **Base Card (bento-primary)**: copy in the first cell and artwork in the second.
   Use a semantic H3. An optional bold label followed by a list creates the
   separated feature area.
3. **Base Card (dark, bento-secondary)**: the same two-cell structure, with a
   semantic H3 and an optional primary CTA.
4. An optional ordinary paragraph containing plan links.

Start each card's copy with its product icon and **bold product name in the same
paragraph**. The resulting paragraph contains both a picture and a strong element.
This keeps base-card from moving the icon into the artwork as an overlay.
Decorative artwork and icons should have empty alt text when adjacent text already
provides their meaning.

Add these section metadata rows. The masonry row has three value cells, ordered
mobile, tablet, desktop. Include one span entry per content item.

| Key | Mobile / shared | Tablet | Desktop |
| --- | --- | --- | --- |
| style | container, bento, product-bento | | |
| masonry | full-width, full-width, full-width, full-width | full-width, full-width, full-width, full-width | full-width, span 8, span 4, full-width |

For DA pages, use one value cell per row instead. DA's preview conversion retains
only the first value cell of section metadata. Separate viewport keys preserve
all three settings:

| Key | Value |
| --- | --- |
| style | container |
| layout | bento, product-bento |
| masonry | full-width, full-width, full-width, full-width |
| masonry-tablet | full-width, full-width, full-width, full-width |
| masonry-desktop | full-width, span 8, span 4, full-width |

Milo restores these DA section attributes into the existing C2 metadata block
before loading the section. Bento classes may be authored in either `style` or
`layout`; both use the existing C2 styling handler.
A native metadata block takes precedence when present.
Omitted tablet values inherit mobile; omitted desktop values inherit tablet.

Omit the final span from each masonry value if there is no plan-links paragraph.
Do not add `stack-mobile`; that animation targets explore-card, not these cards.
Use normal authored strong/emphasis CTA formatting. The dark card's primary CTA
is styled white by this variant.

An [EDS-shaped example](../../../../test/c2/blocks/section-metadata/mocks/product-bento.html)
shows the structure without external assets. Replace its sample copy, destinations,
and placeholder images before using it as content.

## Behavior and review boundaries

- At 1280px and wider, the shared twelve-column grid assigns eight columns to the
  first card and four to the second. Gutters mean this is approximately, not
  exactly, a 2:1 width ratio.
- Below 1280px, the cards stack and artwork follows the copy. This is a functional
  fallback; only the 1920px Figma frame was supplied.
- The 600px desktop card height is a minimum so longer copy can grow.
- Only the visible links are interactive. This variant opts out of base-card's
  stretched link, automatic CTA arrow, and artwork hover/parallax effects.
- Tan/black backgrounds, artwork positions, and scrims match the supplied
  Photoshop/Creative Cloud design. Different artwork needs its own crop review.
- Existing base-card and bento behavior remains unchanged outside a section with
  both `bento` and `product-bento`.

This is an alternative to the standalone marquee implementation. Existing
`marquee-dual-card` content must be reauthored into this composition before using
this branch. Code alone does not migrate or upload the DA document.
