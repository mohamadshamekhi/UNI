import sanitizeHtml from 'sanitize-html';

// NWS-08: rich text is cleaned on write with an allow-list. No scripts, styles, event handlers,
// iframes or javascript: links survive; links open safely in a new tab.

const OPTIONS: sanitizeHtml.IOptions = {
  // 'div' is allowed only so the browser's contentEditable line breaks survive: it is turned into 'p' below.
  allowedTags: ['p', 'div', 'br', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 's', 'a', 'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  allowedAttributes: { a: ['href', 'title', 'target', 'rel'], th: ['colspan', 'rowspan'], td: ['colspan', 'rowspan'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    // contentEditable (Chrome/Safari) wraps each new line in a div; without this it would be discarded
    // and every paragraph would run into the next one.
    div: sanitizeHtml.simpleTransform('p', {}, false),
    a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer nofollow' }, true),
  },
};

export const cleanHtml = (html: string) => sanitizeHtml(html, OPTIONS).trim();

/** Plain text for summaries, search and notification bodies. */
export const plainText = (html: string) => sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ').trim();
