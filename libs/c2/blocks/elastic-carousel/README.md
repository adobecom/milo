# Elastic Carousel

Card headings and descriptions remain fully visible without hover or focus,
including when users override text spacing.

Card media (`video` and `img`) uses a 4:3 aspect ratio based on the expanded or
active card width. Resting and inactive cards share that same media height and
crop via `object-fit: cover`, so interaction does not change the carousel height
or shift content below it.

On mouse-enabled desktop layouts (`>= 1280px` with `hover: hover`), hovering or
focusing a card expands it in place while header and footer copy fills the card
width and reserves room for the footer arrow.

On mobile (`< 768px`), tablet (`768px–1279px`), and large touch devices
(`hover: none`), the block renders as a centered, infinite-loop horizontal
carousel with full-size cards (no active/inactive width scaling), `24px`
content padding, and left/right control arrows below the track. Users can
swipe/drag, click the previous/next arrow controls, or tap an inactive card to
center and activate it; tapping the active card navigates to its link. The
active card autoplays its video while in view and rewinds when deactivated.

