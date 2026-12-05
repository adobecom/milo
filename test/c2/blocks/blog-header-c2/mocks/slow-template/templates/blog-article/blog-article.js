// The template module, held back as a slow network would hold it.
window.slowTemplate?.started();
await window.slowTemplate?.loaded;
