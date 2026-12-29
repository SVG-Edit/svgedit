/**
 * Inline styles of the HTML in a `foreignObject`.
 * @module html-style
 * @license MIT
 */

// Properties that lay out and format text. There is no `position`, because it could put a label over the editor.
const properties = new Set([
  'box-shadow', 'box-sizing', 'clear', 'color', 'color-scheme', 'direction', 'display', 'float', 'height', 'hyphens',
  'isolation', 'letter-spacing', 'line-height', 'mix-blend-mode', 'opacity', 'order', 'row-gap', 'tab-size', 'transform',
  'transform-origin', 'unicode-bidi', 'vertical-align', 'visibility', 'white-space', 'white-space-collapse', 'width',
  'word-break', 'word-spacing', 'word-wrap', 'writing-mode'
])
const propertyGroups = /^(align|background|border|column|flex|font|gap|grid|justify|list-style|margin|max|min|outline|overflow|padding|place|text)(-|$)/
// Values that can load a file
const loadsFile = /(url|src|image|image-set|cross-fade)\(/i

/**
 * Takes the inline style off an HTML element.
 * @function module:html-style.takeHtmlStyle
 * @param {HTMLElement} elem
 * @returns {string} What can stay of it, or an empty string
 */
export const takeHtmlStyle = (elem) => {
  const { style } = elem
  if (!style) return ''
  for (const name of Array.from(style)) {
    const allowed = properties.has(name) || propertyGroups.test(name)
    if (!allowed || loadsFile.test(style.getPropertyValue(name))) style.removeProperty(name)
  }
  const { cssText } = style
  elem.removeAttribute('style')
  return cssText
}
