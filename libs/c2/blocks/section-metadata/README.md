# Product marquee composition

Compose existing C2 blocks rather than authoring a separate marquee block.
The page metadata must contain `foundation: c2`.

For this light-background layout, also set page metadata `gnav-dark-font: true`.
This uses Federal navigation's existing dark-text mode for links, hover states,
and mobile menu icons. It belongs in page metadata, not section metadata;
no custom navigation CSS is needed.

## Sections and blocks

Keep these in three separate sections:

1. `rich-content (center, light, body-lg, button-lg, container, merch-moment)`
   for the eyebrow, page heading, body and buttons. Use one semantic `h1`.
2. `aside-c2 (light)` followed by `explore-card (dark, show-button, body-color-solid)` for
   the two cards.
3. Ordinary centered plan-link copy.

Use native static spacing variants for the surrounding sections:
`spacing-lg-static-top, spacing-xs-static-bottom` on the intro and
`spacing-xs-static-top, spacing-3xl-static-bottom` on the plan links.
Scaled variants such as `spacing-xl-top` use responsive section spacing,
not the similarly named fixed spacing token.

Do not put the cards in the intro section. The native `merch-moment` treatment
places its section's content children in the same grid row.

In the card section, author this section metadata:

| Key | Mobile | Tablet | Desktop |
| --- | --- | --- | --- |
| style | container, spacing-none | | |
| layout | bento, product-marquee | | |
| masonry | full-width, full-width | full-width, full-width | span 8, span 4 |

`style` and `layout` each have one value cell. Only `masonry` has three value
cells. Do not create separate mobile/tablet/desktop metadata keys.

For `aside-c2`, put text in the first row's first cell and the poster in its
second cell. A product image followed by the product name in the first
paragraph uses the native product lockup. Use a heading, body or list, and
a final plain link. The existing renderer supplies the foreground and media.
Author checkmarks as decorative images inside a semantic list, not font glyphs.
The composition supports both inline list images and AEM's paragraph-wrapped
image/text structure. Export the complete media artwork for the video poster,
not one of its decomposed background image fills.

To set an aside foreground or Explore Card media focal point, add a separate
paragraph directly beneath the image/video poster in the same media cell:

```html
<picture><img src="./poster.png" alt="Poster description"></picture>
<p>right, bottom</p>
```

This reuses the C1/C2 focal-point convention: horizontal position first, then
vertical position, separated by a comma. Keywords such as `right, bottom` and
percentages such as `25%, 75%` are supported. For video, keep the native MP4
image-alt authoring below and put the position paragraph beneath its poster.
The valid position paragraph is consumed; other foreground text is preserved.
Omit it to retain the default media treatment. Native viewport-specific media
cells may each specify their own position.

This controls the crop where the layout uses `object-fit: cover`, not the
placement or size of the media column.

For `explore-card`, put text and its single destination link in the first row's
first cell and the background color in its second cell. Put the artwork in
the second row. The `show-button` variant preserves the authored CTA as a
noninteractive button-shaped span inside the native whole-card anchor.
Emphasis retains the native button treatment; a plain link uses an outline
button. Do not author additional links or buttons inside this card.
Use the existing `body-color-solid` variant so copy keeps adequate contrast
where it overlaps the artwork in narrower desktop cards.

Explore Card focal points work in either the first row's background cell or
the second row's foreground cell. Positions are consumed before background
viewport assignment, so a coordinate paragraph is not a second background.
Explicitly positioned media fills its frame. In this composition, a positioned
foreground uses `cover` instead of the default Figma stretch so cropping can
respond to the focal point. Unconfigured artwork keeps its existing treatment.

The tested DA/AEM round trip strips block-level `lang` and list `role` attributes.
Verify rendered language and list semantics instead of relying on source annotations.

For a white filled CTA on the dark card, use the existing native button
fragment, not composition-specific button colors:

```html
<strong><a href="/creativecloud.html#_button-fill">Essai gratuit</a></strong>
```

Native button decoration consumes the fragment. The actual card destination
remains `/creativecloud.html`.

## Responsive behavior

The `product-marquee` layout is opt-in. Other bento sections and block
variants retain their existing defaults.

| Width | Cards | Aside media and controls | Explore artwork |
| --- | --- | --- | --- |
| Below 768px | Stacked | Hidden | Hidden |
| 768-1023px | Stacked | Hidden | Visible |
| 1024px and above | Approximately 2:1 | Visible | Visible |

The scoped 1024px rule bridges the native masonry tablet/desktop switch at
1280px. Native metadata continues to assign the responsive span classes.
The composed references retain blank space below copy, so the cards use
minimum heights of 384px, 432px and 480px respectively. Longer content can
grow rather than being clipped.
The adjacent merch-moment intro retains the requested native `body-lg` size
with a wider measure than its default body width. Solid intro backgrounds
fill the section instead of merch-moment's image-only second row.

## Native video

Use the existing image-alt video authoring convention:

```text
https://example.com/demo.mp4#_autoplay_viewportplay_respect-motion|Description of the video poster
```

Replace the example with an approved absolute MP4 URL and use an actual
poster image. The existing image-link decorator creates the native video.

`_autoplay_viewportplay` uses muted inline looping playback, the native
pause/play control and the shared viewport observer. The optional
`_respect-motion` flag prevents that observer from automatically starting
video when reduced motion is requested. Manual playback remains available,
and native manual pause intent survives viewport re-entry.

Hiding the entire aside media area also hides its control and allows the
existing viewport observer to pause playback. This does not guarantee that
no media bytes have been requested, particularly after a resize.
