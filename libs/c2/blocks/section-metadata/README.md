# C2 Section Metadata

## Masonry spans

Masonry layouts support `span-1` through `span-12`. Below 768px, these cards
span all six mobile columns. At 768px and above, each card uses its authored
span in the twelve-column grid.

Supporting spans 7 through 12 is a shared grid change, not a Bento variant.
Existing pages authoring those spans can change layout.

## Bento hero

Add `bento-hero` to a section's layout alongside `bento` to opt in to the
hero presentation. Other Bento sections retain their existing styling.

The hero styling aligns product lockups, makes feature lists bulletless
with flex alignment, fills background media height, and centers paragraphs
in the section's direct `.content` wrappers. At 768px and above it sets
Explore Card content to a minimum height of 450px and removes the auxiliary
media slot's fixed aspect ratio. Existing larger-breakpoint rules still
apply.
