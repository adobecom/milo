import init from '../../../../../../../libs/c2/blocks/forge-blog-side-navigation/forge-blog-side-navigation.js';

// The real navigation module, held back as a slow network would hold it. A module evaluates once
// per page, so each test that holds it routes the block to its own copy of this file.
window.slowNavigation?.started();
await window.slowNavigation?.loaded;

export default init;
