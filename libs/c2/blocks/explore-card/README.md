# Explore Card

## Foreground right

Author `Explore Card (foreground-right)` to put foreground media beside the
copy without changing other Explore Cards.

Use the existing rows:

```text
| Copy             | Background (optional) |
| Foreground media (merged cell)           |
```

Keep the foreground row merged in each viewport group. Mixing a merged
mobile row with a two-cell tablet row can inherit mobile media into the
blank first cell and render both foregrounds.

At widths of 768px and above, copy is on the left and media on the right,
with a 5:6 column ratio and the page grid gutter between them. On mobile,
copy comes first and media follows underneath. Copy stays top-aligned;
this variant does not add vertical centering.

The foreground uses its own layout space rather than overlaying the copy.
On tablet/desktop, media stretches to the card's inner height, excluding
the content padding. It follows the rendered card height and any `min-height`
set on the card or its content, rather than using a fixed media height.
Images and videos fill that frame with centered `object-fit: cover`: they
preserve their proportions without stretching, and excess content is cropped
as the frame narrows. On mobile, media keeps its natural aspect-ratio height
below the copy.
Backgrounds, card tracking links, and `show-link` retain their existing
behavior. Cards with no foreground retain the default layout.

Foreground video controls stay above the stretched `show-link` overlay, so
play/pause clicks do not activate the card link. The copy and other card
areas remain clickable.

The variant can also be included in a viewport marker, for example
`Desktop-viewport (foreground-right)`. Other viewport groups without the
variant retain the default Explore Card layout.

The separate [Bento hero section styling](../section-metadata/README.md#bento-hero)
controls feature-list presentation; it is not enabled by `foreground-right`.
