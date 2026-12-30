export default class TabletSplit {
  constructor(page) {
    this.page = page;

    this.viewportContentHeading = page.locator('main .section .rich-content.viewport-content h3');
    this.splitSection = page.locator('main .section:has(.rich-content.split-metadata)');
  }
}
