/**
 * Inline styles of the HTML in a `foreignObject`.
 * @module html-style
 * @license MIT
 */

// Properties that format text and lay out a label. None of them accepts a file, whatever its value is,
// not even one that comes from a variable. `position` and `z-index` are missing,
// because they could put a label over the editor.
const properties = [
  // Text
  'color', 'direction', 'font', 'font-family', 'font-feature-settings', 'font-kerning', 'font-size', 'font-size-adjust',
  'font-stretch', 'font-style', 'font-variant', 'font-variant-caps', 'font-variation-settings', 'font-weight', 'hyphens',
  'letter-spacing', 'line-height', 'list-style-position', 'list-style-type', 'overflow-wrap', 'tab-size', 'text-align',
  'text-align-last', 'text-decoration', 'text-decoration-color', 'text-decoration-line', 'text-decoration-style',
  'text-decoration-thickness', 'text-indent', 'text-orientation', 'text-overflow', 'text-shadow', 'text-transform',
  'text-underline-offset', 'text-wrap-mode', 'unicode-bidi', 'vertical-align', 'white-space', 'white-space-collapse',
  'word-break', 'word-spacing', 'writing-mode',
  // Boxes
  'background-color', 'border', 'border-color', 'border-style', 'border-width',
  'border-top', 'border-top-color', 'border-top-style', 'border-top-width',
  'border-right', 'border-right-color', 'border-right-style', 'border-right-width',
  'border-bottom', 'border-bottom-color', 'border-bottom-style', 'border-bottom-width',
  'border-left', 'border-left-color', 'border-left-style', 'border-left-width',
  'border-radius', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius',
  'box-shadow', 'box-sizing', 'height', 'max-height', 'min-height', 'width', 'max-width', 'min-width',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'isolation', 'mix-blend-mode', 'opacity', 'outline', 'overflow', 'overflow-x', 'overflow-y', 'visibility',
  // Layout
  'align-content', 'align-items', 'align-self', 'clear', 'column-count', 'column-gap', 'column-width', 'display',
  'flex', 'flex-basis', 'flex-direction', 'flex-grow', 'flex-shrink', 'flex-wrap', 'float', 'grid-auto-columns',
  'grid-auto-flow', 'grid-auto-rows', 'grid-column', 'grid-row', 'grid-template-areas', 'grid-template-columns',
  'grid-template-rows', 'justify-content', 'justify-items', 'justify-self', 'order', 'row-gap', 'transform', 'transform-origin'
]

// A style sheet can use a variable as a picture. A backslash can hide the name of a function.
const namesFile = /\\|\/\/|(url|src|image|image-set)\(/i

/**
 * Removes everything from the inline style of an HTML element that does not format or lay out its content.
 * @function module:html-style.filterHtmlStyle
 * @param {HTMLElement} elem
 * @returns {void}
 */
export const filterHtmlStyle = (elem) => {
  const { style } = elem
  const read = name => [style.getPropertyValue(name), style.getPropertyPriority(name)]
  const variables = Array.from(style).filter(name => name.startsWith('--') && !namesFile.test(style.getPropertyValue(name)))
  const kept = [
    // `background` can also hold a picture. As the value of `background-color`, only a color is valid.
    ['background-color', ...read('background')],
    ...[...variables, ...properties].map(name => [name, ...read(name)])
  ]
  elem.removeAttribute('style')
  for (const [name, value, priority] of kept) {
    if (value) style.setProperty(name, value, priority)
  }
}
