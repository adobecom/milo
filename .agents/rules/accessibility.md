---
paths: ["libs/blocks/**", "libs/c2/**", "libs/features/**"]
applyTo: "libs/blocks/**,libs/c2/**,libs/features/**"
---

# Accessibility rules

Target: WCAG 2.2 AA. These are the patterns Milo PRs get wrong;
general WCAG knowledge still applies.

- **Native elements.** `<button>` for actions, `<a href>` for navigation. No click
  handlers on `div` or `span`.
- **Names come from visible text.** Add `aria-label` only when there is no visible text
  (icon-only buttons). Take it from placeholders (`replaceKey`), never hard-coded
  English. Don't invent labels that repeat or replace visible text; keep an authored
  `aria-label` when there is one (#7172).
- **State.** `aria-expanded` on controls that open and close something, `aria-pressed`
  on toggle buttons such as play/pause (#7149). Update the label when the action
  changes.
- **Hidden means hidden for everyone.** Closed menus, drawers and panels use `hidden` or
  `display: none`, not just `opacity: 0` or moving off-screen; otherwise screen readers
  and axe still reach them (#7204). Decorative icons and images get `aria-hidden="true"`
  or `alt=""`.
- **Visible focus.** Never remove the focus outline without a replacement. In C2, build
  the focus ring from tokens (`--s2a-border-width-md`), not raw `px` (#7191).
- **Dialogs.** Reuse the shared modal (`libs/blocks/modal/`, `libs/c2/blocks/modal/`); it
  handles focus on open and close. Don't build your own.
- **Motion.** Respect `prefers-reduced-motion` (details in `.agents/rules/c2.md`).
