// blog-article template script; loadTemplate imports it beside blog-article.css.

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

// The tables exist before their block decorates them, and resize when it does.
const tables = new ResizeObserver((entries) => {
  entries.forEach(({ target }) => syncTableScroll(target));
});
document.querySelectorAll(TABLE).forEach((table) => tables.observe(table));
