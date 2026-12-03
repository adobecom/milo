/*
 * Template: forge-blog-article
 * The template is mostly its stylesheet, forge-blog-article.css; loadTemplate imports this module
 * beside it. Below 900px a comparison table keeps all its columns and scrolls sideways inside its
 * own box when they don't fit. While it scrolls, it takes keyboard focus and the name of the
 * heading before it, so a keyboard can scroll it too.
 */

const TABLE = 'main .comparison-table-c2';
const HEADING = 'main :is(h1, h2, h3, h4, h5, h6)';

const headingBefore = (table) => {
  const order = [...document.querySelectorAll(`${HEADING}, ${TABLE}`)];
  return order.slice(0, order.indexOf(table)).reverse()
    .find((el) => el.matches(HEADING) && !el.closest(TABLE));
};

function syncTableScroll(table) {
  const scrolls = getComputedStyle(table).overflowX === 'auto'
    && table.scrollWidth > table.clientWidth;
  if (!scrolls) {
    ['tabindex', 'role', 'aria-label'].forEach((name) => table.removeAttribute(name));
    return;
  }
  table.setAttribute('tabindex', '0');
  const name = headingBefore(table)?.textContent.trim();
  if (!name) return;
  table.setAttribute('role', 'region');
  table.setAttribute('aria-label', name);
}

// The tables are in the page before their block decorates them, and they resize when it does.
const tables = new ResizeObserver((entries) => {
  entries.forEach(({ target }) => syncTableScroll(target));
});
document.querySelectorAll(TABLE).forEach((table) => tables.observe(table));
