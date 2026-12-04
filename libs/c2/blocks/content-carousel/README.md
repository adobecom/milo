# Content Carousel

A C2 section carousel for existing blocks. Carousel C2 and C1 Carousel are unchanged.

## Authoring

Use the same connected-section pattern as Carousel C2:

1. In a separate full-width section, author a **Content Carousel** table with
   one row: the unique carousel key in the first cell, its accessible name in
   the second. Use section spacing as needed; do not put `container` on this
   configuration section.
2. Author each slide as a separate section containing its normal block(s).
3. Add Section Metadata to each slide: `carousel` in the first cell and the
   exact matching key in the second. Use a unique key per carousel and keep
   connected sections within the same page or fragment.

Slides retain their original nodes, content, backgrounds and block behavior.
Slide-section `container` horizontal padding is removed because the carousel
provides the outer grid alignment. Other section styling remains authored.
One slide, or fewer slides than the visible count, renders without navigation.
There is no authored slide-count limit.

### Variants

| Variant | Behavior |
| --- | --- |
| `show-1` through `show-6` | Full-slide count at 768px and above; default `show-1`. Mobile always shows one full slide. |
| `advance-page` | Advance by the visible count, rather than one slide. |
| `no-peek` | Clip at the content grid instead of revealing neighboring slides in the page gutters. |

Use the standard C2 `Mobile-viewport (...)`, `Tablet-viewport (...)` and
`Desktop-viewport (...)` delimiter rows to vary these options. Repeat the
configuration key/name row after each delimiter; normal C2 empty-cell
inheritance applies. For example:

| Content Carousel | |
| --- | --- |
| Mobile-viewport (show-1) | |
| stories | Customer stories |
| Tablet-viewport (show-2) | |
| stories | Customer stories |
| Desktop-viewport (show-3, advance-page, no-peek) | |
| stories | Customer stories |

Delimiter rows must have **one cell**, not two. Put viewport-specific options
on the delimiters, and only common variants on the block heading. Below 768px,
the carousel always shows one full slide, regardless of authored `show-*`
variants. Peeking remains independently authorable, and `advance-page` advances
one slide on mobile. Authored counts resume at 768px. With only Mobile/Desktop
groups, the Desktop group starts at 1280px, following shared C2 behavior.

### Accessible/localized labels

After the configuration key/name row, optional two-cell rows override the
following labels. Translate them along with the carousel name:

| Row key | Default text |
| --- | --- |
| previous label | Previous slide |
| next label | Next slide |
| slide label | Slide {index} of {total} |
| position label | Slides {start}-{end} of {total} |
| carousel description | carousel |
| slide description | slide |

Preserve the brace-delimited replacement tokens when translating.
When a visible group wraps past the last slide, its individual translated
slide labels are announced in visual order instead of an ambiguous range.

## Interaction and layout

- Previous/next, track-focused arrow keys, Home/End, and mouse/touch swiping
  are supported. Child links, form keys and media controls keep their normal behavior.
- All inputs use the same continuous loop. Mouse, touch and pen dragging share
  one pointer handler (`touch-action: pan-y` leaves vertical page scrolling to
  the browser); touchpad and wheel scrolling stay native. Original slides are recycled outside the visible area,
  without cloning or moving their DOM nodes. Drag release animates to its
  destination rather than enabling native snapping mid-gesture. Repeated
  button presses are queued; direct manipulation interrupts the animation.
  Reduced motion disables programmatic animation. Mouse clicks retain normal
  focus behavior and text remains selectable unless a horizontal drag starts.
- Single-step navigation keeps every window full across the boundary:
  six slides with `show-3` continue 4-5-6, 5-6-1, 6-1-2, then 1-2-3.
  Page navigation keeps the final group incomplete: eight slides with
  `show-3, advance-page` produce 1-3, 4-6, 7-8, then 1-3.
- Neighboring slides peek into the gutters, without horizontal page overflow.
  At initial load the start-side peek is hidden; it reveals smoothly on the
  first navigation and remains visible afterward. RTL mirrors the hidden side.
  On small rings, the peek area is limited to the spare slide space so the
  same original slide is never needed at both edges simultaneously.
  RTL reverses horizontal movement and arrows, not the authored slide order.
- A single CSS grid row equalizes slide-section heights to the tallest content,
  including late-loading media. It does not force fixed-height child blocks
  to stretch, restyle child internals or align their CTAs.
- Only the current full-slide group is keyboard/screen-reader accessible.
  Wrapped groups retain their visual reading and keyboard order.
  Native videos pause when their slide leaves the scrollport; navigation
  does not automatically resume them. Embedded players are not controlled.

## Shared core

`libs/utils/carousel.js` accepts a grid-based scroll track, its original slide
wrappers, `onChange` and optional `onPause(video, wasPlaying)` callbacks. The latter
also runs for already-paused offscreen media to suppress shared autoplay
handlers without toggling an already-paused control. It returns `next`,
`previous`, `refresh({ visible, page })`, and `destroy`. The caller owns
authoring, labels, controls and styles. Quick Actions can use this core
without adopting the connected-section authoring model.
The core observes both track and slide sizing and refreshes after layout,
including when an initially hidden carousel is revealed or its styles arrive.
If the browser has not updated the scroll range yet, it reapplies the initial
position on the next frame, without a loading timer or per-frame layout reads.
For peeking, the caller's CSS maps `--carousel-clip-start` and
`--carousel-clip-end` to physical sides using the track's `is-clipped` and
`is-rtl` classes, as shown in this block's stylesheet.
