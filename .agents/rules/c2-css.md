---
paths: ["libs/c2/**/*.css"]
applyTo: "libs/c2/**/*.css"
---

# C2 CSS rules

Existing C2 CSS does not always follow these rules (raw `px` values, `min-width` media
queries). Don't copy those. Apply the rules to every line you
add or change.

## Rules

- Every color, spacing, font size, font weight, radius and border width uses a
  `--s2a-*` token (or a typography class; see `.agents/rules/c2.md`). Look tokens up in
  `libs/c2/styles/styles.css`, which pages load; `s2a-tokens.css` holds the same set.
  Prefer semantic tokens (`--s2a-color-content-subtle`) over raw scale ones
  (`--s2a-color-gray-600`).
- Never declare a `--s2a-*` property yourself. That namespace belongs to the Consonant S2A
  release: a nightly job (`.github/workflows/update-s2a-styles.*`) rebuilds the managed
  token rules in `styles.css` and `s2a-tokens.css` and opens a PR, so hand-added values
  get dropped or conflict (#7191). Need your own value? Use a block-prefixed custom
  property.
- Don't edit `s2a-tokens.css` or `libs/c2/styles/deps/`; they are generated.
- No token fits? Keep the Figma value, add `/* no token: <reason> */`, and list it in the
  PR for design to confirm. Don't invent tokens or silently round to the nearest one.
- Check that a token exists before you use it. `var()` with a name that doesn't exist
  fails silently. Color tokens are `--s2a-color-background-*`, `--s2a-color-content-*`,
  `--s2a-color-border-*` and so on; the `--s2a-bg-*` / `--s2a-text-*` names in the Figma
  skill's `design-tokens.md` don't exist.
- Typography and section-spacing tokens change size by themselves at 1024, 1280 and
  1440 px (`tokens.responsive.*` in `styles.css`). Don't redefine them per breakpoint.
  Only switch to a *different* token when the design uses a different one. Note: the
  token sizes change at 1024 px, not at the 768 px layout breakpoint.
- Mobile first. Breakpoints: `@media (width >= 768px)`, `(width >= 1280px)`,
  `(width >= 1440px)`. Don't use `min-width:` / `max-width:` syntax. Only add the
  breakpoints the design needs.
- Logical properties (`margin-inline-start`, `inset-inline-end`), not `left` / `right`.
  adobe.com has right-to-left locales.
- Scope every selector under the block class. Prefix block-level custom properties with
  the block name (`--figure-c2-gap`).
- No `!important` (the only exception is a `prefers-reduced-motion` override).
- Nesting: at most 3 levels. A child class that already starts with the block name
  (`.hero-banner-media`) is a top-level rule, not nested. Use `&` only when it joins the
  same element: `&:hover`, `&::before`, `&.is-open`, `&[aria-expanded="true"]`; for
  descendants write `.icon { … }`, not `& .icon { … }`. Most existing C2 CSS does it this way. Use `:is()` / `:has()` when they remove
  repetition.
- Don't nest a media query inside a class that JS toggles; WebKit doesn't re-apply it
  (#7191).
- Use whole pixels for borders and heights; fractional values render unevenly (#7191).
- `libs/c2/styles/styles.css` styles every C2 block on every C2 page. Change it only when
  the ticket needs it, and list which blocks are affected.

## Scroll animations

Use the `build-scroll-animation` skill for the full workflow. The rules:

- All scroll-driven animation CSS goes inside the existing
  `@supports (animation-timeline: view())` block in `libs/c2/styles/styles.css`, not in
  block CSS.
- Try, in order: compose existing `parallax-*` classes (`parallax-move-up
  parallax-opacity`); then a new class that only overrides `--parallax-*` variables;
  only then a new `@keyframes`. Catalog:
  `.claude/skills/build-scroll-animation/references/existing-animations.md`.
- Name new classes `parallax-*`. The shared `[class*="parallax-"]` rule and the
  reduced-motion rule then cover them. Another name needs its own
  `prefers-reduced-motion` override.
- Easing is `var(--parallax-easing)` unless the design asks for another curve.
- Animate `transform`, `opacity` and `filter`. Animating `width`, `height`, `margin`,
  `top` and so on re-lays out the page on every scroll frame; justify it in the PR.
- Use `animation-fill-mode: both`, the narrowest range that works, and at most 3
  separate timelines per component.
