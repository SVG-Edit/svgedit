/**
 * Inline styles of the HTML in a `foreignObject`.
 * @module html-style
 * @license MIT
 */

const sides = ['', '-top', '-right', '-bottom', '-left', '-block', '-block-start', '-block-end', '-inline', '-inline-start', '-inline-end']
const corners = ['', '-top-left', '-top-right', '-bottom-right', '-bottom-left', '-start-start', '-start-end', '-end-end', '-end-start']

// Properties that format text and lay out a label. None of them accepts a file, whatever its value is,
// not even one that comes from a variable. `position` and `z-index` are missing,
// because they could put a label over the editor.
const properties = new Set([
  // Text
  'color', 'direction', 'font', 'font-family', 'font-feature-settings', 'font-kerning', 'font-optical-sizing', 'font-size',
  'font-size-adjust', 'font-stretch', 'font-style', 'font-variant', 'font-variant-caps', 'font-variant-ligatures',
  'font-variant-numeric', 'font-variation-settings', 'font-weight', 'hyphens',
  'letter-spacing', 'line-height', 'list-style-position', 'list-style-type', 'overflow-wrap', 'tab-size', 'text-align',
  'text-align-last', 'text-decoration', 'text-decoration-color', 'text-decoration-line', 'text-decoration-style',
  'text-decoration-thickness', 'text-indent', 'text-orientation', 'text-overflow', 'text-shadow', 'text-transform',
  'text-underline-offset', 'text-wrap', 'text-wrap-mode', 'unicode-bidi', 'vertical-align', 'white-space', 'white-space-collapse',
  'word-break', 'word-spacing', 'writing-mode',
  // Boxes
  'background-color', 'box-shadow', 'box-sizing', 'isolation', 'mix-blend-mode', 'opacity', 'outline',
  'overflow', 'overflow-x', 'overflow-y', 'visibility',
  ...['width', 'height', 'inline-size', 'block-size'].flatMap(size => [size, `min-${size}`, `max-${size}`]),
  ...sides.flatMap(side => ['margin', 'padding', 'border'].map(name => name + side)),
  ...sides.flatMap(side => ['color', 'style', 'width'].map(part => `border${side}-${part}`)),
  ...corners.map(corner => `border${corner}-radius`),
  // Layout
  'align-content', 'align-items', 'align-self', 'clear', 'column-count', 'column-gap', 'column-width', 'columns', 'display',
  'flex', 'flex-basis', 'flex-direction', 'flex-flow', 'flex-grow', 'flex-shrink', 'flex-wrap', 'float', 'gap', 'grid-auto-columns',
  'grid-auto-flow', 'grid-auto-rows', 'grid-column', 'grid-row', 'grid-template-areas', 'grid-template-columns',
  'grid-template-rows', 'justify-content', 'justify-items', 'justify-self', 'order', 'place-content', 'place-items',
  'place-self', 'row-gap', 'transform', 'transform-origin'
])

// A style sheet can use a variable as a picture. A backslash can hide the name of a function.
const namesFile = /\\|\/\/|(url|src|image|image-set)\(/i

// The name of a font with other characters can be written in more than one way
const plainName = /^[\w\s.-]+$/

/**
 * @function module:html-style.unquote
 * @param {string} name - The name of a font
 * @returns {string} The name without its quotes
 */
export const unquote = name => name.trim().replace(/^(["'])(.*)\1$/, '$2')

/**
 * @typedef {object} module:html-style.SheetFiles - The files that the style sheets of a drawing load from somewhere else
 * @property {boolean} exist
 * @property {string[]|null} fonts - The names of the fonts among them, `null` if they are unknown
 */

/**
 * @function module:html-style.filterFontFamily
 * @param {string} families - The value of `font-family`
 * @param {module:html-style.SheetFiles} sheetFiles
 * @returns {string} The fonts among them that no style sheet loads from somewhere else
 */
export const filterFontFamily = (families, { fonts }) => {
  if (fonts?.length === 0) return families
  const isOutside = name => !fonts || fonts.some(font =>
    !plainName.test(name) || !plainName.test(font) || name.toLowerCase() === font.toLowerCase())
  // The browser decodes the escapes of a name
  const { style } = document.createElement('span')
  style.fontFamily = families
  const names = style.fontFamily.match(/(?:"[^"]*"|'[^']*'|[^"',])+/g) ?? []
  return names.map(name => name.trim()).filter(name => !isOutside(unquote(name))).join(', ')
}

/**
 * Removes everything from the inline style of an HTML element that does not format or lay out its content,
 * or that could make the browser request a file.
 * @function module:html-style.filterHtmlStyle
 * @param {string[]} declarations
 * @param {module:html-style.SheetFiles} sheetFiles
 * @returns {string} The style to keep
 */
export const filterHtmlStyle = (declarations, sheetFiles) => {
  // A variable can complete a declaration of a style sheet that names a file
  const isKept = (name, value) => name.startsWith('--') ? !sheetFiles.exist && !namesFile.test(value) : properties.has(name)
  // Keep the text of a declaration, because a browser cannot write what is left of
  // `margin: var(--gap)` after `margin-left: 9px`
  return declarations.flatMap((declaration) => {
    const [, property, text] = /^\s*([\w-]+)\s*:([^]*)/.exec(declaration) ?? []
    if (!property) return []
    const name = property.startsWith('--') ? property : property.toLowerCase()
    const rawValue = text.trim()
    let value = rawValue.replace(/!\s*important$/i, '').trim()
    const priority = value === rawValue ? '' : ' !important'
    const { style } = document.createElement('span')
    style.setProperty(name, value)
    if (!style.length) return []
    const families = style.getPropertyValue('font-family')
    const keptFamilies = filterFontFamily(families, sheetFiles)
    if (keptFamilies !== families) {
      style.removeProperty('font-family')
      if (keptFamilies) style.setProperty('font-family', keptFamilies)
      value = style.getPropertyValue(name)
    }
    // `background` can also hold a picture. As the value of `background-color`, only a color is valid.
    if (name === 'background' && /var\(/i.test(value)) return [`background-color: ${value}${priority}`]
    const longhands = value && isKept(name, value)
      ? [[name, value]]
      : Array.from(style, longhand => [longhand, style.getPropertyValue(longhand)])
    return longhands.filter(([name, value]) => value && isKept(name, value)).map(([name, value]) => `${name}: ${value}${priority}`)
  }).join('; ')
}
