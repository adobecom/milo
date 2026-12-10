import { DA_ORIGIN, SUCCESS_CODES } from './constants.js';
import { getFileExtension } from './utils.js';

const CONTENT_DA_HOSTS = new Set(['content.da.live', 'stage-content.da.live']);

function getSrcsetUrls(srcset) {
  const urls = [];
  let index = 0;
  while (index < srcset.length) {
    while (index < srcset.length && (/\s/.test(srcset[index]) || srcset[index] === ',')) index += 1;
    if (index >= srcset.length) break;

    const start = index;
    while (index < srcset.length && !/\s/.test(srcset[index])) index += 1;
    let url = srcset.slice(start, index);
    let hasTrailingComma = false;
    while (url.endsWith(',')) {
      url = url.slice(0, -1);
      hasTrailingComma = true;
    }
    if (url) urls.push(url);
    if (!hasTrailingComma) {
      let parentheses = 0;
      while (index < srcset.length) {
        const character = srcset[index];
        if (character === '(') parentheses += 1;
        if (character === ')' && parentheses > 0) parentheses -= 1;
        if (character === ',' && parentheses === 0) {
          index += 1;
          break;
        }
        index += 1;
      }
    }
  }
  return urls;
}

function getEmbeddedMediaReferences(content, sourceSitePath, destinationSitePath) {
  const references = new Map();
  const doc = new DOMParser().parseFromString(content, 'text/html');
  doc.querySelectorAll('[src], [href], [srcset]').forEach((element) => {
    ['src', 'href', 'srcset'].forEach((attribute) => {
      const value = element.getAttribute(attribute);
      if (!value) return;
      const urls = attribute === 'srcset' ? getSrcsetUrls(value) : [value];
      urls.forEach((rawUrl) => {
        let url;
        try {
          url = new URL(rawUrl);
        } catch {
          return;
        }
        if (url.protocol !== 'https:' || !CONTENT_DA_HOSTS.has(url.hostname)) return;
        if (!url.pathname.startsWith(`${sourceSitePath}/`) || !getFileExtension(url.pathname)) return;

        const sourcePath = url.pathname;
        const destinationPath = sourcePath.replace(sourceSitePath, destinationSitePath);
        const destinationUrl = new URL(url.href);
        destinationUrl.pathname = destinationPath;
        references.set(rawUrl, {
          sourcePath,
          destinationPath,
          destinationUrl: destinationUrl.href,
        });
      });
    });
  });
  return references;
}

/**
 * Copies DA-hosted media (e.g. images in hidden `.docname/` folders, which the
 * DA list API never returns) referenced by HTML between two repos.
 * Each media file is copied at most once per instance.
 */
class EmbeddedMediaCopier {
  constructor({ requestHandler, sourceSitePath, destinationSitePath }) {
    this.requestHandler = requestHandler;
    this.sourceSitePath = sourceSitePath;
    this.destinationSitePath = destinationSitePath;
    this.mediaCopies = new Map();
  }

  copyMedia({ sourcePath, destinationPath }) {
    if (!this.mediaCopies.has(destinationPath)) {
      this.mediaCopies.set(destinationPath, (async () => {
        const response = await this.requestHandler.daFetch(`${DA_ORIGIN}/source${sourcePath}`);
        if (!response.ok) {
          return {
            statusCode: response.status,
            errorMsg: `Failed to fetch embedded media ${sourcePath}`,
          };
        }
        const fileExt = getFileExtension(sourcePath).toLowerCase();
        return this.requestHandler.uploadContent(
          destinationPath,
          await response.blob(),
          fileExt,
        );
      })());
    }
    return this.mediaCopies.get(destinationPath);
  }

  /**
   * @returns {Promise<{ urlReplacements: Map<string, string> } |
   *   { error: { statusCode: number, errorMsg: string } }>}
   */
  async copyReferencedMedia(content) {
    const references = getEmbeddedMediaReferences(
      content,
      this.sourceSitePath,
      this.destinationSitePath,
    );
    const urlReplacements = new Map();
    const errors = [];
    let failureStatusCode = 0;
    for (const [rawUrl, reference] of references) {
      try {
        const status = await this.copyMedia(reference);
        if (SUCCESS_CODES.includes(status.statusCode)) {
          urlReplacements.set(rawUrl, reference.destinationUrl);
        } else {
          failureStatusCode ||= status.statusCode;
          errors.push(`${reference.sourcePath}: ${status.errorMsg || status.statusCode}`);
        }
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        errors.push(`${reference.sourcePath}: ${error.message}`);
      }
    }
    if (errors.length) {
      return {
        error: {
          statusCode: failureStatusCode,
          errorMsg: `Failed to copy embedded media: ${errors.join('; ')}`,
        },
      };
    }
    return { urlReplacements };
  }
}

export default EmbeddedMediaCopier;
