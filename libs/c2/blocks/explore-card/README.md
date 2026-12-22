# Explore Card

## Hero foreground media in Bento

Add `bento-hero` alongside `bento` on the section for hero foreground media
overrides. Ordinary Bento foreground images retain their existing sizing.

## Top-aligned copy and scrim in Bento

Combine `body-align-top` with `scrim` on an Explore Card inside a `bento`
section. The scrim is strongest at the top and fades downward behind the
top-aligned copy. The strongest tint covers the top 10% of the card, then
fades to transparent at 60% of the card height. It keeps the existing maximum
59% opacity, using black for `dark` cards and white otherwise.

Without `body-align-top`, the scrim remains strongest at the bottom.
`body-align-top` alone does not add a scrim.

## Link and button colors in Bento

Standalone text links use `--s2a-color-content-label`. Decorated buttons,
including `#_button-fill` CTAs with `show-link`, keep the shared button
colors for their theme and interaction state.

## Simple click in Bento

Author `Explore Card (simple-click)` inside a section whose layout includes
`bento`. Only the authored links and buttons are clickable; the card itself
is not a link.

Content links keep their normal decoration, keyboard focus, and authored
attributes. Buttons still use the standard strong/emphasis authoring. If
`show-link` is also present, `simple-click` takes precedence: no standalone
link conversion or `tabindex="-1"` is added.
Buttons receive `--s2a-spacing-xs` top spacing, matching show-link CTAs.

Card-wide hover effects are disabled, while links and buttons keep their
normal hover and focus styles. Existing Bento media visibility is unchanged.

Add the variant to the block heading, not a viewport marker. It applies to
all of that card's viewport content. Outside Bento sections, `simple-click`
has no effect and normal whole-card linking remains unchanged.
