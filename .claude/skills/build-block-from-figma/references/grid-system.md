# Grid System Reference

The C2 layout grid is defined primarily in
`libs/c2/blocks/section-metadata/section-metadata.css`.
The `.container` class is typically already applied on the page by the
time a block renders — blocks do not add it themselves, but must
understand how it constrains their layout.

---

## Breakpoints & column counts

| Name | Range | Columns | Typical use |
|------|-------|---------|-------------|
| **S** (small) | 0 – 767 px | 6 | Mobile.  Simplified, single-column layouts. |
| **M** (medium) | 768 – 1279 px | 12 | Tablet.  "Tablet-desktop" feel. |
| **L** (large) | 1280 – 1440 px | 12 | Standard desktop range. |
| **XL** (extra-large) | 1441 px + | 12 | HD / stress-test (e.g. 2560 px). |

M can be split at **1024 px** into tablet portrait (768–1023) and
tablet landscape (1024–1279) through **authoring only**: per-viewport
block content (`tablet-portrait-viewport` / `tablet-landscape-viewport`,
see `viewport-content.md`) and per-viewport section metadata
(`tablet-split`, see below).  The grid and block CSS breakpoints don't
change; don't add a 1024 px media query to block CSS unless the Figma
design needs a layout that authoring alone can't produce.

Use **mobile-first** overrides with modern syntax:

```css
/* base = S (mobile) */
@media (width >= 768px)  { /* M */ }
@media (width >= 1280px) { /* L */ }
@media (width >= 1440px) { /* XL */ }
```

Never use `min-width:` / `max-width:` shorthand.

---

## Container variants

| Class | Behaviour |
|-------|-----------|
| `.container` | max-width **1920 px** content area. Fixed side margins on mobile, percentage based above |
| `.container.fixed` | max-width **1920 px** content area. Fixed side margins on all viewports |
| `.container.fluid` | No max-width cap (stretches to **2560 px** max). |


Blocks should respect whichever container they are placed inside.
Do not hardcode max-width on a block unless explicitly required by
the Figma design.

---

## Multi-column distribution (n-up)

Applied on the **section** wrapping the blocks, not on the blocks
themselves.  The classes are:

| Class | Behaviour |
|-------|-----------|
| `.two-up` | 2 blocks per row |
| `.three-up` | 3 blocks per row |
| `.four-up` | 4 blocks per row |

These are handled at the section/grid level.  Blocks should be built
to work at any width — they will be placed into n-up layouts by the
page author.

---

## Grid-width classes

Classes like `.grid-width-4`, `.grid-width-6`, `.grid-width-8`, etc.
constrain a block or section to span a specific number of grid columns.
These are also applied externally, not inside the block itself.

---

## Masonry layouts

In masonry configurations, individual items can span a set number of
columns using grid-column spans.  The masonry grid itself is defined
at the section level.  Blocks inside a masonry layout should be
flexible and not assume a fixed width.

The section's `masonry` metadata row assigns a class per item:
`span N` → `.grid-span-N`, plus `full-width` and `half-width`.

| Class | S (6 columns) | M / L / XL (12 columns) |
|-------|---------------|-------------------------|
| `.grid-span-1` … `.grid-span-12` | full width (span 6) | span 1 … 12 |
| `.grid-half-width` | span 3 | span 6 |
| `.grid-full-width` | full width | full width |

---

## Per-viewport section metadata

Section metadata rows (`style`, `layout`, `masonry`, `background`)
accept one column per viewport:

| Columns | Applied to |
|---------|-----------|
| 1 | every viewport |
| 2 | mobile · tablet + desktop |
| 3+ | mobile · tablet · desktop (extra columns ignored) |
| 4+ with `section-metadata (tablet-split)` | mobile · tablet portrait (768–1023) · tablet landscape (1024–1279) · desktop (extra columns ignored) |

Each row is resolved independently, so rows in the same section can
use different column counts.  Without the `tablet-split` variant,
4-column rows keep the 3-viewport mapping.

---

## Key takeaway for block authors

Blocks should be **width-agnostic**.  They sit inside a container
and/or n-up grid that controls their outer width.  A block's CSS
should use relative units, percentages, or flex/grid to fill its
allocated space — never assume a fixed pixel width.
